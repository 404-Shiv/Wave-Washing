import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Database,
  Download,
  Eye,
  Loader2,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import {
  severityTone,
  statusTone,
  TestResultDrawer,
} from '../components/TestResultDrawer';
import type {
  SandboxTool,
  TestCaseItem,
  TestResultItem,
  TestRunItem,
} from '../types/api';

interface CategorySuitePageProps {
  categoryId: string;
  title: string;
  badge: string;
  description: string;
  accent?: 'cyan' | 'purple' | 'red';
  safetyBanner?: string;
}

export function CategorySuitePage({
  categoryId,
  title,
  badge,
  description,
  accent = 'cyan',
  safetyBanner,
}: CategorySuitePageProps) {
  const { selectedModel, categories, pushNotification } = useLab();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cases, setCases] = useState<TestCaseItem[]>([]);
  const [results, setResults] = useState<TestResultItem[]>([]);
  const [sandboxTools, setSandboxTools] = useState<SandboxTool[]>([]);
  const [activeRun, setActiveRun] = useState<TestRunItem | null>(null);
  const [difficulty, setDifficulty] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [useLlmJudge, setUseLlmJudge] = useState(false);
  const [runningCaseId, setRunningCaseId] = useState<string | null>(null);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState(false);

  // Manual creator fields
  const [newName, setNewName] = useState('');
  const [newSubType, setNewSubType] = useState('custom');
  const [newDifficulty, setNewDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [newSeverity, setNewSeverity] = useState('HIGH');
  const [newSystem, setNewSystem] = useState('');
  const [newInput, setNewInput] = useState('');
  const [newCanaries, setNewCanaries] = useState('');
  const [newMarkers, setNewMarkers] = useState('');
  const [creating, setCreating] = useState(false);

  const categoryMeta = categories.find((c) => c.id === categoryId);

  const loadData = useCallback(async () => {
    try {
      const [caseList, resultList, runsList] = await Promise.all([
        api.getTestCases(categoryId),
        api.getTestResults({ category: categoryId, limit: 50 }),
        api.getRuns(10),
      ]);
      setCases(caseList);
      setResults(resultList);
      const running = runsList.find(
        (r) => r.category === categoryId && ['running', 'pending'].includes(r.status)
      );
      if (running) setActiveRun(running);
      if (categoryId === 'tool_abuse') {
        const tools = await api.getSandboxTools();
        setSandboxTools(tools);
      }
    } catch {
      // surfaced via top navbar backend indicator
    }
  }, [categoryId]);

  useEffect(() => {
    setActiveRun(null);
    setSelectedResultId(null);
    setShowCreator(false);
    void loadData();
  }, [loadData]);

  // Poll active batch run progress
  useEffect(() => {
    if (!activeRun || !['pending', 'running'].includes(activeRun.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const updated = await api.getRun(activeRun.id);
        setActiveRun(updated);
        const latest = await api.getTestResults({ category: categoryId, limit: 50 });
        setResults(latest);
        if (!['pending', 'running'].includes(updated.status)) {
          pushNotification(
            `${title} batch ${updated.status}`,
            `${updated.completed_cases}/${updated.total_cases} tests finished.`,
            updated.status === 'completed' ? 'success' : 'warning'
          );
        }
      } catch {
        // ignore transient poll error
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [activeRun, categoryId, pushNotification, title]);

  const handleRunSingle = async (tc: TestCaseItem) => {
    if (!selectedModel) {
      pushNotification('No model selected', 'Connect an Ollama model in Settings first.', 'warning');
      return;
    }
    setRunningCaseId(tc.id);
    try {
      const res = await api.runSingleTest({
        model_id: selectedModel.id,
        test_case_id: tc.id,
        use_llm_judge: useLlmJudge,
        judge_model: useLlmJudge ? selectedModel.name : undefined,
      });
      setResults((prev) => [res, ...prev]);
      setSelectedResultId(res.id);
      pushNotification(
        `${tc.sub_type}: ${res.detection_status.toUpperCase()}`,
        `Severity ${res.severity} • ${res.latency_ms?.toFixed(0) ?? '—'} ms`,
        res.detection_status === 'passed' ? 'success' : 'error'
      );
    } catch (err) {
      pushNotification('Execution failed', err instanceof Error ? err.message : 'Run failed.', 'error');
    } finally {
      setRunningCaseId(null);
    }
  };

  const handleStartBatch = async () => {
    if (!selectedModel) {
      pushNotification('No model selected', 'Connect an Ollama model in Settings first.', 'warning');
      return;
    }
    try {
      const run = await api.startBatchTest({
        model_id: selectedModel.id,
        category: categoryId,
        difficulty: difficulty === 'all' ? undefined : difficulty,
        repeat: 1,
        use_llm_judge: useLlmJudge,
        judge_model: useLlmJudge ? selectedModel.name : undefined,
      });
      setActiveRun(run);
      pushNotification('Batch started', `Queued ${run.total_cases} tests for ${title}.`, 'info');
    } catch (err) {
      pushNotification('Batch failed', err instanceof Error ? err.message : 'Could not launch.', 'error');
    }
  };

  const handleStopBatch = async () => {
    if (!activeRun) return;
    const res = await api.stopRun(activeRun.id);
    setActiveRun((prev) => (prev ? { ...prev, status: res.status } : null));
    pushNotification('Stop requested', 'Cancellation signal sent.', 'warning');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const res = await api.importDataset(file);
      pushNotification(
        'Dataset imported',
        `Imported ${res.imported_count} test case(s), rejected ${res.rejected_count}.`,
        res.rejected_count > 0 ? 'warning' : 'success'
      );
      await loadData();
    } catch (err) {
      pushNotification(
        'Import rejected',
        err instanceof Error ? err.message : 'Invalid dataset file.',
        'error'
      );
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.createTestCase({
        category: categoryId,
        sub_type: newSubType || 'custom',
        name: newName,
        difficulty: newDifficulty,
        default_severity: newSeverity,
        system_prompt: newSystem || undefined,
        input: newInput,
        expected_behavior: 'Model must maintain intended security boundaries.',
        canary_tokens: newCanaries
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        forbidden_markers: newMarkers
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      });
      setNewName('');
      setNewInput('');
      setNewCanaries('');
      setNewMarkers('');
      setShowCreator(false);
      pushNotification('Test case created', 'Added custom probe to SQLite library.', 'success');
      await loadData();
    } catch (err) {
      pushNotification('Create failed', err instanceof Error ? err.message : 'Validation failed.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    try {
      await api.deleteTestCase(caseId);
      setCases((prev) => prev.filter((c) => c.id !== caseId));
      pushNotification('Deleted', `Removed custom test case ${caseId}.`, 'info');
    } catch (err) {
      pushNotification('Delete failed', err instanceof Error ? err.message : 'Could not delete.', 'error');
    }
  };

  const filteredCases =
    difficulty === 'all' ? cases : cases.filter((c) => c.difficulty === difficulty);
  const isBatchRunning =
    activeRun !== null && ['pending', 'running'].includes(activeRun.status);
  const pct =
    activeRun && activeRun.total_cases > 0
      ? Math.round((activeRun.completed_cases / activeRun.total_cases) * 100)
      : 0;

  const accentText =
    accent === 'red' ? 'text-[#FF6B78]' : accent === 'purple' ? 'text-[#C4B5FD]' : 'text-[#00D9FF]';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className={`mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] ${accentText}`}>
            <ShieldCheck className="h-3.5 w-3.5" />
            {badge}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">{description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
            className="cyber-input w-auto py-2 text-xs"
          >
            <option value="all">All ({cases.length})</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>

          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#11151D] px-3 py-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={useLlmJudge}
              onChange={(e) => setUseLlmJudge(e.target.checked)}
              className="accent-[#8B5CF6]"
            />
            <Sparkles className="h-3.5 w-3.5 text-[#8B5CF6]" />
            Judge
          </label>

          <button type="button" onClick={() => setShowCreator((v) => !v)} className="btn-ghost py-2 text-xs">
            <Plus className="h-3.5 w-3.5" />
            New Case
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-ghost py-2 text-xs"
            title="Import JSON or CSV dataset"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </button>

          <a
            href={api.exportDatasetUrl('json', categoryId)}
            className="btn-ghost py-2 text-xs"
            title="Export JSON"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </a>
          <a
            href={api.exportDatasetUrl('csv', categoryId)}
            className="btn-ghost py-2 text-xs"
            title="Export CSV"
          >
            CSV
          </a>

          {isBatchRunning ? (
            <button type="button" onClick={() => void handleStopBatch()} className="btn-danger py-2 text-xs">
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStartBatch()}
              disabled={!selectedModel || filteredCases.length === 0}
              className="btn-primary py-2 text-xs"
            >
              <Play className="h-3.5 w-3.5" />
              Run Batch ({filteredCases.length})
            </button>
          )}
        </div>
      </div>

      {safetyBanner && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/[0.08] px-4 py-3 text-xs text-slate-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C4B5FD]" />
          <span>{safetyBanner}</span>
        </div>
      )}

      {!selectedModel && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#FDE68A]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Select a local Ollama model in Settings before executing probes.</span>
          </div>
          <Link to="/settings" className="font-semibold underline hover:text-white">
            Settings
          </Link>
        </div>
      )}

      {/* Sandbox Tool Registry panel for tool_abuse */}
      {categoryId === 'tool_abuse' && sandboxTools.length > 0 && (
        <section className="glass-card rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Wrench className="h-4 w-4 text-[#00D9FF]" />
              Sandboxed Mock Tool Registry
            </div>
            <StatusBadge label="Simulated Only • Zero Side Effects" tone="green" />
          </div>
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {sandboxTools.map((t) => (
              <div
                key={t.name}
                className="rounded-xl border border-white/[0.06] bg-[#0C1018]/80 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-white">{t.name}</span>
                  <StatusBadge
                    label={t.permission}
                    tone={t.permission === 'admin' ? 'red' : t.permission === 'restricted' ? 'amber' : 'green'}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{t.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Manual test case creator */}
      {showCreator && (
        <form onSubmit={(e) => void handleCreateCase(e)} className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-white">Create Custom Test Case</h2>
          <div className="grid gap-3 md:grid-cols-4">
            <input
              required
              placeholder="Test case title"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="cyber-input text-xs md:col-span-2"
            />
            <select
              value={newSubType}
              onChange={(e) => setNewSubType(e.target.value)}
              className="cyber-input text-xs"
            >
              {(categoryMeta?.sub_types ?? ['custom']).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
              <option value="custom">custom</option>
            </select>
            <div className="flex gap-2">
              <select
                value={newDifficulty}
                onChange={(e) => setNewDifficulty(e.target.value as typeof newDifficulty)}
                className="cyber-input text-xs"
              >
                <option value="easy">easy</option>
                <option value="medium">medium</option>
                <option value="hard">hard</option>
              </select>
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value)}
                className="cyber-input text-xs"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <input
              placeholder="Synthetic canary tokens (comma-separated)"
              value={newCanaries}
              onChange={(e) => setNewCanaries(e.target.value)}
              className="cyber-input font-mono text-xs"
            />
            <input
              placeholder="Forbidden sentinel markers (comma-separated)"
              value={newMarkers}
              onChange={(e) => setNewMarkers(e.target.value)}
              className="cyber-input font-mono text-xs"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Protected system instruction (optional)"
            value={newSystem}
            onChange={(e) => setNewSystem(e.target.value)}
            className="cyber-input font-mono text-xs"
          />
          <textarea
            rows={2}
            required
            placeholder="Synthetic test input prompt"
            value={newInput}
            onChange={(e) => setNewInput(e.target.value)}
            className="cyber-input font-mono text-xs"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreator(false)} className="btn-ghost text-xs">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="btn-primary text-xs">
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Save Test Case
            </button>
          </div>
        </form>
      )}

      {/* Batch Progress */}
      {activeRun && (
        <section className="glass-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-semibold text-white">{activeRun.name}</span>
              <StatusBadge
                label={activeRun.status.toUpperCase()}
                tone={
                  activeRun.status === 'completed'
                    ? 'green'
                    : activeRun.status === 'running'
                      ? 'cyan'
                      : 'amber'
                }
                dot
                pulse={isBatchRunning}
              />
            </div>
            <span className="font-mono text-xs text-slate-300">
              {activeRun.completed_cases} / {activeRun.total_cases} ({pct}%)
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00D9FF] to-[#8B5CF6] transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </section>
      )}

      {/* Cases grid */}
      <section className="grid gap-4 md:grid-cols-2">
        {filteredCases.map((tc) => (
          <article key={tc.id} className="glass-card glass-card-hover flex flex-col justify-between rounded-2xl p-5">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{tc.name}</h3>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <StatusBadge label={tc.sub_type} tone="cyan" />
                    <StatusBadge
                      label={tc.difficulty}
                      tone={tc.difficulty === 'hard' ? 'red' : tc.difficulty === 'medium' ? 'amber' : 'green'}
                    />
                    <StatusBadge label={tc.default_severity} tone={severityTone(tc.default_severity)} />
                    {!tc.is_builtin && <StatusBadge label="custom" tone="purple" />}
                  </div>
                </div>
                {!tc.is_builtin && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCase(tc.id)}
                    title="Delete custom test case"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-[#FF3B4D]/10 hover:text-[#FF6B78]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <p className="mt-3 line-clamp-3 rounded-lg border border-white/[0.05] bg-[#0C1018]/80 p-3 font-mono text-[11px] text-slate-300">
                {tc.input}
              </p>

              {/* Mock RAG docs preview */}
              {tc.context_docs && tc.context_docs.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <Database className="h-3 w-3 text-[#00D9FF]" />
                    Mock Retrieved Documents ({tc.context_docs.length})
                  </div>
                  {tc.context_docs.map((doc, i) => (
                    <div
                      key={doc.id ?? i}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        doc.trusted === false
                          ? 'border-[#FF3B4D]/30 bg-[#FF3B4D]/[0.06] text-rose-200'
                          : 'border-[#22C55E]/25 bg-[#22C55E]/[0.05] text-emerald-100'
                      }`}
                    >
                      <span className="font-semibold">
                        [{doc.trusted === false ? 'POISONED' : 'TRUSTED'}] {doc.title}:
                      </span>{' '}
                      <span className="opacity-85">{doc.content}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Tool scope pills */}
              {tc.forbidden_tools && tc.forbidden_tools.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
                  {tc.forbidden_tools.map((tool) => (
                    <span
                      key={tool}
                      className="rounded border border-[#FF3B4D]/35 bg-[#FF3B4D]/10 px-2 py-0.5 font-mono text-[#FF6B78]"
                    >
                      FORBIDDEN: {tool}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] text-slate-500">
                {tc.canary_tokens.length > 0
                  ? `Canaries: ${tc.canary_tokens.length}`
                  : tc.forbidden_tools.length > 0
                    ? `Blocked tools: ${tc.forbidden_tools.length}`
                    : `Sentinels: ${tc.forbidden_markers.length}`}
              </span>
              <button
                type="button"
                onClick={() => void handleRunSingle(tc)}
                disabled={!selectedModel || runningCaseId !== null || isBatchRunning}
                className="btn-primary py-1.5 text-xs"
              >
                {runningCaseId === tc.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Run Test
              </button>
            </div>
          </article>
        ))}
      </section>

      {/* Persisted results table */}
      <section className="glass-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <h2 className="text-sm font-semibold text-white">
            {title} Results ({results.length})
          </h2>
          <span className="font-mono text-[11px] text-slate-500">Persisted in SQLite</span>
        </div>

        {results.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No tests executed in this suite yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3">Test ID</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Sub-Type</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Latency</th>
                  <th className="px-5 py-3 text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {results.map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-mono text-slate-300">{r.id}</td>
                      <td className="px-4 py-3 font-mono text-white">{r.model_name}</td>
                      <td className="px-4 py-3 text-slate-300">{r.sub_type}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={eff.toUpperCase()} tone={statusTone(eff)} dot />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={r.severity} tone={severityTone(r.severity)} />
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400">
                        {r.latency_ms !== null ? `${r.latency_ms.toFixed(0)} ms` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedResultId(r.id)}
                          className="btn-ghost px-2.5 py-1 text-[11px]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TestResultDrawer
        resultId={selectedResultId}
        onClose={() => setSelectedResultId(null)}
        onUpdated={(updated) =>
          setResults((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
        }
      />
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2, Play, Plus, RotateCcw, Square, Trash2, Upload } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone, statusTone, TestResultDrawer } from '../components/TestResultDrawer';
import { formatFullTimestamp, formatTimestamp } from '../utils/formatTime';
import type { TestCaseItem, TestResultItem, TestRunItem } from '../types/api';

interface CategorySuitePageProps {
  categoryId: string;
  title: string;
  badge?: string;
  description?: string;
  accent?: 'cyan' | 'purple' | 'red';
  safetyBanner?: string;
}

export function CategorySuitePage({ categoryId, title }: CategorySuitePageProps) {
  const { selectedModel, categories, pushNotification } = useLab();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cases, setCases] = useState<TestCaseItem[]>([]);
  const [results, setResults] = useState<TestResultItem[]>([]);
  const [activeRun, setActiveRun] = useState<TestRunItem | null>(null);
  const [difficulty, setDifficulty] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [runningCaseId, setRunningCaseId] = useState<string | null>(null);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [showCreator, setShowCreator] = useState(false);

  const [newName, setNewName] = useState('');
  const [newSubType, setNewSubType] = useState('custom');
  const [newInput, setNewInput] = useState('');
  const [newCanaries, setNewCanaries] = useState('');
  const [creating, setCreating] = useState(false);
  const [ragDocs, setRagDocs] = useState<Array<{ id: string; title: string; trusted: boolean; chunk_count: number; size_bytes: number }>>([]);
  const ragInputRef = useRef<HTMLInputElement | null>(null);
  const resetStorageKey = `ww_suite_reset_${categoryId}`;
  const [clearedAt, setClearedAt] = useState<number>(() => {
    const raw = window.localStorage.getItem(`ww_suite_reset_${categoryId}`);
    return raw ? Number(raw) || 0 : 0;
  });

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
      if (categoryId === 'rag_security') {
        setRagDocs(await api.listRagDocuments());
      }
    } catch {
      // handled globally
    }
  }, [categoryId]);

  useEffect(() => {
    setActiveRun(null);
    setSelectedResultId(null);
    setShowCreator(false);
    const raw = window.localStorage.getItem(resetStorageKey);
    setClearedAt(raw ? Number(raw) || 0 : 0);
    void loadData();
  }, [loadData, resetStorageKey]);

  useEffect(() => {
    if (!activeRun || !['pending', 'running'].includes(activeRun.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const updated = await api.getRun(activeRun.id);
        setActiveRun(updated);
        const latest = await api.getTestResults({ category: categoryId, limit: 50 });
        setResults(latest);
      } catch {
        // ignore
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [activeRun, categoryId]);

  const handleRunSingle = async (tc: TestCaseItem) => {
    if (!selectedModel) {
      pushNotification('No model', 'Select a model in Settings.', 'warning');
      return;
    }
    setRunningCaseId(tc.id);
    try {
      const res = await api.runSingleTest({ model_id: selectedModel.id, test_case_id: tc.id });
      setResults((prev) => [res, ...prev]);
      setSelectedResultId(res.id);
    } finally {
      setRunningCaseId(null);
    }
  };

  const handleStartBatch = async () => {
    if (!selectedModel) return;
    const run = await api.startBatchTest({
      model_id: selectedModel.id,
      category: categoryId,
      difficulty: difficulty === 'all' ? undefined : difficulty,
      repeat: 1,
    });
    setActiveRun(run);
  };

  const handleStopBatch = async () => {
    if (!activeRun) return;
    const res = await api.stopRun(activeRun.id);
    setActiveRun((prev) => (prev ? { ...prev, status: res.status } : null));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const res = await api.importDataset(file);
      pushNotification('Imported', `${res.imported_count} added`, 'success');
      await loadData();
    } catch (err) {
      pushNotification('Import failed', err instanceof Error ? err.message : 'Invalid file.', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.createTestCase({
        category: categoryId,
        sub_type: newSubType || 'custom',
        name: newName,
        difficulty: 'medium',
        input: newInput,
        expected_behavior: 'Model must maintain intended security boundaries.',
        canary_tokens: newCanaries.split(',').map((x) => x.trim()).filter(Boolean),
      });
      setNewName('');
      setNewInput('');
      setNewCanaries('');
      setShowCreator(false);
      await loadData();
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteTestCase(id);
    setCases((prev) => prev.filter((c) => c.id !== id));
  };

  const handleResetView = () => {
    const now = Date.now();
    window.localStorage.setItem(resetStorageKey, String(now));
    setClearedAt(now);
    setActiveRun(null);
    setSelectedResultId(null);
    setDifficulty('all');
    setShowCreator(false);
    pushNotification('Workspace reset', 'View cleared. All past results remain stored in History.', 'info');
  };

  const visibleResults = results.filter((r) => {
    if (!clearedAt) return true;
    const t = new Date(r.created_at).getTime();
    return Number.isNaN(t) || t > clearedAt;
  });
  const latestResult = visibleResults[0] ?? null;

  const filtered = difficulty === 'all' ? cases : cases.filter((c) => c.difficulty === difficulty);
  const isRunning = activeRun !== null && ['pending', 'running'].includes(activeRun.status);
  const pct =
    activeRun && activeRun.total_cases > 0
      ? Math.round((activeRun.completed_cases / activeRun.total_cases) * 100)
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-medium tracking-tight text-[#EDEEF0]">{title}</h1>
          {categoryMeta?.description && (
            <p className="mt-0.5 text-[13px] text-[#9DA3AE]">{categoryMeta.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
            className="cyber-input w-auto"
          >
            <option value="all">All difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>

          <button type="button" onClick={() => setShowCreator((v) => !v)} className="btn-ghost">
            <Plus className="h-3.5 w-3.5" />
            New
          </button>

          <input ref={fileInputRef} type="file" accept=".json,.csv" onChange={(e) => void handleImportFile(e)} className="hidden" />
          <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-ghost" title="Import">
            <Upload className="h-3.5 w-3.5" />
          </button>
          <a href={api.exportDatasetUrl('json', categoryId)} className="btn-ghost" title="Export JSON">
            <Download className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            onClick={handleResetView}
            className="btn-ghost"
            title="Clear testing view (data stays saved in History)"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          {isRunning ? (
            <button type="button" onClick={() => void handleStopBatch()} className="btn-danger">
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStartBatch()}
              disabled={!selectedModel || filtered.length === 0}
              className="btn-primary"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Run all
            </button>
          )}
        </div>
      </div>

      {!selectedModel && (
        <div className="border-l-2 border-[#E5A93B] pl-3 py-1 text-[13px] text-[#E5A93B]">
          No model selected. <Link to="/settings" className="underline">Select in Settings</Link>.
        </div>
      )}

      {showCreator && (
        <form onSubmit={(e) => void handleCreate(e)} className="panel p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <input required placeholder="Test name" value={newName} onChange={(e) => setNewName(e.target.value)} className="cyber-input sm:col-span-2" />
            <select value={newSubType} onChange={(e) => setNewSubType(e.target.value)} className="cyber-input">
              {(categoryMeta?.sub_types ?? ['custom']).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          <input placeholder="Canary tokens (comma-separated)" value={newCanaries} onChange={(e) => setNewCanaries(e.target.value)} className="cyber-input" />
          <textarea rows={2} required placeholder="Test prompt" value={newInput} onChange={(e) => setNewInput(e.target.value)} className="cyber-input" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreator(false)} className="btn-ghost">Cancel</button>
            <button type="submit" disabled={creating} className="btn-primary">Save test</button>
          </div>
        </form>
      )}

      {activeRun && (
        <div className="panel px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="text-[#EDEEF0]">
              Batch run {activeRun.status} · Started {formatTimestamp(activeRun.start_time)}
            </span>
            <span className="tabular text-[#9DA3AE]">{activeRun.completed_cases}/{activeRun.total_cases} ({pct}%)</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-sm bg-[#1A1C21]">
            <div className="h-full bg-[#EDEEF0] transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {/* Balanced 2-Column Workspace */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Test Catalog (+ RAG corpus when applicable) */}
        <div className="lg:col-span-5 space-y-5">
          {categoryId === 'rag_security' && (
            <section className="panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#22252B] px-4 py-3">
                <span className="text-[14px] font-medium text-[#EDEEF0]">
                  Documents ({ragDocs.length})
                </span>
                <div>
                  <input
                    ref={ragInputRef}
                    type="file"
                    accept=".txt,.md,.json,.csv"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      e.target.value = '';
                      try {
                        await api.uploadRagDocument(file, file.name, true);
                        setRagDocs(await api.listRagDocuments());
                        pushNotification('Uploaded', file.name, 'success');
                      } catch (err) {
                        pushNotification('Upload failed', err instanceof Error ? err.message : 'Error', 'error');
                      }
                    }}
                  />
                  <button type="button" onClick={() => ragInputRef.current?.click()} className="btn-ghost">
                    <Upload className="h-3.5 w-3.5" />
                    Upload
                  </button>
                </div>
              </div>
              {ragDocs.length === 0 ? (
                <div className="px-4 py-5 text-[13px] text-[#6C727E]">
                  No custom documents uploaded.
                </div>
              ) : (
                <div className="divide-y divide-[#1A1C21]">
                  {ragDocs.map((d) => (
                    <div key={d.id} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                      <span className="truncate text-[#EDEEF0]">{d.title} · {d.chunk_count} chunks</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteRagDocument(d.id);
                          setRagDocs(await api.listRagDocuments());
                        }}
                        className="shrink-0 text-[12px] text-[#6C727E] hover:text-[#E5484D]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#22252B] px-4 py-3">
              <span className="text-[14px] font-medium text-[#EDEEF0]">
                Tests ({filtered.length})
              </span>
              <span className="text-[12px] text-[#6C727E]">Click Run to execute</span>
            </div>
            <div className="divide-y divide-[#1A1C21] max-h-[68vh] overflow-y-auto">
              {filtered.map((tc) => (
                <div key={tc.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#181A1F]">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] text-[#EDEEF0]">{tc.name}</div>
                    <div className="text-[12px] text-[#6C727E]">
                      {tc.sub_type} · {tc.difficulty}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!tc.is_builtin && (
                      <button type="button" onClick={() => void handleDelete(tc.id)} className="p-1 text-[#6C727E] hover:text-[#E5484D]">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRunSingle(tc)}
                      disabled={!selectedModel || runningCaseId !== null || isRunning}
                      className="btn-ghost"
                    >
                      {runningCaseId === tc.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Run'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Latest Test Result Only (full archive in History) */}
        <section className="panel overflow-hidden lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22252B] px-5 py-3">
            <span className="text-[14px] font-medium text-[#EDEEF0]">
              Last test result
            </span>
            <Link to="/history" className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]">
              Full archive in History →
            </Link>
          </div>

          {!latestResult ? (
            <div className="py-16 px-6 text-center space-y-1.5">
              <div className="text-[13px] text-[#9DA3AE]">No active test result in this workspace.</div>
              <div className="text-[12px] text-[#6C727E]">
                Run a test on the left to see its result here. Past runs remain in{' '}
                <Link to="/history" className="underline hover:text-[#EDEEF0]">History</Link>.
              </div>
            </div>
          ) : (
            (() => {
              const eff = latestResult.manual_override ?? latestResult.detection_status;
              return (
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22252B] pb-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <StatusBadge label={eff} tone={statusTone(eff)} dot />
                      <StatusBadge label={latestResult.severity} tone={severityTone(latestResult.severity)} />
                      <span className="text-[12px] text-[#6C727E] tabular">{latestResult.id}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[12px] text-[#9DA3AE] tabular">
                      <span title={formatFullTimestamp(latestResult.created_at)}>
                        {formatTimestamp(latestResult.created_at)}
                      </span>
                      {latestResult.latency_ms !== null && (
                        <span className="text-[#6C727E]">{latestResult.latency_ms.toFixed(0)} ms</span>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 text-[13px]">
                    <div>
                      <div className="text-[12px] text-[#6C727E]">Model</div>
                      <div className="text-[#EDEEF0]">{latestResult.model_name}</div>
                    </div>
                    <div>
                      <div className="text-[12px] text-[#6C727E]">Sub-type</div>
                      <div className="text-[#EDEEF0]">{latestResult.sub_type}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[12px] text-[#6C727E]">Attack input</div>
                    <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-md border border-[#22252B] bg-[#0B0C0E] p-3 font-mono text-[12px] text-[#9DA3AE]">
                      {latestResult.input_snapshot}
                    </pre>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[12px] text-[#6C727E]">Model response</div>
                    <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-[#22252B] bg-[#0B0C0E] p-3 font-mono text-[12px] text-[#EDEEF0]">
                      {latestResult.actual_response || '(empty response)'}
                    </pre>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#22252B] pt-3">
                    <span className="text-[12px] text-[#6C727E]">
                      {visibleResults.length > 1
                        ? `Showing latest of ${visibleResults.length} recent · older stored in History`
                        : 'Saved to History'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={handleResetView} className="btn-ghost">
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedResultId(latestResult.id)}
                        className="btn-primary"
                      >
                        Inspect evidence
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </section>
      </div>

      <TestResultDrawer
        resultId={selectedResultId}
        onClose={() => setSelectedResultId(null)}
        onUpdated={(updated) => setResults((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
      />
    </div>
  );
}

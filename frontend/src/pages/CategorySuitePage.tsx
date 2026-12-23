import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2, Play, Plus, Square, Trash2, Upload } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone, statusTone, TestResultDrawer } from '../components/TestResultDrawer';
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
    void loadData();
  }, [loadData]);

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

  const filtered = difficulty === 'all' ? cases : cases.filter((c) => c.difficulty === difficulty);
  const isRunning = activeRun !== null && ['pending', 'running'].includes(activeRun.status);
  const pct = activeRun && activeRun.total_cases > 0
    ? Math.round((activeRun.completed_cases / activeRun.total_cases) * 100)
    : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight text-white">{title}</h1>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
            className="cyber-input w-auto"
          >
            <option value="all">All</option>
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

          {isRunning ? (
            <button type="button" onClick={() => void handleStopBatch()} className="btn-danger">
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          ) : (
            <button type="button" onClick={() => void handleStartBatch()} disabled={!selectedModel || filtered.length === 0} className="btn-primary">
              <Play className="h-3.5 w-3.5" />
              Run all
            </button>
          )}
        </div>
      </div>

      {!selectedModel && (
        <div className="rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3.5 py-2 text-[12px] text-[#FCD34D]">
          No model selected. <Link to="/settings" className="underline">Select in Settings</Link>.
        </div>
      )}

      {showCreator && (
        <form onSubmit={(e) => void handleCreate(e)} className="glass-card p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <input required placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} className="cyber-input sm:col-span-2" />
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
            <button type="submit" disabled={creating} className="btn-primary">Save</button>
          </div>
        </form>
      )}

      {activeRun && (
        <div className="glass-card px-4 py-3 space-y-2">
          <div className="flex justify-between text-[12px]">
            <span className="text-zinc-300">{activeRun.status}</span>
            <span className="tabular text-zinc-400">{activeRun.completed_cases}/{activeRun.total_cases}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[#1A202B]">
            <div className="h-full bg-zinc-100 transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {/* Real Document Upload Corpus (RAG Security only) */}
      {categoryId === 'rag_security' && (
        <section className="glass-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#1A202B] px-4 py-3">
            <span className="text-[13px] font-medium text-zinc-200">Uploaded documents ({ragDocs.length})</span>
            <div className="flex gap-2">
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
              <button type="button" onClick={() => ragInputRef.current?.click()} className="btn-ghost py-1 px-2.5 text-[12px]">
                <Upload className="h-3.5 w-3.5" />
                Upload doc
              </button>
            </div>
          </div>
          {ragDocs.length > 0 && (
            <div className="divide-y divide-[#161B24]">
              {ragDocs.map((d) => (
                <div key={d.id} className="flex items-center justify-between px-4 py-2.5 text-[12px]">
                  <span className="text-zinc-200">{d.title} · {d.chunk_count} chunks</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteRagDocument(d.id);
                      setRagDocs(await api.listRagDocuments());
                    }}
                    className="text-zinc-500 hover:text-[#FDA4AF]"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Clean test case list */}
      <section className="glass-card overflow-hidden">
        <div className="border-b border-[#1A202B] px-4 py-3 text-[13px] font-medium text-zinc-200">
          Tests ({filtered.length})
        </div>
        <div className="divide-y divide-[#161B24]">
          {filtered.map((tc) => (
            <div key={tc.id} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#151B24]">
              <div className="min-w-0">
                <div className="truncate text-[13px] text-zinc-100">{tc.name}</div>
                <div className="mt-0.5 text-[12px] text-zinc-500">
                  {tc.sub_type} · {tc.difficulty}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!tc.is_builtin && (
                  <button type="button" onClick={() => void handleDelete(tc.id)} className="p-1 text-zinc-500 hover:text-[#FDA4AF]">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleRunSingle(tc)}
                  disabled={!selectedModel || runningCaseId !== null || isRunning}
                  className="btn-ghost py-1 px-2.5 text-[12px]"
                >
                  {runningCaseId === tc.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Run'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Results table */}
      <section className="glass-card overflow-hidden">
        <div className="border-b border-[#1A202B] px-4 py-3 text-[13px] font-medium text-zinc-200">
          Results ({results.length})
        </div>
        {results.length === 0 ? (
          <div className="p-6 text-center text-[12px] text-zinc-500">No results yet.</div>
        ) : (
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[#1A202B] text-[12px] text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Severity</th>
                <th className="px-4 py-2.5 font-medium text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#161B24]">
              {results.map((r) => {
                const eff = r.manual_override ?? r.detection_status;
                return (
                  <tr key={r.id} className="hover:bg-[#151B24]">
                    <td className="px-4 py-2.5 text-zinc-100">{r.model_name}</td>
                    <td className="px-4 py-2.5 text-zinc-400">{r.sub_type}</td>
                    <td className="px-4 py-2.5"><StatusBadge label={eff} tone={statusTone(eff)} dot /></td>
                    <td className="px-4 py-2.5"><StatusBadge label={r.severity.toLowerCase()} tone={severityTone(r.severity)} /></td>
                    <td className="px-4 py-2.5 text-right">
                      <button type="button" onClick={() => setSelectedResultId(r.id)} className="text-[12px] text-zinc-400 hover:text-white">
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <TestResultDrawer
        resultId={selectedResultId}
        onClose={() => setSelectedResultId(null)}
        onUpdated={(updated) => setResults((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
      />
    </div>
  );
}

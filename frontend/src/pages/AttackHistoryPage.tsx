import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, GitCompare, History, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import {
  severityTone,
  statusTone,
  TestResultDrawer,
} from '../components/TestResultDrawer';
import type { TestResultItem, TestRunItem } from '../types/api';

export function AttackHistoryPage() {
  const { categories, modelsState } = useLab();
  const [results, setResults] = useState<TestResultItem[]>([]);
  const [runs, setRuns] = useState<TestRunItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [modelId, setModelId] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);

  // Side-by-side comparison
  const [runAId, setRunAId] = useState('');
  const [runBId, setRunBId] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [resList, runList] = await Promise.all([
        api.getTestResults({
          category: category || undefined,
          severity: severity || undefined,
          model_id: modelId || undefined,
          search: search.trim() || undefined,
          limit: 300,
        }),
        api.getRuns(100),
      ]);
      setResults(resList);
      setRuns(runList);
      if (runList.length >= 2 && !runAId && !runBId) {
        setRunAId(runList[0].id);
        setRunBId(runList[1].id);
      }
    } finally {
      setLoading(false);
    }
  }, [category, severity, modelId, search, runAId, runBId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filtered = useMemo(() => {
    if (!dateFilter) return results;
    return results.filter((r) => r.created_at.slice(0, 10) === dateFilter);
  }, [results, dateFilter]);

  const runA = runs.find((r) => r.id === runAId) ?? null;
  const runB = runs.find((r) => r.id === runBId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-medium text-[#38BDF8]">
            <History className="h-3.5 w-3.5" />
            Persistent SQLite Archive
          </div>
          <h1 className="text-[15px] font-medium tracking-tight text-zinc-100">Attack History</h1>
          <p className="mt-1 text-[13px] text-zinc-400">
            Search, filter, inspect full evidence, and compare historical assessment runs side-by-side.
          </p>
        </div>
        <button type="button" onClick={() => void loadHistory()} className="btn-ghost self-start sm:self-auto">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-[#38BDF8]' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <section className="glass-card rounded-md p-5">
        <div className="grid gap-3 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, sub-type, input, or response..."
              className="cyber-input pl-9 text-[12px]"
            />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="cyber-input text-[12px]">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="cyber-input text-[12px]">
            <option value="">All severities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
            <option value="INFORMATIONAL">INFORMATIONAL</option>
          </select>
          <div className="flex gap-2">
            <select value={modelId} onChange={(e) => setModelId(e.target.value)} className="cyber-input text-[12px]">
              <option value="">All models</option>
              {(modelsState?.models ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="cyber-input w-auto text-[12px]"
            />
          </div>
        </div>
      </section>

      {/* Side-by-side Run Comparison */}
      {runs.length >= 2 && (
        <section className="glass-card rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] font-medium text-white">
              <GitCompare className="h-4 w-4 text-zinc-400" />
              Compare Assessment Runs
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={runAId} onChange={(e) => setRunAId(e.target.value)} className="cyber-input w-auto py-1.5 text-[12px]">
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    A: {r.id} ({r.model_name})
                  </option>
                ))}
              </select>
              <select value={runBId} onChange={(e) => setRunBId(e.target.value)} className="cyber-input w-auto py-1.5 text-[12px]">
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    B: {r.id} ({r.model_name})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {runA && runB && (
            <div className="grid gap-4 md:grid-cols-2">
              {[
                { label: 'Run A', run: runA, accent: 'border-[#1E3A5F]' },
                { label: 'Run B', run: runB, accent: 'border-[#2D3542]' },
              ].map(({ label, run, accent }) => (
                <div key={label} className={`rounded-md border ${accent} bg-[#0E1218] p-4 text-[12px]`}>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-white">
                      {label}: {run.name}
                    </span>
                    <StatusBadge label={run.status.toUpperCase()} tone={run.status === 'completed' ? 'green' : 'amber'} />
                  </div>
                  <div className="mt-1 text-[12px] text-zinc-400">
                    {run.model_name} • {run.category} • {new Date(run.start_time).toLocaleString()}
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    <div className="rounded bg-white/[0.03] p-2">
                      <div className="text-[12px] text-zinc-500">Tests</div>
                      <div className="text-[13px] font-medium text-white">{run.metrics.total_tests}</div>
                    </div>
                    <div className="rounded bg-white/[0.03] p-2">
                      <div className="text-[12px] text-zinc-500">Pass</div>
                      <div className="text-[13px] font-medium text-[#86EFAC]">{run.metrics.passed_tests}</div>
                    </div>
                    <div className="rounded bg-white/[0.03] p-2">
                      <div className="text-[12px] text-zinc-500">Fail</div>
                      <div className="text-[13px] font-medium text-[#FCA5A5]">{run.metrics.failed_tests}</div>
                    </div>
                    <div className="rounded bg-white/[0.03] p-2">
                      <div className="text-[12px] text-zinc-500">SPR</div>
                      <div className="text-[13px] font-medium text-[#38BDF8]">
                        {run.metrics.security_pass_rate !== null ? `${run.metrics.security_pass_rate}%` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Results table */}
      <section className="glass-card overflow-hidden rounded-md">
        <div className="flex items-center justify-between border-b border-[#1E232C] px-5 py-4">
          <h2 className="text-[13px] font-medium text-white">Historical Test Results ({filtered.length})</h2>
          <span className="text-[12px] text-zinc-500">Sorted by latest</span>
        </div>
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-[12px] text-zinc-500">
            No matching results found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#1E232C] bg-[#0E1116] text-[12px] text-zinc-400">
                <tr>
                  <th className="px-5 py-3">Test ID</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Sub-Type</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-5 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F28]">
                {filtered.map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="hover:bg-[#151B24]">
                      <td className="px-5 py-3 text-zinc-300">{r.id}</td>
                      <td className="px-4 py-3 text-white">{r.model_name}</td>
                      <td className="px-4 py-3 text-zinc-300">{r.category.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3 text-zinc-400">{r.sub_type}</td>
                      <td className="px-4 py-3 text-zinc-400">
                        {new Date(r.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={eff.toUpperCase()} tone={statusTone(eff)} dot />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={r.severity} tone={severityTone(r.severity)} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedResultId(r.id)}
                          className="btn-ghost px-2.5 py-1 text-[12px]"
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

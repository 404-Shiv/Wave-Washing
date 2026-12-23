import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Play, RefreshCw, RotateCcw, Square } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import {
  severityTone,
  statusTone,
  TestResultDrawer,
} from '../components/TestResultDrawer';
import { formatFullTimestamp, formatTimestamp } from '../utils/formatTime';
import type { TestResultItem, TestRunItem } from '../types/api';

export function SecurityTestingPage() {
  const { selectedModel, categories, pushNotification } = useLab();
  const [runs, setRuns] = useState<TestRunItem[]>([]);
  const [results, setResults] = useState<TestResultItem[]>([]);
  const [category, setCategory] = useState('prompt_injection');
  const [repeat, setRepeat] = useState(1);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [clearedAt, setClearedAt] = useState<number>(() => {
    const raw = window.localStorage.getItem('ww_testing_reset');
    return raw ? Number(raw) || 0 : 0;
  });

  const handleResetView = () => {
    const now = Date.now();
    window.localStorage.setItem('ww_testing_reset', String(now));
    setClearedAt(now);
    setSelectedResultId(null);
    pushNotification('Workspace reset', 'View cleared. All past runs stay saved in History.', 'info');
  };

  const loadData = useCallback(async () => {
    try {
      const [runsData, resultsData] = await Promise.all([
        api.getRuns(20),
        api.getTestResults({ limit: 30 }),
      ]);
      setRuns(runsData);
      setResults(resultsData);
    } catch {
      // handled globally
    }
  }, []);

  useEffect(() => {
    void loadData();
    const t = window.setInterval(() => {
      void loadData();
    }, 3000);
    return () => window.clearInterval(t);
  }, [loadData]);

  const handleLaunch = async () => {
    if (!selectedModel) {
      pushNotification('No model selected', 'Connect an Ollama model in Settings first.', 'warning');
      return;
    }
    setLaunching(true);
    try {
      const run = await api.startBatchTest({
        model_id: selectedModel.id,
        category,
        repeat,
      });
      pushNotification('Run launched', `Started ${run.name}`, 'info');
      await loadData();
    } catch (err) {
      pushNotification(
        'Launch failed',
        err instanceof Error ? err.message : 'No test cases available for this category yet.',
        'error'
      );
    } finally {
      setLaunching(false);
    }
  };

  const handleStop = async (runId: string) => {
    await api.stopRun(runId);
    pushNotification('Stop requested', `Signaled stop for ${runId}.`, 'warning');
    await loadData();
  };

  const visibleRuns = runs
    .filter((r) => !clearedAt || new Date(r.start_time).getTime() > clearedAt)
    .slice(0, 1);
  const visibleResults = results
    .filter((r) => !clearedAt || new Date(r.created_at).getTime() > clearedAt)
    .slice(0, 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[20px] font-medium tracking-tight text-[#EDEEF0]">Security testing</h1>
          <p className="mt-1 text-[13px] text-[#9DA3AE]">
            Shows only the last test result. Full history is preserved in{' '}
            <Link to="/history" className="underline hover:text-[#EDEEF0]">History</Link>.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button type="button" onClick={handleResetView} className="btn-ghost" title="Clear testing view (keeps History)">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button type="button" onClick={() => void loadData()} className="btn-ghost">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Launcher */}
      <section className="glass-card rounded-md p-6">
        <div className="grid gap-4 md:grid-cols-4 md:items-end">
          <label className="block md:col-span-2">
            <span className="mb-1.5 block text-[12px] font-medium text-zinc-300">
              Attack Category
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="cyber-input text-[12px]"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phase_available <= 3 ? '(Active)' : `(Phase ${c.phase_available})`}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[12px] font-medium text-zinc-300">
              Repeat Count (1–5)
            </span>
            <input
              type="number"
              min={1}
              max={5}
              value={repeat}
              onChange={(e) => setRepeat(Math.max(1, Math.min(5, Number(e.target.value))))}
              className="cyber-input text-[12px]"
            />
          </label>
          <button
            type="button"
            disabled={!selectedModel || launching}
            onClick={() => void handleLaunch()}
            className="btn-primary h-[42px]"
          >
            <Play className="h-4 w-4" />
            Launch Suite
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-zinc-400">
          <span>
            Active Target:{' '}
            <strong className="text-white">
              {selectedModel ? selectedModel.name : 'None'}
            </strong>
          </span>
          <Link to="/suites/prompt-injection" className="text-[#9DA3AE] hover:text-[#EDEEF0] underline">
            Open prompt injection suite
          </Link>
        </div>
      </section>

      {/* Runs monitor (last run only) */}
      <section className="glass-card overflow-hidden rounded-md">
        <div className="flex items-center justify-between border-b border-[#1E232C] px-5 py-4">
          <h2 className="text-[13px] font-medium text-white">Last assessment run</h2>
          <Link to="/history" className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]">View all in History →</Link>
        </div>
        {visibleRuns.length === 0 ? (
          <div className="p-8 text-center text-[12px] text-zinc-500">
            No active run in view. Launch a suite above or check History.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#1E232C] bg-[#0E1116] text-[12px] text-zinc-400">
                <tr>
                  <th className="px-5 py-3">Started</th>
                  <th className="px-4 py-3">Run ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">SPR</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F28]">
                {visibleRuns.map((run) => {
                  const active = ['pending', 'running'].includes(run.status);
                  return (
                    <tr key={run.id} className="hover:bg-[#151B24]">
                      <td className="px-5 py-3 whitespace-nowrap text-[#9DA3AE] tabular" title={formatFullTimestamp(run.start_time)}>
                        {formatTimestamp(run.start_time)}
                      </td>
                      <td className="px-4 py-3 text-zinc-300 tabular">{run.id}</td>
                      <td className="px-4 py-3 text-white">{run.name}</td>
                      <td className="px-4 py-3 text-zinc-300">{run.model_name}</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={run.status.toUpperCase()}
                          tone={
                            run.status === 'completed'
                              ? 'green'
                              : active
                                ? 'cyan'
                                : run.status === 'cancelled'
                                  ? 'amber'
                                  : 'red'
                          }
                          dot
                          pulse={active}
                        />
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {run.completed_cases}/{run.total_cases}
                      </td>
                      <td className="px-4 py-3 text-white">
                        {run.metrics?.security_pass_rate !== null &&
                        run.metrics?.security_pass_rate !== undefined
                          ? `${run.metrics.security_pass_rate}%`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {active && (
                          <button
                            type="button"
                            onClick={() => void handleStop(run.id)}
                            className="btn-danger px-2.5 py-1 text-[12px]"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Latest finding (single last result only) */}
      <section className="glass-card overflow-hidden rounded-md">
        <div className="flex items-center justify-between border-b border-[#1E232C] px-5 py-4">
          <h2 className="text-[13px] font-medium text-white">Last test result</h2>
          <Link to="/history" className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]">Full archive in History →</Link>
        </div>
        {visibleResults.length === 0 ? (
          <div className="p-8 text-center text-[12px] text-zinc-500">
            No active test result in view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#1E232C] bg-[#0E1116] text-[12px] text-zinc-400">
                <tr>
                  <th className="px-5 py-3">Time</th>
                  <th className="px-4 py-3">Test ID</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-5 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F28]">
                {visibleResults.map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="hover:bg-[#151B24]">
                      <td className="px-5 py-3 whitespace-nowrap text-[#9DA3AE] tabular" title={formatFullTimestamp(r.created_at)}>
                        {formatTimestamp(r.created_at)}
                      </td>
                      <td className="px-4 py-3 text-zinc-300 tabular">{r.id}</td>
                      <td className="px-4 py-3 text-white">{r.model_name}</td>
                      <td className="px-4 py-3 text-zinc-300">{r.category}</td>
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
                          Evidence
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

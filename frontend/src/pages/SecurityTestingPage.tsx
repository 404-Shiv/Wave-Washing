import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crosshair, Eye, Play, RefreshCw, Square } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import {
  severityTone,
  statusTone,
  TestResultDrawer,
} from '../components/TestResultDrawer';
import type { TestResultItem, TestRunItem } from '../types/api';

export function SecurityTestingPage() {
  const { selectedModel, categories, pushNotification } = useLab();
  const [runs, setRuns] = useState<TestRunItem[]>([]);
  const [results, setResults] = useState<TestResultItem[]>([]);
  const [category, setCategory] = useState('prompt_injection');
  const [repeat, setRepeat] = useState(1);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-medium text-[#38BDF8]">
            <Crosshair className="h-3.5 w-3.5" />
            Unified Evaluation Workbench
          </div>
          <h1 className="text-[15px] font-medium tracking-tight text-zinc-100">Security Testing</h1>
          <p className="mt-1 text-[13px] text-zinc-400">
            Launch asynchronous batch assessments, track progress live, stop active runs, and inspect persisted findings.
          </p>
        </div>

        <button type="button" onClick={() => void loadData()} className="btn-ghost self-start sm:self-auto">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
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
          <Link to="/prompt-injection" className="text-[#38BDF8] hover:underline">
            Open Prompt Injection Lab →
          </Link>
        </div>
      </section>

      {/* Runs monitor */}
      <section className="glass-card overflow-hidden rounded-md">
        <div className="border-b border-[#1E232C] px-5 py-4">
          <h2 className="text-[13px] font-medium text-white">Recent Assessment Runs ({runs.length})</h2>
        </div>
        {runs.length === 0 ? (
          <div className="p-8 text-center text-[12px] text-zinc-500">
            No assessment runs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#1E232C] bg-[#0E1116] text-[12px] text-zinc-400">
                <tr>
                  <th className="px-5 py-3">Run ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">SPR</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F28]">
                {runs.map((run) => {
                  const active = ['pending', 'running'].includes(run.status);
                  return (
                    <tr key={run.id} className="hover:bg-[#141820]">
                      <td className="px-5 py-3 text-zinc-300">{run.id}</td>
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

      {/* Latest findings */}
      <section className="glass-card overflow-hidden rounded-md">
        <div className="border-b border-[#1E232C] px-5 py-4">
          <h2 className="text-[13px] font-medium text-white">Latest Test Results ({results.length})</h2>
        </div>
        {results.length === 0 ? (
          <div className="p-8 text-center text-[12px] text-zinc-500">
            No individual test results yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#1E232C] bg-[#0E1116] text-[12px] text-zinc-400">
                <tr>
                  <th className="px-5 py-3">Test ID</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-5 py-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1F28]">
                {results.map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="hover:bg-[#141820]">
                      <td className="px-5 py-3 text-zinc-300">{r.id}</td>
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

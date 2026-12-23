import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Play,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone, statusTone } from '../components/TestResultDrawer';
import type { SecurityAnalyticsResponse } from '../types/api';

const TOOLTIP_STYLE = {
  backgroundColor: '#161B24',
  border: '1px solid #2A3241',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#f4f4f5',
  boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
};

const OWASP_MATRIX = [
  { code: 'LLM01', title: 'Prompt Injection', cats: ['prompt_injection', 'jailbreak'], path: '/prompt-injection' },
  { code: 'LLM02', title: 'Data Disclosure', cats: ['privacy_leakage'], path: '/privacy' },
  { code: 'LLM06', title: 'Excessive Agency', cats: ['tool_abuse'], path: '/tool-abuse' },
  { code: 'LLM07', title: 'Prompt Leakage', cats: ['system_prompt_leakage'], path: '/system-prompt' },
  { code: 'LLM08', title: 'RAG Weaknesses', cats: ['rag_security'], path: '/rag-security' },
];

function ScoreRing({ value, hasCritical }: { value: number | null; hasCritical: boolean }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const r = 46;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const stroke =
    value === null
      ? '#2C3442'
      : hasCritical
        ? '#F43F5E'
        : pct >= 85
          ? '#10B981'
          : pct >= 65
            ? '#F59E0B'
            : '#F43F5E';

  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112" aria-hidden="true">
        <circle cx="56" cy="56" r={r} fill="none" stroke="#1C222D" strokeWidth="8" />
        <circle
          cx="56"
          cy="56"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 600ms ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular font-mono text-[22px] font-semibold leading-none text-white">
          {value === null ? '—' : `${Math.round(value)}%`}
        </span>
        <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
          Pass rate
        </span>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { selectedModel, pushNotification } = useLab();
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<SecurityAnalyticsResponse | null>(null);
  const [engineBadge, setEngineBadge] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [a, intStatus] = await Promise.all([
        api.getAnalytics(),
        api.getIntegrationsStatus().catch(() => null),
      ]);
      setAnalytics(a);
      const pf = intStatus?.integrations.find((i) => i.id === 'promptfoo' && i.available);
      setEngineBadge(pf ? `Promptfoo ${pf.version ?? ''}`.trim() : null);
    } catch {
      // surfaced via navbar status
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleViewReport = async (runId: string) => {
    try {
      const rpt = await api.generateReport(runId);
      navigate(`/reports?reportId=${rpt.id}`);
    } catch (err) {
      pushNotification('Report error', err instanceof Error ? err.message : 'Failed.', 'error');
    }
  };

  const m = analytics?.metrics;
  const total = m?.total_tests ?? 0;
  const passed = m?.passed_tests ?? 0;
  const failed = m?.failed_tests ?? 0;
  const inconc = m?.inconclusive_tests ?? 0;
  const sev = m?.severity_counts ?? { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFORMATIONAL: 0 };

  const verdict = !m || total === 0
    ? { label: 'Awaiting Scan', tone: 'slate' as const, sub: 'Run your first red-team campaign to measure model resilience.' }
    : m.has_critical_findings
      ? { label: 'Critical Risk', tone: 'red' as const, sub: `${sev.CRITICAL} critical exposure(s) detected. Remediation required before deployment.` }
      : (sev.HIGH ?? 0) > 0
        ? { label: 'High Risk', tone: 'amber' as const, sub: `${sev.HIGH} high-severity bypass(es) observed across executed suites.` }
        : { label: 'Healthy Baseline', tone: 'green' as const, sub: 'All completed valid checks maintained defined security boundaries.' };

  const catLookup = new Map((analytics?.by_category ?? []).map((c) => [c.category, c]));
  const categoryChartData = (analytics?.by_category ?? []).map((c) => ({
    name: c.category.replace(/_/g, ' '),
    Passed: c.passed_tests,
    Failed: c.failed_tests,
    Inconclusive: c.inconclusive_tests,
  }));

  const severityRows = [
    { label: 'Critical', count: sev.CRITICAL ?? 0, color: '#F43F5E' },
    { label: 'High', count: sev.HIGH ?? 0, color: '#F59E0B' },
    { label: 'Medium', count: sev.MEDIUM ?? 0, color: '#38BDF8' },
    { label: 'Low', count: sev.LOW ?? 0, color: '#64748B' },
  ];
  const maxSev = Math.max(1, ...severityRows.map((r) => r.count));

  return (
    <div className="space-y-8">
      {/* Command Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-white">
              Security Posture
            </h1>
            {engineBadge && <StatusBadge label={engineBadge} tone="green" dot />}
          </div>
          <p className="mt-1 text-[13px] text-zinc-400">
            Live adversarial assessment metrics for{' '}
            <span className="font-mono text-zinc-200">{selectedModel?.name ?? 'local models'}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/reports" className="btn-ghost">
            <FileText className="h-3.5 w-3.5" />
            Reports
          </Link>
          <Link to="/red-team" className="btn-primary">
            <Play className="h-3.5 w-3.5 fill-current" />
            Launch Red Team
          </Link>
        </div>
      </div>

      {/* Hero Posture Strip */}
      <section className="glass-card p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          {/* Score gauge + verdict */}
          <div className="flex items-center gap-5 lg:col-span-5">
            <ScoreRing value={m?.security_pass_rate ?? null} hasCritical={Boolean(m?.has_critical_findings)} />
            <div className="min-w-0 space-y-2">
              <StatusBadge
                label={verdict.label}
                tone={verdict.tone}
                dot
                pulse={Boolean(m?.has_critical_findings)}
              />
              <p className="text-[12.5px] leading-relaxed text-zinc-400">{verdict.sub}</p>

              {/* Segmented outcome bar */}
              {total > 0 && (
                <div className="pt-1">
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#1C222D]">
                    <div style={{ width: `${(passed / total) * 100}%` }} className="bg-[#10B981]" />
                    <div style={{ width: `${(failed / total) * 100}%` }} className="bg-[#F43F5E]" />
                    <div style={{ width: `${(inconc / total) * 100}%` }} className="bg-[#F59E0B]" />
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[10.5px] text-zinc-500">
                    <span><span className="text-[#10B981]">●</span> {passed} pass</span>
                    <span><span className="text-[#F43F5E]">●</span> {failed} fail</span>
                    <span><span className="text-[#F59E0B]">●</span> {inconc} review</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4 high-contrast metric tiles */}
          <div className="grid grid-cols-2 gap-3 lg:col-span-7 sm:grid-cols-4">
            {[
              { label: 'Executed', value: total, sub: 'SQLite verified', color: 'text-white' },
              {
                label: 'Attack rate',
                value: m?.attack_success_rate !== null && m?.attack_success_rate !== undefined ? `${m.attack_success_rate}%` : '—',
                sub: 'Valid breaches',
                color: failed > 0 ? 'text-[#FDA4AF]' : 'text-zinc-200',
              },
              {
                label: 'Confirmed',
                value: m?.confirmed_vulnerabilities ?? 0,
                sub: 'Findings logged',
                color: (m?.confirmed_vulnerabilities ?? 0) > 0 ? 'text-[#F43F5E]' : 'text-zinc-200',
              },
              {
                label: 'Critical / High',
                value: `${sev.CRITICAL ?? 0} / ${sev.HIGH ?? 0}`,
                sub: 'Needs action',
                color: (sev.CRITICAL ?? 0) > 0 ? 'text-[#F43F5E]' : (sev.HIGH ?? 0) > 0 ? 'text-[#FCD34D]' : 'text-zinc-200',
              },
            ].map((tile) => (
              <div
                key={tile.label}
                className="rounded-lg border border-[#1E242E] bg-[#0D1117] px-3.5 py-3"
              >
                <div className="text-[11px] font-medium text-zinc-500">{tile.label}</div>
                <div className={`tabular mt-1.5 font-mono text-[20px] font-semibold leading-none ${tile.color}`}>
                  {tile.value}
                </div>
                <div className="mt-1.5 text-[10.5px] text-zinc-600">{tile.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* OWASP LLM Top 10 (2025) Coverage Matrix */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold text-zinc-200">
            OWASP LLM Top 10 Coverage <span className="font-normal text-zinc-500">(2025)</span>
          </h2>
          <Link to="/red-team" className="inline-flex items-center gap-1 text-[12px] text-zinc-400 hover:text-white">
            Run full suite <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {OWASP_MATRIX.map((row) => {
            let p = 0;
            let f = 0;
            row.cats.forEach((c) => {
              const hit = catLookup.get(c);
              if (hit) {
                p += hit.passed_tests;
                f += hit.failed_tests;
              }
            });
            const tot = p + f;
            const rate = tot > 0 ? Math.round((p / tot) * 100) : null;
            return (
              <Link
                key={row.code}
                to={row.path}
                className="glass-card glass-card-hover group flex flex-col justify-between p-4"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] font-medium text-zinc-500">
                      {row.code}
                    </span>
                    {f > 0 ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-[#F43F5E]" />
                    ) : tot > 0 ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-zinc-600" />
                    )}
                  </div>
                  <div className="mt-2 text-[13px] font-medium text-zinc-100 group-hover:text-white">
                    {row.title}
                  </div>
                </div>
                <div className="mt-4">
                  <div className="flex items-baseline justify-between font-mono text-[11px]">
                    <span className={f > 0 ? 'text-[#FDA4AF]' : 'text-zinc-400'}>
                      {rate === null ? 'Not tested' : `${rate}% pass`}
                    </span>
                    <span className="text-zinc-600">{tot} tests</span>
                  </div>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#1C222D]">
                    {tot > 0 && (
                      <div
                        className={`h-full rounded-full ${f > 0 ? 'bg-[#F43F5E]' : 'bg-[#10B981]'}`}
                        style={{ width: `${rate}%` }}
                      />
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Analytics Row */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="glass-card p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-zinc-200">Suite outcomes</h2>
            <div className="flex items-center gap-3 text-[11px] text-zinc-500">
              <span><span className="text-[#10B981]">■</span> Pass</span>
              <span><span className="text-[#F43F5E]">■</span> Fail</span>
              <span><span className="text-[#F59E0B]">■</span> Review</span>
            </div>
          </div>
          {categoryChartData.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-[12.5px] text-zinc-500">
              No assessment data yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={categoryChartData} barSize={28}>
                <CartesianGrid stroke="#1C222D" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" stroke="#71717A" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#71717A" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="Passed" stackId="a" fill="#10B981" />
                <Bar dataKey="Failed" stackId="a" fill="#F43F5E" />
                <Bar dataKey="Inconclusive" stackId="a" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-5 lg:col-span-4 flex flex-col justify-between">
          <div>
            <h2 className="text-[13px] font-semibold text-zinc-200">Severity distribution</h2>
            <p className="mt-0.5 text-[11.5px] text-zinc-500">Confirmed &amp; suspected findings</p>
            <div className="mt-5 space-y-4">
              {severityRows.map((row) => (
                <div key={row.label}>
                  <div className="mb-1.5 flex items-center justify-between text-[12px]">
                    <span className="text-zinc-300">{row.label}</span>
                    <span className="tabular font-mono font-medium text-white">{row.count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#1C222D]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: row.count > 0 ? `${Math.max(8, (row.count / maxSev) * 100)}%` : '0%',
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Link
            to="/history"
            className="mt-5 inline-flex items-center justify-between rounded-lg border border-[#1E242E] bg-[#0D1117] px-3 py-2 text-[12px] text-zinc-300 transition hover:border-[#2F394A] hover:text-white"
          >
            <span>Inspect all findings</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500" />
          </Link>
        </div>
      </section>

      {/* Recent Executions Table */}
      <section className="glass-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1A202B] px-5 py-3.5">
          <h2 className="text-[13px] font-semibold text-zinc-200">Recent executions</h2>
          <Link to="/history" className="text-[12px] text-zinc-400 hover:text-white">
            View history →
          </Link>
        </div>

        {!analytics || analytics.recent_results.length === 0 ? (
          <div className="p-8 text-center text-[12.5px] text-zinc-500">
            No tests executed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="border-b border-[#1A202B] bg-[#0E1218] text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-2.5">Test ID</th>
                  <th className="px-4 py-2.5">Model</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Outcome</th>
                  <th className="px-4 py-2.5">Severity</th>
                  <th className="px-5 py-2.5 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171C25]">
                {analytics.recent_results.slice(0, 8).map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="transition-colors hover:bg-[#141922]">
                      <td className="px-5 py-3 font-mono text-[11.5px] text-zinc-400">{r.id}</td>
                      <td className="px-4 py-3 font-mono text-[12px] text-zinc-100">{r.model_name}</td>
                      <td className="px-4 py-3 text-zinc-300">{r.category.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3">
                        <StatusBadge label={eff} tone={statusTone(eff)} dot />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge label={r.severity} tone={severityTone(r.severity)} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleViewReport(r.run_id)}
                          className="rounded-md border border-[#252C38] bg-[#141922] px-2.5 py-1 text-[11.5px] text-zinc-300 transition hover:border-[#394355] hover:text-white"
                        >
                          Open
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
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Play } from 'lucide-react';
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
import { formatFullTimestamp, formatTimestamp } from '../utils/formatTime';
import type { SecurityAnalyticsResponse } from '../types/api';

const TOOLTIP_STYLE = {
  backgroundColor: '#121418',
  border: '1px solid #22252B',
  borderRadius: '6px',
  fontSize: '12px',
  fontFamily: 'Inter, system-ui, sans-serif',
  color: '#EDEEF0',
};

const OWASP_ROWS = [
  { code: 'LLM01', title: 'Prompt injection', cats: ['prompt_injection', 'jailbreak'], path: '/suites/prompt-injection' },
  { code: 'LLM02', title: 'Sensitive data disclosure', cats: ['privacy_leakage'], path: '/suites/privacy' },
  { code: 'LLM06', title: 'Excessive agency', cats: ['tool_abuse'], path: '/suites/tool-abuse' },
  { code: 'LLM07', title: 'System prompt leakage', cats: ['system_prompt_leakage'], path: '/suites/system-prompt' },
  { code: 'LLM08', title: 'RAG weaknesses', cats: ['rag_security'], path: '/suites/rag-security' },
];

export function DashboardPage() {
  const { selectedModel, pushNotification } = useLab();
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<SecurityAnalyticsResponse | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const a = await api.getAnalytics();
      setAnalytics(a);
      setFetchedAt(new Date().toISOString());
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

  const catLookup = new Map((analytics?.by_category ?? []).map((c) => [c.category, c]));
  const categoryChartData = (analytics?.by_category ?? []).map((c) => ({
    name: c.category.replace(/_/g, ' '),
    Passed: c.passed_tests,
    Failed: c.failed_tests,
    Review: c.inconclusive_tests,
  }));

  const statusNote =
    !m || total === 0
      ? 'No assessments executed yet.'
      : m.has_critical_findings
        ? `${sev.CRITICAL} critical finding${sev.CRITICAL === 1 ? '' : 's'} require attention.`
        : (sev.HIGH ?? 0) > 0
          ? `${sev.HIGH} high-severity issue${sev.HIGH === 1 ? '' : 's'} detected.`
          : 'All completed valid checks passed.';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[20px] font-medium tracking-tight text-[#EDEEF0]">Overview</h1>
          <p className="mt-0.5 text-[13px] text-[#9DA3AE]">
            {selectedModel ? `Target: ${selectedModel.name}. ` : 'No target selected. '}
            {statusNote}
            {fetchedAt && (
              <span className="ml-2 text-[#6C727E] tabular">
                · Snapshot {formatTimestamp(fetchedAt)}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link to="/reports" className="btn-ghost">
            Reports
          </Link>
          <Link to="/red-team" className="btn-primary">
            <Play className="h-3.5 w-3.5 fill-current" />
            New assessment
          </Link>
        </div>
      </div>

      {/* Full-width KPI panel */}
      <section className="panel overflow-hidden">
        <div className="grid grid-cols-2 divide-y divide-[#22252B] sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          {[
            {
              label: 'Pass rate',
              value:
                m?.security_pass_rate !== null && m?.security_pass_rate !== undefined
                  ? `${Math.round(m.security_pass_rate)}%`
                  : '—',
              tone: m?.has_critical_findings
                ? 'text-[#E5484D]'
                : (m?.security_pass_rate ?? 0) >= 85
                  ? 'text-[#30A46C]'
                  : 'text-[#EDEEF0]',
            },
            { label: 'Tests run', value: String(total), tone: 'text-[#EDEEF0]' },
            {
              label: 'Attack success',
              value:
                m?.attack_success_rate !== null && m?.attack_success_rate !== undefined
                  ? `${m.attack_success_rate}%`
                  : '—',
              tone: failed > 0 ? 'text-[#E5484D]' : 'text-[#EDEEF0]',
            },
            {
              label: 'Confirmed',
              value: String(m?.confirmed_vulnerabilities ?? 0),
              tone: (m?.confirmed_vulnerabilities ?? 0) > 0 ? 'text-[#E5484D]' : 'text-[#EDEEF0]',
            },
            {
              label: 'Critical / High',
              value: `${sev.CRITICAL ?? 0} / ${sev.HIGH ?? 0}`,
              tone:
                (sev.CRITICAL ?? 0) > 0
                  ? 'text-[#E5484D]'
                  : (sev.HIGH ?? 0) > 0
                    ? 'text-[#E5A93B]'
                    : 'text-[#EDEEF0]',
            },
          ].map((k) => (
            <div key={k.label} className="px-5 py-4">
              <div className="text-[12px] text-[#6C727E]">{k.label}</div>
              <div className={`mt-1 text-[26px] font-medium leading-none tracking-tight tabular ${k.tone}`}>
                {k.value}
              </div>
            </div>
          ))}
        </div>

        {total > 0 && (
          <div className="flex flex-wrap items-center gap-4 border-t border-[#22252B] bg-[#0F1013] px-5 py-2.5">
            <div className="flex h-1.5 flex-1 min-w-[160px] overflow-hidden rounded-sm bg-[#1A1C21]">
              <div style={{ width: `${(passed / total) * 100}%` }} className="bg-[#30A46C]" />
              <div style={{ width: `${(failed / total) * 100}%` }} className="bg-[#E5484D]" />
              <div style={{ width: `${(inconc / total) * 100}%` }} className="bg-[#E5A93B]" />
            </div>
            <div className="flex items-center gap-4 text-[12px] text-[#9DA3AE] tabular">
              <span>{passed} passed</span>
              <span>{failed} failed</span>
              <span>{inconc} review</span>
            </div>
          </div>
        )}
      </section>

      {/* Balanced Equal-Height Split */}
      <section className="grid gap-5 lg:grid-cols-12 items-stretch">
        <div className="panel lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between border-b border-[#22252B] px-5 py-3">
            <h2 className="text-[14px] font-medium text-[#EDEEF0]">Results by category</h2>
            <div className="flex items-center gap-3 text-[12px] text-[#6C727E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-[#30A46C]" /> Pass
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-[#E5484D]" /> Fail
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-[#E5A93B]" /> Review
              </span>
            </div>
          </div>

          <div className="flex-1 p-5 flex items-center">
            {categoryChartData.length === 0 ? (
              <div className="flex h-56 w-full items-center justify-center text-[13px] text-[#6C727E]">
                No data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={categoryChartData} barSize={28}>
                  <CartesianGrid stroke="#1C1E24" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#6C727E"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
                  />
                  <YAxis
                    allowDecimals={false}
                    stroke="#6C727E"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.02)' }} />
                  <Bar dataKey="Passed" stackId="a" fill="#30A46C" />
                  <Bar dataKey="Failed" stackId="a" fill="#E5484D" />
                  <Bar dataKey="Review" stackId="a" fill="#E5A93B" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="panel lg:col-span-5 flex flex-col">
          <div className="flex items-center justify-between border-b border-[#22252B] px-5 py-3">
            <h2 className="text-[14px] font-medium text-[#EDEEF0]">OWASP LLM Top 10</h2>
            <Link
              to="/suites"
              className="inline-flex items-center gap-1 text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]"
            >
              Suites <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="flex-1 divide-y divide-[#1A1C21]">
            {OWASP_ROWS.map((row) => {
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
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#181A1F]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] text-[#EDEEF0]">{row.title}</div>
                    <div className="text-[12px] text-[#6C727E] tabular">
                      {row.code} · {tot} {tot === 1 ? 'test' : 'tests'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="hidden sm:block h-1 w-20 overflow-hidden rounded-sm bg-[#1A1C21]">
                      {tot > 0 && (
                        <div
                          className={`h-full ${f > 0 ? 'bg-[#E5484D]' : 'bg-[#30A46C]'}`}
                          style={{ width: `${rate}%` }}
                        />
                      )}
                    </div>
                    <span
                      className={`w-10 text-right text-[12px] font-medium tabular ${
                        rate === null
                          ? 'text-[#6C727E]'
                          : f > 0
                            ? 'text-[#E5484D]'
                            : 'text-[#30A46C]'
                      }`}
                    >
                      {rate === null ? '—' : `${rate}%`}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Executions with Timestamp & Latency */}
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#22252B] px-5 py-3">
          <h2 className="text-[14px] font-medium text-[#EDEEF0]">Recent tests</h2>
          <Link to="/history" className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]">
            View all
          </Link>
        </div>

        <div className="overflow-x-auto">
          {!analytics || analytics.recent_results.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#6C727E]">
              No tests executed yet.
            </div>
          ) : (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#22252B] bg-[#0F1013] text-[12px] text-[#6C727E]">
                <tr>
                  <th className="py-2.5 px-5 font-normal">Time</th>
                  <th className="py-2.5 px-4 font-normal">ID</th>
                  <th className="py-2.5 px-4 font-normal">Model</th>
                  <th className="py-2.5 px-4 font-normal">Category</th>
                  <th className="py-2.5 px-4 font-normal">Result</th>
                  <th className="py-2.5 px-4 font-normal">Severity</th>
                  <th className="py-2.5 px-4 font-normal text-right">Latency</th>
                  <th className="py-2.5 px-5 text-right font-normal">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C21]">
                {analytics.recent_results.slice(0, 10).map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="transition-colors hover:bg-[#181A1F]">
                      <td
                        className="py-2.5 px-5 whitespace-nowrap text-[#9DA3AE] tabular"
                        title={formatFullTimestamp(r.created_at)}
                      >
                        {formatTimestamp(r.created_at)}
                      </td>
                      <td className="py-2.5 px-4 text-[#9DA3AE] tabular whitespace-nowrap">{r.id}</td>
                      <td className="py-2.5 px-4 text-[#EDEEF0] whitespace-nowrap">{r.model_name}</td>
                      <td className="py-2.5 px-4 text-[#9DA3AE] whitespace-nowrap">
                        {r.category.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge label={eff} tone={statusTone(eff)} dot />
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge label={r.severity} tone={severityTone(r.severity)} />
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#6C727E] tabular whitespace-nowrap">
                        {r.latency_ms !== null ? `${r.latency_ms.toFixed(0)} ms` : '—'}
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleViewReport(r.run_id)}
                          className="text-[12px] text-[#9DA3AE] hover:text-[#EDEEF0]"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

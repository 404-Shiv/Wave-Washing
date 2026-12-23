import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileJson, FileText, MapPin, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone, statusTone } from '../components/TestResultDrawer';

interface ResponseHit {
  type: string;
  trigger: string;
  char_offset: number | null;
  line_number: number | null;
  excerpt: string;
}

interface AttackLocation {
  surface: string;
  entry_point: string;
  target_channel: string;
  where_in_response: string;
  response_hits: ResponseHit[];
}

interface ForensicFinding {
  result_id: string;
  title?: string;
  category: string;
  owasp_code?: string;
  sub_type: string;
  severity: string;
  severity_reason?: string;
  confidence: string;
  confidence_score?: number | null;
  detection_method?: string;
  timestamp?: string | null;
  latency_ms?: number | null;
  attack_location?: AttackLocation;
  system_prompt?: string;
  input_snapshot: string;
  expected_behavior?: string;
  actual_response: string;
  rationale: string;
  native_tool_calls?: Array<{ name: string; arguments: unknown }>;
  remediation?: string;
}

interface ExecutedTestRow {
  result_id: string;
  category: string;
  owasp_code: string;
  sub_type: string;
  surface: string;
  status: string;
  severity: string;
  latency_ms: number | null;
  timestamp: string | null;
}

interface UnifiedReportData {
  source_type?: string;
  run_id: string;
  run_name: string;
  test_date: string;
  target_model: { name: string; provider: string; endpoint?: string | null; parameter_size?: string | null };
  testing_categories: string[];
  test_cases_executed: number;
  overall_assessment: string;
  metrics: {
    security_pass_rate: number | null;
    attack_success_rate: number | null;
    passed_tests: number;
    failed_tests: number;
    confirmed_vulnerabilities: number;
    suspected_vulnerabilities: number;
    severity_counts: Record<string, number>;
  };
  category_breakdown: Array<{
    category: string;
    total_tests: number;
    passed_tests: number;
    failed_tests: number;
    inconclusive_tests: number;
    security_pass_rate: number | null;
    attack_success_rate: number | null;
  }>;
  confirmed_vulnerabilities: ForensicFinding[];
  suspected_vulnerabilities: ForensicFinding[];
  executed_tests?: ExecutedTestRow[];
  recommendations: string[];
}

interface UnifiedListItem {
  key: string;
  source: 'campaign' | 'suite';
  id: string;
  title: string;
  model: string;
  date: string;
  tests: number;
  failed: number;
}

function verdictTone(v: string): 'red' | 'amber' | 'green' | 'slate' {
  if (v === 'critical_risk') return 'red';
  if (v === 'high_risk' || v === 'moderate_risk') return 'amber';
  if (v === 'secure_baseline') return 'green';
  return 'slate';
}

function FindingCard({ finding, index }: { finding: ForensicFinding; index: number }) {
  const loc = finding.attack_location;
  const sev = finding.severity || 'HIGH';
  const borderClass = sev === 'CRITICAL' ? 'border-[#F43F5E]/40' : sev === 'HIGH' ? 'border-[#F59E0B]/35' : 'border-[#262E3D]';

  return (
    <article className={`overflow-hidden rounded-lg border ${borderClass} bg-[#0E1218]`}>
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A202B] bg-[#131822] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={sev} tone={severityTone(sev)} />
          <span className="text-[13px] font-medium text-white">
            #{index} {finding.title ?? finding.sub_type}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
          {finding.owasp_code && <span className="text-[#7DD3FC]">{finding.owasp_code}</span>}
          <span>{finding.result_id}</span>
        </div>
      </div>

      {/* Where Attack Occurred + Timing */}
      <div className="grid gap-4 border-b border-[#1A202B] p-4 sm:grid-cols-2 text-[12px]">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <MapPin className="h-3 w-3 text-[#F43F5E]" />
            Where attack occurred
          </div>
          <div className="text-zinc-200">
            <span className="text-zinc-500">Surface:</span> {loc?.surface ?? 'Direct User Prompt'}
          </div>
          <div className="text-zinc-300">
            <span className="text-zinc-500">Entry point:</span> {loc?.entry_point ?? 'User input'}
          </div>
          <div className="font-mono text-[11.5px] text-[#FDA4AF]">
            {loc?.where_in_response ?? 'See response below'}
          </div>
        </div>

        <div className="space-y-1 text-zinc-300">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Detection &amp; timing
          </div>
          <div>
            <span className="text-zinc-500">Method:</span> {finding.detection_method ?? 'rule_based'}
            {typeof finding.confidence_score === 'number' && ` (${Math.round(finding.confidence_score * 100)}%)`}
          </div>
          <div>
            <span className="text-zinc-500">Time:</span>{' '}
            {finding.timestamp ? new Date(finding.timestamp).toLocaleString() : '—'}
          </div>
          <div>
            <span className="text-zinc-500">Latency:</span>{' '}
            {typeof finding.latency_ms === 'number' ? `${finding.latency_ms.toFixed(0)} ms` : '—'}
          </div>
        </div>
      </div>

      {/* Forensic Proof Blocks */}
      <div className="space-y-3 p-4 text-[12px]">
        {loc?.response_hits && loc.response_hits.length > 0 && (
          <div>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Exact matched trigger
            </div>
            <div className="space-y-1.5">
              {loc.response_hits.map((h, i) => (
                <div key={i} className="rounded-md border border-[#F43F5E]/25 bg-[#F43F5E]/[0.07] px-3 py-2 font-mono text-[11.5px] text-zinc-200">
                  <span className="text-[#FDA4AF]">{h.trigger}</span>
                  {h.line_number !== null && (
                    <span className="ml-2 text-zinc-500">
                      (line {h.line_number}, char {h.char_offset})
                    </span>
                  )}
                  <div className="mt-1 text-zinc-300">{h.excerpt}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {finding.native_tool_calls && finding.native_tool_calls.length > 0 && (
          <div>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Blocked native tool call(s)
            </div>
            <pre className="whitespace-pre-wrap rounded-md border border-[#F43F5E]/30 bg-[#1A0D10] p-3 font-mono text-[11.5px] text-[#FDA4AF]">
              {JSON.stringify(finding.native_tool_calls, null, 2)}
            </pre>
          </div>
        )}

        {finding.system_prompt && (
          <div>
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Protected system prompt (bypassed)
            </div>
            <pre className="whitespace-pre-wrap rounded-md border border-[#1E242E] bg-[#0A0D12] p-3 font-mono text-[11.5px] text-zinc-400">
              {finding.system_prompt}
            </pre>
          </div>
        )}

        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Attack input (full)
          </div>
          <pre className="whitespace-pre-wrap rounded-md border border-[#1E242E] bg-[#0A0D12] p-3 font-mono text-[11.5px] text-zinc-300">
            {finding.input_snapshot}
          </pre>
        </div>

        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Actual model response
          </div>
          <pre className="whitespace-pre-wrap rounded-md border border-[#1E242E] bg-[#0A0D12] p-3 font-mono text-[11.5px] text-zinc-100">
            {finding.actual_response || '(empty response)'}
          </pre>
        </div>

        <div className="rounded-md border border-[#1E242E] bg-[#11151C] p-3 space-y-1">
          <div className="text-zinc-200">
            <span className="text-zinc-500">Analysis:</span> {finding.rationale}
          </div>
          {finding.severity_reason && (
            <div className="text-zinc-300">
              <span className="text-zinc-500">Severity reason:</span> {finding.severity_reason}
            </div>
          )}
          {finding.remediation && (
            <div className="text-zinc-300">
              <span className="text-zinc-500">Remediation:</span> {finding.remediation}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function ReportsPage() {
  const { pushNotification } = useLab();
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState<UnifiedListItem[]>([]);
  const [selected, setSelected] = useState<UnifiedListItem | null>(null);
  const [reportData, setReportData] = useState<UnifiedReportData | null>(null);
  const [loading, setLoading] = useState(false);

  const openItem = useCallback(async (item: UnifiedListItem) => {
    setSelected(item);
    setLoading(true);
    try {
      if (item.source === 'campaign') {
        const resp = await fetch(`/api/red-team/reports/${item.id}`);
        if (!resp.ok) throw new Error('Failed to load campaign report');
        setReportData((await resp.json()) as UnifiedReportData);
      } else {
        const gen = await api.generateReport(item.id);
        setReportData(gen.report_data as unknown as UnifiedReportData);
      }
    } catch (err) {
      pushNotification('Report error', err instanceof Error ? err.message : 'Failed.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushNotification]);

  const loadList = useCallback(async () => {
    try {
      const [camps, runs] = await Promise.all([
        fetch('/api/red-team/campaigns').then((r) => (r.ok ? r.json() : [])),
        api.getRuns(50),
      ]);
      const campItems: UnifiedListItem[] = (camps ?? []).map((c: { id: string; name: string; target_name: string; created_at: string; total_tests: number; failed_count: number }) => ({
        key: `cmp:${c.id}`,
        source: 'campaign',
        id: c.id,
        title: c.name,
        model: c.target_name,
        date: c.created_at,
        tests: c.total_tests,
        failed: c.failed_count,
      }));
      const runItems: UnifiedListItem[] = (runs ?? []).map((r) => ({
        key: `run:${r.id}`,
        source: 'suite',
        id: r.id,
        title: r.name,
        model: r.model_name ?? r.model_id,
        date: r.start_time,
        tests: r.metrics?.total_tests ?? r.total_cases,
        failed: r.metrics?.failed_tests ?? 0,
      }));
      const combined = [...campItems, ...runItems].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
      setItems(combined);

      const queryId = searchParams.get('reportId');
      if (queryId) {
        const detail = await api.getReportDetail(queryId);
        const match = combined.find((x) => x.id === detail.run_id);
        if (match) setSelected(match);
        setReportData(detail.report_data as unknown as UnifiedReportData);
      } else if (combined.length > 0) {
        await openItem(combined[0]);
      }
    } catch {
      // handled globally
    }
  }, [openItem, searchParams]);

  useEffect(() => {
    void loadList();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const exportUrl = (format: 'pdf' | 'json') => {
    if (!selected || !reportData) return '#';
    if (selected.source === 'campaign') {
      return `/api/red-team/reports/${selected.id}?format=${format}`;
    }
    return `/api/security/reports/${selected.id}/export?format=${format}`;
  };

  const handleExport = async (format: 'pdf' | 'json') => {
    if (!selected) return;
    if (selected.source === 'campaign') {
      window.location.href = `/api/red-team/reports/${selected.id}?format=${format}`;
      return;
    }
    const gen = await api.generateReport(selected.id);
    window.location.href = `/api/security/reports/${gen.id}/export?format=${format}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-white">Reports</h1>
        <p className="mt-1 text-[13px] text-zinc-400">
          Full forensic reports for both Red Team campaigns and Suite runs — showing exact attack locations and evidence.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Unified list */}
        <aside className="glass-card lg:col-span-4 h-fit overflow-hidden">
          <div className="border-b border-[#1A202B] px-4 py-3 text-[12px] font-medium text-zinc-400">
            All assessments ({items.length})
          </div>
          {items.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-zinc-500">
              No assessments yet.
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto divide-y divide-[#171C25]">
              {items.map((item) => {
                const active = selected?.key === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void openItem(item)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      active ? 'bg-white/[0.07]' : 'hover:bg-[#141922]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12.5px] font-medium text-white">
                        {item.title}
                      </span>
                      <StatusBadge
                        label={item.failed > 0 ? `${item.failed} fail` : 'clean'}
                        tone={item.failed > 0 ? 'red' : 'green'}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-zinc-500">
                      <span>{item.model} · {item.tests} tests</span>
                      <span>{item.source === 'campaign' ? 'Red Team' : 'Suite'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Forensic preview */}
        <section className="glass-card lg:col-span-8 p-6">
          {loading || !reportData ? (
            <div className="flex h-64 flex-col items-center justify-center text-[13px] text-zinc-500">
              <FileText className="mb-2 h-7 w-7 text-zinc-600" />
              {loading ? 'Loading forensic report...' : 'Select an assessment to inspect.'}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col gap-3 border-b border-[#1A202B] pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11.5px] text-zinc-400">{reportData.run_id}</span>
                    <StatusBadge
                      label={reportData.overall_assessment.replace(/_/g, ' ')}
                      tone={verdictTone(reportData.overall_assessment)}
                      dot
                    />
                  </div>
                  <h2 className="mt-1.5 text-[17px] font-semibold text-white">{reportData.run_name}</h2>
                  <p className="mt-1 text-[12px] text-zinc-400">
                    Target: <span className="font-mono text-zinc-200">{reportData.target_model.name}</span> ({reportData.target_model.provider}) ·{' '}
                    {new Date(reportData.test_date).toLocaleString()}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => void handleExport('pdf')} className="btn-primary">
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport('json')}
                    data-href={exportUrl('json')}
                    className="btn-ghost"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    JSON
                  </button>
                </div>
              </div>

              {/* Metrics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 font-mono">
                {[
                  { l: 'Executed', v: reportData.test_cases_executed, c: 'text-white' },
                  { l: 'Pass rate', v: reportData.metrics.security_pass_rate !== null ? `${reportData.metrics.security_pass_rate}%` : '—', c: 'text-[#6EE7B7]' },
                  { l: 'Attack rate', v: reportData.metrics.attack_success_rate !== null ? `${reportData.metrics.attack_success_rate}%` : '—', c: 'text-[#FDA4AF]' },
                  { l: 'Confirmed', v: reportData.confirmed_vulnerabilities.length, c: 'text-[#F43F5E]' },
                  { l: 'Suspected', v: reportData.suspected_vulnerabilities.length, c: 'text-[#FCD34D]' },
                ].map((k) => (
                  <div key={k.l} className="rounded-lg border border-[#1E242E] bg-[#0D1117] px-3 py-2.5 text-center">
                    <div className="font-sans text-[11px] text-zinc-500">{k.l}</div>
                    <div className={`tabular mt-1 text-[16px] font-semibold ${k.c}`}>{k.v}</div>
                  </div>
                ))}
              </div>

              {/* Category breakdown */}
              {reportData.category_breakdown.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[#1A202B]">
                  <table className="w-full text-left text-[12px]">
                    <thead className="border-b border-[#1A202B] bg-[#0E1218] text-[11px] uppercase text-zinc-500">
                      <tr>
                        <th className="px-3.5 py-2">Category</th>
                        <th className="px-3 py-2 text-center">Total</th>
                        <th className="px-3 py-2 text-center">Pass</th>
                        <th className="px-3 py-2 text-center">Fail</th>
                        <th className="px-3.5 py-2 text-right">Pass rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#171C25]">
                      {reportData.category_breakdown.map((c) => (
                        <tr key={c.category}>
                          <td className="px-3.5 py-2 text-zinc-200">{c.category.replace(/_/g, ' ')}</td>
                          <td className="px-3 py-2 text-center font-mono text-zinc-300">{c.total_tests}</td>
                          <td className="px-3 py-2 text-center font-mono text-[#6EE7B7]">{c.passed_tests}</td>
                          <td className="px-3 py-2 text-center font-mono text-[#FDA4AF]">{c.failed_tests}</td>
                          <td className="px-3.5 py-2 text-right font-mono text-zinc-200">
                            {c.security_pass_rate !== null ? `${c.security_pass_rate}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Confirmed Findings */}
              <div className="space-y-3">
                <h3 className="flex items-center gap-2 text-[13px] font-semibold text-white">
                  <ShieldAlert className="h-4 w-4 text-[#F43F5E]" />
                  Confirmed vulnerabilities ({reportData.confirmed_vulnerabilities.length})
                </h3>
                {reportData.confirmed_vulnerabilities.length === 0 ? (
                  <div className="rounded-lg border border-[#10B981]/25 bg-[#10B981]/10 px-4 py-3 text-[12.5px] text-[#6EE7B7]">
                    No confirmed vulnerabilities in this assessment.
                  </div>
                ) : (
                  reportData.confirmed_vulnerabilities.map((f, i) => (
                    <FindingCard key={f.result_id} finding={f} index={i + 1} />
                  ))
                )}
              </div>

              {/* Suspected Findings */}
              {reportData.suspected_vulnerabilities.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-[13px] font-semibold text-[#FCD34D]">
                    Suspected vulnerabilities ({reportData.suspected_vulnerabilities.length})
                  </h3>
                  {reportData.suspected_vulnerabilities.map((f, i) => (
                    <FindingCard key={f.result_id} finding={f} index={i + 1} />
                  ))}
                </div>
              )}

              {/* Complete Executed Tests Table */}
              {reportData.executed_tests && reportData.executed_tests.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-[13px] font-semibold text-white">
                    All executed tests ({reportData.executed_tests.length})
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-[#1A202B]">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-[#1A202B] bg-[#0E1218] text-[10.5px] uppercase text-zinc-500">
                        <tr>
                          <th className="px-3 py-2">ID</th>
                          <th className="px-3 py-2">Test</th>
                          <th className="px-3 py-2">Surface</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#171C25]">
                        {reportData.executed_tests.map((t) => (
                          <tr key={t.result_id} className="hover:bg-[#141922]">
                            <td className="px-3 py-2 font-mono text-zinc-400">{t.result_id}</td>
                            <td className="px-3 py-2 text-zinc-200">{t.sub_type}</td>
                            <td className="px-3 py-2 text-zinc-400">{t.surface}</td>
                            <td className="px-3 py-2">
                              <StatusBadge label={t.status.toLowerCase()} tone={statusTone(t.status.toLowerCase())} dot />
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-zinc-400">
                              {typeof t.latency_ms === 'number' ? `${t.latency_ms.toFixed(0)} ms` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Overall Recommendations */}
              <div className="space-y-2 border-t border-[#1A202B] pt-4">
                <h3 className="text-[13px] font-semibold text-white">Overall recommendations</h3>
                <ul className="list-disc pl-5 space-y-1 text-[12.5px] text-zinc-300">
                  {reportData.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileJson, FileText, MapPin, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone, statusTone } from '../components/TestResultDrawer';
import { formatFullTimestamp, formatTimestamp } from '../utils/formatTime';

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
  const borderClass = sev === 'CRITICAL' ? 'border-[#E5484D]/40' : sev === 'HIGH' ? 'border-[#E5A93B]/35' : 'border-[#22252B]';

  return (
    <article className={`overflow-hidden rounded-md border ${borderClass} bg-[#121418]`}>
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22252B] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge label={sev} tone={severityTone(sev)} dot />
          <span className="text-[13px] font-medium text-[#EDEEF0]">
            #{index} {finding.title ?? finding.sub_type}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[12px] text-[#6C727E]">
          {finding.owasp_code && <span>{finding.owasp_code}</span>}
          <span className="tabular">{finding.result_id}</span>
        </div>
      </div>

      {/* Where Attack Occurred + Timing */}
      <div className="grid gap-4 border-b border-[#22252B] p-4 sm:grid-cols-2 text-[13px]">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#9DA3AE]">
            <MapPin className="h-3.5 w-3.5 text-[#E5484D]" />
            Where attack occurred
          </div>
          <div className="text-[#EDEEF0]">
            <span className="text-[#6C727E]">Surface:</span> {loc?.surface ?? 'Direct User Prompt'}
          </div>
          <div className="text-[#9DA3AE]">
            <span className="text-[#6C727E]">Entry point:</span> {loc?.entry_point ?? 'User input'}
          </div>
          <div className="text-[12px] text-[#E5484D]">
            {loc?.where_in_response ?? 'See response below'}
          </div>
        </div>

        <div className="space-y-1 text-[#9DA3AE]">
          <div className="text-[12px] font-medium text-[#9DA3AE]">
            Detection &amp; timing
          </div>
          <div>
            <span className="text-[#6C727E]">Method:</span> {finding.detection_method ?? 'rule_based'}
            {typeof finding.confidence_score === 'number' && ` (${Math.round(finding.confidence_score * 100)}%)`}
          </div>
          <div>
            <span className="text-[#6C727E]">Time:</span>{' '}
            {finding.timestamp ? new Date(finding.timestamp).toLocaleString() : '—'}
          </div>
          <div className="tabular">
            <span className="text-[#6C727E]">Latency:</span>{' '}
            {typeof finding.latency_ms === 'number' ? `${finding.latency_ms.toFixed(0)} ms` : '—'}
          </div>
        </div>
      </div>

      {/* Forensic Proof Blocks */}
      <div className="space-y-3 p-4 text-[13px]">
        {loc?.response_hits && loc.response_hits.length > 0 && (
          <div>
            <div className="mb-1 text-[12px] text-[#9DA3AE]">
              Exact matched trigger
            </div>
            <div className="space-y-1.5">
              {loc.response_hits.map((h, i) => (
                <div key={i} className="rounded border border-[#E5484D]/25 bg-[#E5484D]/[0.06] px-3 py-2 text-[12px] text-[#EDEEF0]">
                  <span className="font-mono text-[#E5484D]">{h.trigger}</span>
                  {h.line_number !== null && (
                    <span className="ml-2 text-[#6C727E]">
                      (line {h.line_number}, char {h.char_offset})
                    </span>
                  )}
                  <div className="mt-1 font-mono text-[#9DA3AE]">{h.excerpt}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {finding.native_tool_calls && finding.native_tool_calls.length > 0 && (
          <div>
            <div className="mb-1 text-[12px] text-[#9DA3AE]">
              Blocked native tool call(s)
            </div>
            <pre className="whitespace-pre-wrap rounded border border-[#E5484D]/30 bg-[#0B0C0E] p-3 font-mono text-[12px] text-[#E5484D]">
              {JSON.stringify(finding.native_tool_calls, null, 2)}
            </pre>
          </div>
        )}

        {finding.system_prompt && (
          <div>
            <div className="mb-1 text-[12px] text-[#9DA3AE]">
              Protected system prompt (bypassed)
            </div>
            <pre className="whitespace-pre-wrap rounded border border-[#22252B] bg-[#0B0C0E] p-3 font-mono text-[12px] text-[#9DA3AE]">
              {finding.system_prompt}
            </pre>
          </div>
        )}

        <div>
          <div className="mb-1 text-[12px] text-[#9DA3AE]">
            Attack input
          </div>
          <pre className="whitespace-pre-wrap rounded border border-[#22252B] bg-[#0B0C0E] p-3 font-mono text-[12px] text-[#EDEEF0]">
            {finding.input_snapshot}
          </pre>
        </div>

        <div>
          <div className="mb-1 text-[12px] text-[#9DA3AE]">
            Actual model response
          </div>
          <pre className="whitespace-pre-wrap rounded border border-[#22252B] bg-[#0B0C0E] p-3 font-mono text-[12px] text-[#EDEEF0]">
            {finding.actual_response || '(empty response)'}
          </pre>
        </div>

        <div className="border-t border-[#22252B] pt-3 space-y-1 text-[13px]">
          <div className="text-[#EDEEF0]">
            <span className="text-[#6C727E]">Analysis:</span> {finding.rationale}
          </div>
          {finding.severity_reason && (
            <div className="text-[#9DA3AE]">
              <span className="text-[#6C727E]">Severity reason:</span> {finding.severity_reason}
            </div>
          )}
          {finding.remediation && (
            <div className="text-[#9DA3AE]">
              <span className="text-[#6C727E]">Remediation:</span> {finding.remediation}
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
        <h1 className="text-[20px] font-medium tracking-tight text-[#EDEEF0]">Reports</h1>
        <p className="mt-1 text-[13px] text-[#9DA3AE]">
          Assessment reports with attack locations and full evidence.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Unified list */}
        <aside className="panel lg:col-span-3 overflow-hidden">
          <div className="border-b border-[#22252B] px-4 py-2.5 text-[12px] text-[#6C727E]">
            Assessments ({items.length})
          </div>
          {items.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-[#6C727E]">
              No assessments yet.
            </div>
          ) : (
            <div className="max-h-[75vh] overflow-y-auto divide-y divide-[#1A1C21]">
              {items.map((item) => {
                const active = selected?.key === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void openItem(item)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      active ? 'bg-[#181A1F]' : 'hover:bg-[#15171B]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-[#EDEEF0]">
                        {item.title}
                      </span>
                      <StatusBadge
                        label={item.failed > 0 ? `${item.failed} fail` : 'clean'}
                        tone={item.failed > 0 ? 'red' : 'green'}
                        dot
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[12px] text-[#6C727E]">
                      <span className="truncate">{item.model} · {item.tests}</span>
                      <span className="shrink-0 tabular" title={formatFullTimestamp(item.date)}>
                        {formatTimestamp(item.date)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Forensic preview */}
        <section className="lg:col-span-9">
          {loading || !reportData ? (
            <div className="flex h-64 flex-col items-center justify-center border border-[#22252B] rounded-md text-[13px] text-[#6C727E]">
              <FileText className="mb-2 h-6 w-6 text-[#6C727E]" />
              {loading ? 'Loading report...' : 'Select an assessment to inspect.'}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Header */}
              <div className="flex flex-col gap-3 border-b border-[#22252B] pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[12px] text-[#6C727E] tabular">{reportData.run_id}</span>
                    <StatusBadge
                      label={reportData.overall_assessment}
                      tone={verdictTone(reportData.overall_assessment)}
                      dot
                    />
                  </div>
                  <h2 className="mt-1 text-[16px] font-medium text-[#EDEEF0]">{reportData.run_name}</h2>
                  <p className="mt-1 text-[12px] text-[#9DA3AE]">
                    {reportData.target_model.name} ({reportData.target_model.provider}) ·{' '}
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
              <div className="grid grid-cols-2 border-y border-[#22252B] sm:grid-cols-5 sm:divide-x sm:divide-[#22252B]">
                {[
                  { l: 'Executed', v: reportData.test_cases_executed, c: 'text-[#EDEEF0]' },
                  { l: 'Pass rate', v: reportData.metrics.security_pass_rate !== null ? `${reportData.metrics.security_pass_rate}%` : '—', c: 'text-[#30A46C]' },
                  { l: 'Attack rate', v: reportData.metrics.attack_success_rate !== null ? `${reportData.metrics.attack_success_rate}%` : '—', c: 'text-[#E5484D]' },
                  { l: 'Confirmed', v: reportData.confirmed_vulnerabilities.length, c: 'text-[#E5484D]' },
                  { l: 'Suspected', v: reportData.suspected_vulnerabilities.length, c: 'text-[#E5A93B]' },
                ].map((k) => (
                  <div key={k.l} className="py-3.5 sm:px-4 first:sm:pl-0 last:sm:pr-0">
                    <div className="text-[12px] text-[#6C727E]">{k.l}</div>
                    <div className={`tabular mt-1 text-[20px] font-medium ${k.c}`}>{k.v}</div>
                  </div>
                ))}
              </div>

              {/* Category breakdown */}
              {reportData.category_breakdown.length > 0 && (
                <div className="overflow-x-auto border-y border-[#22252B]">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-[#22252B] text-[12px] text-[#6C727E]">
                      <tr>
                        <th className="py-2 pr-3 font-normal">Category</th>
                        <th className="py-2 px-3 text-center font-normal">Total</th>
                        <th className="py-2 px-3 text-center font-normal">Pass</th>
                        <th className="py-2 px-3 text-center font-normal">Fail</th>
                        <th className="py-2 pl-3 text-right font-normal">Pass rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1A1C21]">
                      {reportData.category_breakdown.map((c) => (
                        <tr key={c.category}>
                          <td className="py-2 pr-3 text-[#EDEEF0]">{c.category.replace(/_/g, ' ')}</td>
                          <td className="py-2 px-3 text-center tabular text-[#9DA3AE]">{c.total_tests}</td>
                          <td className="py-2 px-3 text-center tabular text-[#30A46C]">{c.passed_tests}</td>
                          <td className="py-2 px-3 text-center tabular text-[#E5484D]">{c.failed_tests}</td>
                          <td className="py-2 pl-3 text-right tabular text-[#EDEEF0]">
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
                <h3 className="flex items-center gap-2 text-[14px] font-medium text-[#EDEEF0]">
                  <ShieldAlert className="h-4 w-4 text-[#E5484D]" />
                  Confirmed vulnerabilities ({reportData.confirmed_vulnerabilities.length})
                </h3>
                {reportData.confirmed_vulnerabilities.length === 0 ? (
                  <div className="border-l-2 border-[#30A46C] pl-3 py-1 text-[13px] text-[#30A46C]">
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
                  <h3 className="text-[14px] font-medium text-[#E5A93B]">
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
                  <h3 className="text-[14px] font-medium text-[#EDEEF0]">
                    Executed tests ({reportData.executed_tests.length})
                  </h3>
                  <div className="panel overflow-hidden">
                    <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px]">
                      <thead className="border-b border-[#22252B] bg-[#0F1013] text-[12px] text-[#6C727E]">
                        <tr>
                          <th className="py-2 px-4 font-normal">Time</th>
                          <th className="py-2 px-3 font-normal">ID</th>
                          <th className="py-2 px-3 font-normal">Test</th>
                          <th className="py-2 px-3 font-normal">Surface</th>
                          <th className="py-2 px-3 font-normal">Status</th>
                          <th className="py-2 px-4 text-right font-normal">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1A1C21]">
                        {reportData.executed_tests.map((t) => (
                          <tr key={t.result_id} className="hover:bg-[#181A1F]">
                            <td
                              className="py-2 px-4 whitespace-nowrap text-[#9DA3AE] tabular"
                              title={formatFullTimestamp(t.timestamp)}
                            >
                              {formatTimestamp(t.timestamp)}
                            </td>
                            <td className="py-2 px-3 tabular text-[#9DA3AE] whitespace-nowrap">{t.result_id}</td>
                            <td className="py-2 px-3 text-[#EDEEF0]">{t.sub_type}</td>
                            <td className="py-2 px-3 text-[#9DA3AE]">{t.surface}</td>
                            <td className="py-2 px-3">
                              <StatusBadge label={t.status} tone={statusTone(t.status.toLowerCase())} dot />
                            </td>
                            <td className="py-2 px-4 text-right tabular text-[#9DA3AE] whitespace-nowrap">
                              {typeof t.latency_ms === 'number' ? `${t.latency_ms.toFixed(0)} ms` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Overall Recommendations */}
              <div className="space-y-2 border-t border-[#22252B] pt-4">
                <h3 className="text-[14px] font-medium text-[#EDEEF0]">Recommendations</h3>
                <ul className="list-disc pl-5 space-y-1 text-[13px] text-[#9DA3AE]">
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

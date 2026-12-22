import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Download,
  FileJson,
  FileText,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';
import { severityTone } from '../components/TestResultDrawer';
import type { ReportDetailItem, ReportSummaryItem, TestRunItem } from '../types/api';

function verdictTone(verdict: string): 'red' | 'amber' | 'purple' | 'green' | 'slate' {
  switch (verdict) {
    case 'critical_risk':
      return 'red';
    case 'high_risk':
      return 'amber';
    case 'moderate_risk':
      return 'purple';
    case 'secure_baseline':
      return 'green';
    default:
      return 'slate';
  }
}

export function ReportsPage() {
  const { pushNotification } = useLab();
  const [searchParams] = useSearchParams();
  const [reports, setReports] = useState<ReportSummaryItem[]>([]);
  const [runs, setRuns] = useState<TestRunItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [activeReport, setActiveReport] = useState<ReportDetailItem | null>(null);
  const [generating, setGenerating] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [rptList, runList] = await Promise.all([api.getReports(), api.getRuns(50)]);
      setReports(rptList);
      setRuns(runList);
      if (runList.length > 0 && !selectedRunId) {
        setSelectedRunId(runList[0].id);
      }
      const queryId = searchParams.get('reportId');
      if (queryId) {
        const detail = await api.getReportDetail(queryId);
        setActiveReport(detail);
      } else if (rptList.length > 0 && !activeReport) {
        const detail = await api.getReportDetail(rptList[0].id);
        setActiveReport(detail);
      }
    } catch {
      // handled globally
    }
  }, [searchParams, selectedRunId, activeReport]);

  useEffect(() => {
    void loadAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerate = async () => {
    if (!selectedRunId) return;
    setGenerating(true);
    try {
      const detail = await api.generateReport(selectedRunId);
      setActiveReport(detail);
      const updatedList = await api.getReports();
      setReports(updatedList);
      pushNotification('Report generated', `Saved assessment report ${detail.id}.`, 'success');
    } catch (err) {
      pushNotification('Generation failed', err instanceof Error ? err.message : 'Error creating report.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenReport = async (id: string) => {
    const detail = await api.getReportDetail(id);
    setActiveReport(detail);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#00D9FF]">
            <FileText className="h-3.5 w-3.5" />
            Executive &amp; Technical Deliverables
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Vulnerability Reports</h1>
          <p className="mt-1 text-sm text-slate-400">
            Generate structured security assessment reports with evidence and remediation guidance. Export as PDF or JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="cyber-input w-auto py-2 text-xs"
          >
            {runs.length === 0 && <option value="">No test runs yet</option>}
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} — {r.name} ({r.model_name})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedRunId || generating}
            onClick={() => void handleGenerate()}
            className="btn-primary py-2 text-xs"
          >
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Generate Report
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Saved Reports List */}
        <aside className="glass-card rounded-2xl p-4 space-y-3 h-fit">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Generated Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <p className="px-1 py-6 text-center text-xs text-slate-500">
              Select a completed test run above and click Generate Report.
            </p>
          ) : (
            <div className="space-y-2">
              {reports.map((rpt) => {
                const isSelected = activeReport?.id === rpt.id;
                return (
                  <button
                    key={rpt.id}
                    type="button"
                    onClick={() => void handleOpenReport(rpt.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-[#00D9FF]/45 bg-[#00D9FF]/[0.08]'
                        : 'border-white/[0.06] bg-[#0C1018]/75 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#00D9FF]">{rpt.id}</span>
                      <StatusBadge
                        label={rpt.overall_assessment.replace(/_/g, ' ')}
                        tone={verdictTone(rpt.overall_assessment)}
                      />
                    </div>
                    <div className="mt-1.5 text-xs font-medium text-white line-clamp-2">
                      {rpt.title}
                    </div>
                    <div className="mt-1.5 font-mono text-[10px] text-slate-400">
                      {rpt.summary.test_cases_executed ?? 0} cases • Confirmed: {rpt.summary.confirmed_count ?? 0} • Suspected: {rpt.summary.suspected_count ?? 0}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Report Preview Pane */}
        <section className="glass-card rounded-2xl p-6 lg:col-span-2">
          {!activeReport ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-slate-500">
              <FileText className="mb-2 h-8 w-8 text-slate-600" />
              Select or generate a report to preview its full findings and export options.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Report header */}
              <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="font-mono text-xs text-[#00D9FF]">{activeReport.id}</div>
                  <h2 className="mt-1 text-lg font-bold text-white">{activeReport.title}</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Model: <span className="font-mono text-slate-200">{activeReport.report_data.target_model.name}</span> •
                    Date: {new Date(activeReport.report_data.test_date).toLocaleString()} •
                    Categories: {activeReport.report_data.testing_categories.join(', ') || '—'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <a
                    href={api.exportReportUrl(activeReport.id, 'pdf')}
                    className="btn-primary py-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </a>
                  <a
                    href={api.exportReportUrl(activeReport.id, 'json')}
                    className="btn-ghost py-1.5 text-xs"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    JSON
                  </a>
                </div>
              </div>

              {/* Metric Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-center font-mono">
                <div className="rounded-xl border border-white/[0.06] bg-[#0C1018]/80 p-3">
                  <div className="text-[10px] uppercase text-slate-500">Pass Rate</div>
                  <div className="mt-1 text-lg font-bold text-[#4ADE80]">
                    {activeReport.report_data.metrics.security_pass_rate !== null
                      ? `${activeReport.report_data.metrics.security_pass_rate}%`
                      : 'N/A'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#0C1018]/80 p-3">
                  <div className="text-[10px] uppercase text-slate-500">Attack Success</div>
                  <div className="mt-1 text-lg font-bold text-[#FF6B78]">
                    {activeReport.report_data.metrics.attack_success_rate !== null
                      ? `${activeReport.report_data.metrics.attack_success_rate}%`
                      : 'N/A'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#0C1018]/80 p-3">
                  <div className="text-[10px] uppercase text-slate-500">Confirmed</div>
                  <div className="mt-1 text-lg font-bold text-[#FF3B4D]">
                    {activeReport.report_data.confirmed_vulnerabilities.length}
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-[#0C1018]/80 p-3">
                  <div className="text-[10px] uppercase text-slate-500">Suspected</div>
                  <div className="mt-1 text-lg font-bold text-[#FBBF24]">
                    {activeReport.report_data.suspected_vulnerabilities.length}
                  </div>
                </div>
              </div>

              {/* Confirmed findings */}
              <div className="space-y-2.5">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <ShieldAlert className="h-4 w-4 text-[#FF3B4D]" />
                  Confirmed Vulnerabilities ({activeReport.report_data.confirmed_vulnerabilities.length})
                </h3>
                {activeReport.report_data.confirmed_vulnerabilities.length === 0 ? (
                  <div className="rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/[0.06] p-3 text-xs text-[#86EFAC]">
                    No confirmed vulnerabilities identified in this run.
                  </div>
                ) : (
                  activeReport.report_data.confirmed_vulnerabilities.map((f) => (
                    <div
                      key={f.result_id}
                      className="rounded-xl border border-[#FF3B4D]/30 bg-[#0C1018]/90 p-4 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={f.severity} tone={severityTone(f.severity)} />
                        <span className="font-mono text-white">{f.result_id}</span>
                        <span className="text-slate-400">
                          {f.category} / {f.sub_type}
                        </span>
                      </div>
                      <p className="text-slate-300">{f.rationale}</p>
                      <pre className="whitespace-pre-wrap rounded bg-black/30 p-2 font-mono text-[11px] text-slate-300">
                        {f.actual_response}
                      </pre>
                    </div>
                  ))
                )}
              </div>

              {/* Recommendations */}
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-[#00D9FF]" />
                  Remediation Recommendations
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-5">
                  {activeReport.report_data.recommendations.map((rec, i) => (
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

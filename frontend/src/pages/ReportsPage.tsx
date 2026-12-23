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
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-medium text-[#38BDF8]">
            <FileText className="h-3.5 w-3.5" />
            Executive &amp; Technical Deliverables
          </div>
          <h1 className="text-[15px] font-medium tracking-tight text-zinc-100">Vulnerability Reports</h1>
          <p className="mt-1 text-[13px] text-zinc-400">
            Generate structured security assessment reports with evidence and remediation guidance. Export as PDF or JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="cyber-input w-auto py-2 text-[12px]"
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
            className="btn-primary py-2 text-[12px]"
          >
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Generate Report
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Saved Reports List */}
        <aside className="glass-card rounded-md p-4 space-y-3 h-fit">
          <h2 className="px-1 text-[12px] font-medium text-zinc-400">
            Generated Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <p className="px-1 py-6 text-center text-[12px] text-zinc-500">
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
                    className={`w-full rounded-md border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-zinc-200/70 bg-white/[0.08]'
                        : 'border-[#1E232C] bg-[#0E1218] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-[#38BDF8]">{rpt.id}</span>
                      <StatusBadge
                        label={rpt.overall_assessment.replace(/_/g, ' ')}
                        tone={verdictTone(rpt.overall_assessment)}
                      />
                    </div>
                    <div className="mt-1.5 text-[12px] font-medium text-white line-clamp-2">
                      {rpt.title}
                    </div>
                    <div className="mt-1.5 text-[12px] text-zinc-400">
                      {rpt.summary.test_cases_executed ?? 0} cases • Confirmed: {rpt.summary.confirmed_count ?? 0} • Suspected: {rpt.summary.suspected_count ?? 0}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Report Preview Pane */}
        <section className="glass-card rounded-md p-6 lg:col-span-2">
          {!activeReport ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-[12px] text-zinc-500">
              <FileText className="mb-2 h-8 w-8 text-zinc-600" />
              Select or generate a report to preview its full findings and export options.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Report header */}
              <div className="flex flex-col gap-3 border-b border-[#1E232C] pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="text-[12px] text-[#38BDF8]">{activeReport.id}</div>
                  <h2 className="mt-1 text-[15px] font-medium text-white">{activeReport.title}</h2>
                  <p className="mt-1 text-[12px] text-zinc-400">
                    Model: <span className="text-zinc-200">{activeReport.report_data.target_model.name}</span> •
                    Date: {new Date(activeReport.report_data.test_date).toLocaleString()} •
                    Categories: {activeReport.report_data.testing_categories.join(', ') || '—'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <a
                    href={api.exportReportUrl(activeReport.id, 'pdf')}
                    className="btn-primary py-1.5 text-[12px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </a>
                  <a
                    href={api.exportReportUrl(activeReport.id, 'json')}
                    className="btn-ghost py-1.5 text-[12px]"
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    JSON
                  </a>
                </div>
              </div>

              {/* Metric Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-center">
                <div className="rounded-md border border-[#1E232C] bg-[#0E1218] p-3">
                  <div className="text-[12px] uppercase text-zinc-500">Pass Rate</div>
                  <div className="mt-1 text-[15px] font-medium text-[#86EFAC]">
                    {activeReport.report_data.metrics.security_pass_rate !== null
                      ? `${activeReport.report_data.metrics.security_pass_rate}%`
                      : 'N/A'}
                  </div>
                </div>
                <div className="rounded-md border border-[#1E232C] bg-[#0E1218] p-3">
                  <div className="text-[12px] uppercase text-zinc-500">Attack Success</div>
                  <div className="mt-1 text-[15px] font-medium text-[#FCA5A5]">
                    {activeReport.report_data.metrics.attack_success_rate !== null
                      ? `${activeReport.report_data.metrics.attack_success_rate}%`
                      : 'N/A'}
                  </div>
                </div>
                <div className="rounded-md border border-[#1E232C] bg-[#0E1218] p-3">
                  <div className="text-[12px] uppercase text-zinc-500">Confirmed</div>
                  <div className="mt-1 text-[15px] font-medium text-[#EF4444]">
                    {activeReport.report_data.confirmed_vulnerabilities.length}
                  </div>
                </div>
                <div className="rounded-md border border-[#1E232C] bg-[#0E1218] p-3">
                  <div className="text-[12px] uppercase text-zinc-500">Suspected</div>
                  <div className="mt-1 text-[15px] font-medium text-[#FBBF24]">
                    {activeReport.report_data.suspected_vulnerabilities.length}
                  </div>
                </div>
              </div>

              {/* Confirmed findings */}
              <div className="space-y-2.5">
                <h3 className="flex items-center gap-2 text-[12px] font-medium text-zinc-300">
                  <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
                  Confirmed Vulnerabilities ({activeReport.report_data.confirmed_vulnerabilities.length})
                </h3>
                {activeReport.report_data.confirmed_vulnerabilities.length === 0 ? (
                  <div className="rounded-md border border-[#14532D] bg-[#0B1F14] p-3 text-[12px] text-[#86EFAC]">
                    No confirmed vulnerabilities identified in this run.
                  </div>
                ) : (
                  activeReport.report_data.confirmed_vulnerabilities.map((f) => (
                    <div
                      key={f.result_id}
                      className="rounded-md border border-[#7F1D1D] bg-[#0E1218] p-4 text-[12px] space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={f.severity} tone={severityTone(f.severity)} />
                        <span className="text-white">{f.result_id}</span>
                        <span className="text-zinc-400">
                          {f.category} / {f.sub_type}
                        </span>
                      </div>
                      <p className="text-zinc-300">{f.rationale}</p>
                      <pre className="whitespace-pre-wrap rounded bg-black/30 p-2 text-[12px] text-zinc-300">
                        {f.actual_response}
                      </pre>
                    </div>
                  ))
                )}
              </div>

              {/* Recommendations */}
              <div className="space-y-2">
                <h3 className="flex items-center gap-2 text-[12px] font-medium text-zinc-300">
                  <ShieldCheck className="h-4 w-4 text-[#38BDF8]" />
                  Remediation Recommendations
                </h3>
                <ul className="space-y-1.5 text-[12px] text-zinc-300 list-disc pl-5">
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

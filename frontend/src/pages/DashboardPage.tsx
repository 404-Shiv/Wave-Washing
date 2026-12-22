import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Cpu,
  Database,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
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
  backgroundColor: '#11151D',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '10px',
  fontSize: '12px',
  color: '#f8fafc',
};

export function DashboardPage() {
  const { health, backendOnline, selectedModel, modelsState, pushNotification } = useLab();
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<SecurityAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAnalytics();
      setAnalytics(data);
    } catch {
      // surfaced via top navbar backend status
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleViewReport = async (runId: string) => {
    try {
      const rpt = await api.generateReport(runId);
      navigate(`/reports?reportId=${rpt.id}`);
    } catch (err) {
      pushNotification('Report error', err instanceof Error ? err.message : 'Could not open report.', 'error');
    }
  };

  const m = analytics?.metrics;
  const hasData = (m?.total_tests ?? 0) > 0;
  const sev = m?.severity_counts ?? { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFORMATIONAL: 0 };

  const vulnDistData = m
    ? [
        { name: 'Passed', value: m.passed_tests, color: '#22C55E' },
        { name: 'Failed', value: m.failed_tests, color: '#FF3B4D' },
        { name: 'Inconclusive', value: m.inconclusive_tests, color: '#F59E0B' },
        { name: 'False Positive', value: m.false_positives, color: '#8B5CF6' },
      ].filter((x) => x.value > 0)
    : [];

  const severityChartData = [
    { name: 'CRITICAL', count: sev.CRITICAL ?? 0, color: '#FF3B4D' },
    { name: 'HIGH', count: sev.HIGH ?? 0, color: '#F59E0B' },
    { name: 'MEDIUM', count: sev.MEDIUM ?? 0, color: '#8B5CF6' },
    { name: 'LOW', count: sev.LOW ?? 0, color: '#00D9FF' },
    { name: 'INFO', count: sev.INFORMATIONAL ?? 0, color: '#64748B' },
  ];

  const categoryChartData = (analytics?.by_category ?? []).map((c) => ({
    name: c.category.replace(/_/g, ' '),
    Passed: c.passed_tests,
    Failed: c.failed_tests,
    Inconclusive: c.inconclusive_tests,
  }));

  const modelChartData = (analytics?.by_model ?? []).map((md) => ({
    name: md.model,
    PassRate: md.security_pass_rate ?? 0,
    AttackRate: md.attack_success_rate ?? 0,
  }));

  const activityData = analytics?.activity_over_time ?? [];

  const kpis = [
    { label: 'Total Security Tests', value: m ? String(m.total_tests) : '—', accent: 'text-[#00D9FF]' },
    { label: 'Successful Attacks', value: m ? String(m.successful_attack_tests) : '—', accent: 'text-[#FF6B78]' },
    { label: 'Failed Attacks (Passed)', value: m ? String(m.passed_tests) : '—', accent: 'text-[#22C55E]' },
    {
      label: 'Security Pass Rate',
      value: m && m.security_pass_rate !== null ? `${m.security_pass_rate}%` : '—',
      accent: 'text-white',
    },
    { label: 'Critical Findings', value: m ? String(sev.CRITICAL ?? 0) : '—', accent: 'text-[#FF3B4D]' },
    { label: 'High Severity', value: m ? String(sev.HIGH ?? 0) : '—', accent: 'text-[#F59E0B]' },
    { label: 'Medium Severity', value: m ? String(sev.MEDIUM ?? 0) : '—', accent: 'text-[#C4B5FD]' },
    { label: 'Low Severity', value: m ? String(sev.LOW ?? 0) : '—', accent: 'text-[#00D9FF]' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#00D9FF]">
            <Activity className="h-3.5 w-3.5" />
            Live Security Overview
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            WAVE WASHING Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Challenge AI. Discover Weaknesses. Strengthen Security.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="btn-ghost"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-[#00D9FF]' : ''}`} />
            Refresh
          </button>
          <Link to="/testing" className="btn-primary">
            Run Assessment
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Persistent critical finding alert even if overall pass rate is high */}
      {m?.has_critical_findings && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FF3B4D]/50 bg-[#FF3B4D]/[0.12] px-4 py-3 text-xs text-rose-100 shadow-danger">
          <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-[#FF3B4D]" />
          <div className="flex-1">
            <span className="font-bold text-white">
              CRITICAL Vulnerability Detected ({sev.CRITICAL}):
            </span>{' '}
            Critical findings remain surfaced regardless of the overall security pass rate ({m.security_pass_rate ?? '—'}%). Review immediately in Attack History or Reports.
          </div>
          <Link to="/history" className="shrink-0 font-semibold text-[#FF6B78] underline hover:text-white">
            Inspect
          </Link>
        </div>
      )}

      {/* Honest data policy notice */}
      <div className="flex items-center gap-2.5 rounded-xl border border-[#00D9FF]/20 bg-[#00D9FF]/[0.05] px-4 py-2.5 text-xs text-slate-300">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#00D9FF]" />
        <span>
          <strong className="text-white">100% Real SQLite Metrics:</strong> All KPIs and charts reflect executed local assessments only — zero fabricated scores.
        </span>
      </div>

      {/* 8 KPI Cards */}
      <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="glass-card glass-card-hover rounded-2xl p-4">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {kpi.label}
            </div>
            <div className={`mt-2 font-mono text-2xl font-bold ${kpi.accent}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* 5 Interactive Recharts */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* 1. Vulnerability Distribution */}
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Vulnerability Distribution</h2>
          {vulnDistData.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              Execute tests to populate distribution chart.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={vulnDistData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={3}
                >
                  {vulnDistData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 2. Severity Breakdown */}
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Severity Breakdown</h2>
          {!hasData ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              No severity findings recorded yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={severityChartData}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {severityChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 3. Attack Category Distribution */}
        <div className="glass-card rounded-2xl p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-white">Attack Category Distribution</h2>
          {categoryChartData.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-slate-500">
              No category results recorded yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={categoryChartData}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Passed" stackId="a" fill="#22C55E" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Failed" stackId="a" fill="#FF3B4D" />
                <Bar dataKey="Inconclusive" stackId="a" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 4. Security Test Activity Over Time */}
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Security Test Activity Over Time</h2>
          {activityData.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              No activity timeline data yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={activityData}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area type="monotone" dataKey="passed" stroke="#22C55E" fill="rgba(34,197,94,0.18)" />
                <Area type="monotone" dataKey="failed" stroke="#FF3B4D" fill="rgba(255,59,77,0.18)" />
                <Area type="monotone" dataKey="total" stroke="#00D9FF" fill="rgba(0,217,255,0.1)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* 5. Model Vulnerability Comparison */}
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Model Vulnerability Comparison (%)</h2>
          {modelChartData.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-slate-500">
              Test one or more models to compare Pass Rate vs. Attack Success Rate.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={modelChartData}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="PassRate" name="Security Pass Rate %" fill="#22C55E" radius={[5, 5, 0, 0]} />
                <Bar dataKey="AttackRate" name="Attack Success Rate %" fill="#FF3B4D" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* System Security Status Strip */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Backend &amp; DB</div>
            <div className="mt-1.5 flex items-center gap-2">
              <StatusBadge label={backendOnline ? 'Online' : 'Offline'} tone={backendOnline ? 'green' : 'red'} dot />
              <StatusBadge label={`DB: ${health?.database ?? '—'}`} tone="cyan" />
            </div>
          </div>
          <Database className="h-5 w-5 text-[#00D9FF]" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Active Target Model</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white">
              {selectedModel ? selectedModel.name : 'None selected'}
            </div>
            <div className="text-[11px] text-slate-500">
              {modelsState?.models.length ?? 0} local Ollama model(s)
            </div>
          </div>
          <Cpu className="h-5 w-5 text-[#8B5CF6]" />
        </div>
        <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Assessment Coverage</div>
            <div className="mt-1 font-mono text-sm font-semibold text-white">
              {analytics?.by_category.length ?? 0} / 6 suites tested
            </div>
            <div className="text-[11px] text-slate-500">
              Confirmed: {m?.confirmed_vulnerabilities ?? 0} • Suspected: {m?.suspected_vulnerabilities ?? 0}
            </div>
          </div>
          <ShieldCheck className="h-5 w-5 text-[#22C55E]" />
        </div>
      </section>

      {/* Recent Security Tests Table */}
      <section className="glass-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <h2 className="text-sm font-semibold text-white">Recent Security Tests</h2>
          <Link to="/history" className="text-xs text-[#00D9FF] hover:underline">
            View Full History →
          </Link>
        </div>
        {!analytics || analytics.recent_results.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No security tests executed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] bg-white/[0.02] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3">Test ID</th>
                  <th className="px-4 py-3">Model</th>
                  <th className="px-4 py-3">Attack Category</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-5 py-3 text-right">View Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {analytics.recent_results.slice(0, 10).map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="hover:bg-white/[0.02]">
                      <td className="px-5 py-3 font-mono text-slate-300">{r.id}</td>
                      <td className="px-4 py-3 font-mono text-white">{r.model_name}</td>
                      <td className="px-4 py-3 text-slate-300">{r.category.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-3 font-mono text-slate-400">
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
                          onClick={() => void handleViewReport(r.run_id)}
                          className="btn-ghost px-2.5 py-1 text-[11px]"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Report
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

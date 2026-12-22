import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertOctagon, ArrowUpRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  backgroundColor: '#161B22',
  border: '1px solid #2A313D',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#e4e4e7',
};

export function DashboardPage() {
  const { pushNotification } = useLab();
  const navigate = useNavigate();
  const [analytics, setAnalytics] = useState<SecurityAnalyticsResponse | null>(null);

  const loadAnalytics = useCallback(async () => {
    try {
      const data = await api.getAnalytics();
      setAnalytics(data);
    } catch {
      // handled via top status dot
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
      pushNotification('Report error', err instanceof Error ? err.message : 'Failed.', 'error');
    }
  };

  const m = analytics?.metrics;
  const sev = m?.severity_counts ?? { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFORMATIONAL: 0 };

  const categoryChartData = (analytics?.by_category ?? []).map((c) => ({
    name: c.category.replace(/_/g, ' '),
    Passed: c.passed_tests,
    Failed: c.failed_tests,
  }));

  const severityChartData = [
    { name: 'Critical', count: sev.CRITICAL ?? 0, color: '#EF4444' },
    { name: 'High', count: sev.HIGH ?? 0, color: '#F59E0B' },
    { name: 'Medium', count: sev.MEDIUM ?? 0, color: '#38BDF8' },
    { name: 'Low', count: sev.LOW ?? 0, color: '#64748B' },
  ];

  const kpis = [
    { label: 'Tests', value: m ? String(m.total_tests) : '—', color: 'text-zinc-100' },
    {
      label: 'Pass rate',
      value: m && m.security_pass_rate !== null ? `${m.security_pass_rate}%` : '—',
      color: 'text-[#34D399]',
    },
    {
      label: 'Failed',
      value: m ? String(m.failed_tests) : '—',
      color: m && m.failed_tests > 0 ? 'text-[#F87171]' : 'text-zinc-300',
    },
    {
      label: 'Critical',
      value: m ? String(sev.CRITICAL ?? 0) : '—',
      color: (sev.CRITICAL ?? 0) > 0 ? 'text-[#EF4444]' : 'text-zinc-300',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-[18px] font-medium text-zinc-100">Dashboard</h1>
        <Link to="/testing" className="btn-primary">
          Run test
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {m?.has_critical_findings && (
        <div className="flex items-center justify-between rounded-md border border-[#7F1D1D] bg-[#261114] px-3.5 py-2.5 text-[12px] text-[#FCA5A5]">
          <span className="flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-[#EF4444]" />
            {sev.CRITICAL} critical vulnerability found.
          </span>
          <Link to="/history" className="underline text-white">
            View
          </Link>
        </div>
      )}

      {/* 4 essential KPIs */}
      <section className="glass-card grid grid-cols-2 divide-y divide-[#1C212A] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {kpis.map((k) => (
          <div key={k.label} className="px-4 py-4">
            <div className="text-[12px] text-zinc-500">{k.label}</div>
            <div className={`tabular mt-1 text-[20px] font-medium ${k.color}`}>{k.value}</div>
          </div>
        ))}
      </section>

      {/* 2 clean charts */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="glass-card p-4 lg:col-span-2">
          <div className="mb-3 text-[13px] font-medium text-zinc-200">By category</div>
          {categoryChartData.length === 0 ? (
            <div className="flex h-52 items-center justify-center text-[12px] text-zinc-500">
              No results yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={categoryChartData} barSize={26}>
                <CartesianGrid stroke="#1C212A" vertical={false} />
                <XAxis dataKey="name" stroke="#71717A" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#71717A" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="Passed" stackId="a" fill="#10B981" />
                <Bar dataKey="Failed" stackId="a" fill="#EF4444" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="glass-card p-4">
          <div className="mb-3 text-[13px] font-medium text-zinc-200">Severity</div>
          {!m || m.total_tests === 0 ? (
            <div className="flex h-52 items-center justify-center text-[12px] text-zinc-500">
              No data.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={severityChartData} barSize={24}>
                <CartesianGrid stroke="#1C212A" vertical={false} />
                <XAxis dataKey="name" stroke="#71717A" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} stroke="#71717A" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                  {severityChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Clean 5-column Recent table */}
      <section className="glass-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1C212A] px-4 py-3">
          <span className="text-[13px] font-medium text-zinc-200">Recent tests</span>
          <Link to="/history" className="text-[12px] text-zinc-400 hover:text-zinc-100">
            All history
          </Link>
        </div>

        {!analytics || analytics.recent_results.length === 0 ? (
          <div className="p-6 text-center text-[12px] text-zinc-500">No tests yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[#1C212A] text-[12px] text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5 font-normal">Model</th>
                  <th className="px-4 py-2.5 font-normal">Category</th>
                  <th className="px-4 py-2.5 font-normal">Status</th>
                  <th className="px-4 py-2.5 font-normal">Severity</th>
                  <th className="px-4 py-2.5 font-normal text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181C24]">
                {analytics.recent_results.slice(0, 8).map((r) => {
                  const eff = r.manual_override ?? r.detection_status;
                  return (
                    <tr key={r.id} className="hover:bg-[#141820]">
                      <td className="px-4 py-2.5 text-zinc-100">{r.model_name}</td>
                      <td className="px-4 py-2.5 text-zinc-400">
                        {r.category.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge label={eff} tone={statusTone(eff)} dot />
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge label={r.severity.toLowerCase()} tone={severityTone(r.severity)} />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleViewReport(r.run_id)}
                          className="text-[12px] text-zinc-400 hover:text-white"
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

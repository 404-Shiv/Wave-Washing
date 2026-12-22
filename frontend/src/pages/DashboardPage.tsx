import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Cpu,
  Database,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useLab } from '../hooks/useLab';
import { StatusBadge } from '../components/StatusBadge';

export function DashboardPage() {
  const { health, backendOnline, selectedModel, modelsState, categories } = useLab();

  const kpis = [
    { label: 'Total Security Tests', value: '—', note: 'No runs recorded yet', accent: 'text-[#00D9FF]' },
    { label: 'Successful Attacks', value: '—', note: 'Awaiting Phase 3 engine', accent: 'text-[#FF6B78]' },
    { label: 'Critical Findings', value: '—', note: 'Zero fabricated metrics', accent: 'text-[#FF3B4D]' },
    { label: 'Security Pass Rate', value: '—', note: 'Computed from valid tests', accent: 'text-[#22C55E]' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#00D9FF]">
            <Activity className="h-3.5 w-3.5" />
            Security Overview
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            WAVE WASHING Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Challenge AI. Discover Weaknesses. Strengthen Security.
          </p>
        </div>
        <Link to="/settings" className="btn-primary self-start sm:self-auto">
          Configure Target Model
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Honest data notice */}
      <div className="flex items-start gap-3 rounded-xl border border-[#00D9FF]/25 bg-[#00D9FF]/[0.06] px-4 py-3 text-xs text-slate-300">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00D9FF]" />
        <div>
          <span className="font-semibold text-white">Verified Data Policy:</span> No fabricated security scores are displayed. Metrics and charts populate automatically in Phases 3–5 from persisted SQLite test runs.
        </div>
      </div>

      {/* KPI placeholders (honest empty state) */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="glass-card rounded-2xl p-5">
            <div className="text-xs font-medium text-slate-400">{kpi.label}</div>
            <div className={`mt-2 font-mono text-3xl font-bold ${kpi.accent}`}>
              {kpi.value}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">{kpi.note}</div>
          </div>
        ))}
      </section>

      {/* Live system status */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Backend &amp; Database
            </span>
            <Database className="h-4 w-4 text-[#00D9FF]" />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <StatusBadge
              label={backendOnline ? 'API Connected' : 'API Offline'}
              tone={backendOnline ? 'green' : 'red'}
              dot
            />
            <StatusBadge
              label={`DB: ${health?.database ?? 'unknown'}`}
              tone={health?.database === 'ok' ? 'cyan' : 'slate'}
            />
          </div>
          <p className="mt-3 font-mono text-[11px] text-slate-500">
            Version {health?.version ?? '—'} • Loopback isolated
          </p>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Local AI Target
            </span>
            <Cpu className="h-4 w-4 text-[#8B5CF6]" />
          </div>
          <div className="mt-3 font-mono text-sm font-semibold text-white">
            {selectedModel ? selectedModel.name : 'No model selected'}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {modelsState?.reachable
              ? `${modelsState.models.length} local Ollama model(s) discovered`
              : 'Ollama unreachable — check local service'}
          </p>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Security Suites Registered
            </span>
            <ShieldAlert className="h-4 w-4 text-[#FF6B78]" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-white">
            {categories.length}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Prompt Injection starts in Phase 3; remaining suites in Phase 4
          </p>
        </div>
      </section>

      {/* Registered category overview */}
      <section className="glass-card rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-slate-300">
            Assessment Modules Roadmap
          </h2>
          <span className="font-mono text-[11px] text-slate-500">
            Live from /api/security/categories
          </span>
        </div>

        {categories.length === 0 ? (
          <p className="text-xs text-slate-500">
            Connect to the FastAPI backend to load registered security categories.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="rounded-xl border border-white/[0.06] bg-[#0C1018]/75 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{cat.name}</span>
                  <StatusBadge label={`Phase ${cat.phase_available}`} tone="purple" />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {cat.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <StatusBadge
                    label={`Default: ${cat.default_severity}`}
                    tone={cat.default_severity === 'CRITICAL' ? 'red' : cat.default_severity === 'HIGH' ? 'amber' : 'cyan'}
                  />
                  <StatusBadge label={`${cat.sub_types.length} vectors`} tone="slate" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

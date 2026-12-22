import { Link } from 'react-router-dom';
import { ArrowRight, Layers, Shield } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { useLab } from '../hooks/useLab';

interface SectionPlaceholderProps {
  title: string;
  subtitle: string;
  phase: number;
  categoryId?: string;
  highlights: string[];
}

export function SectionPlaceholderPage({
  title,
  subtitle,
  phase,
  categoryId,
  highlights,
}: SectionPlaceholderProps) {
  const { categories, selectedModel } = useLab();
  const category = categoryId ? categories.find((c) => c.id === categoryId) : null;

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[#8B5CF6]">
          <Layers className="h-3.5 w-3.5" />
          Scheduled for Phase {phase}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
        <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
      </div>

      <section className="glass-card rounded-2xl p-8">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#00D9FF]/30 bg-[#00D9FF]/10 text-[#00D9FF]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">
                  Module Ready for Implementation
                </h2>
                <StatusBadge label={`Phase ${phase}`} tone="purple" />
                <StatusBadge label="No Fake Data" tone="cyan" />
              </div>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-400">
                This workspace is intentionally empty until the real evaluation engine and SQLite persistence for this module are implemented in Phase {phase}. Active target:{' '}
                <span className="font-mono text-slate-200">
                  {selectedModel ? selectedModel.name : 'None selected'}
                </span>
                .
              </p>
            </div>
          </div>

          <Link to="/settings" className="btn-ghost shrink-0">
            Model Settings
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {highlights.map((item) => (
            <div
              key={item}
              className="rounded-xl border border-white/[0.06] bg-[#0C1018]/75 px-4 py-3 text-xs text-slate-300"
            >
              {item}
            </div>
          ))}
        </div>

        {category && category.sub_types.length > 0 && (
          <div className="mt-6 border-t border-white/[0.06] pt-5">
            <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Registered Test Vectors (from Backend API)
            </div>
            <div className="flex flex-wrap gap-2">
              {category.sub_types.map((st) => (
                <span
                  key={st}
                  className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-slate-300"
                >
                  {st}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

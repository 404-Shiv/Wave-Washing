import { Shield } from 'lucide-react';

export function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#00D9FF]/40 bg-gradient-to-br from-[#00D9FF]/20 via-[#11151D] to-[#8B5CF6]/20 shadow-cyan">
        <Shield className="h-4 w-4 text-[#00D9FF]" strokeWidth={2.2} />
        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#22C55E] ring-2 ring-[#080A0F]" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-[0.14em] text-white">
            WAVE <span className="text-[#00D9FF]">WASHING</span>
          </div>
          <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">
            AI Red Team Lab
          </div>
        </div>
      )}
    </div>
  );
}

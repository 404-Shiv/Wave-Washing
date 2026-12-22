type Tone = 'cyan' | 'green' | 'red' | 'amber' | 'purple' | 'slate';

const TONE_MAP: Record<Tone, string> = {
  cyan: 'border-[#00D9FF]/35 bg-[#00D9FF]/[0.12] text-[#00D9FF]',
  green: 'border-[#22C55E]/35 bg-[#22C55E]/[0.12] text-[#4ADE80]',
  red: 'border-[#FF3B4D]/40 bg-[#FF3B4D]/[0.12] text-[#FF6B78]',
  amber: 'border-[#F59E0B]/40 bg-[#F59E0B]/[0.12] text-[#FBBF24]',
  purple: 'border-[#8B5CF6]/40 bg-[#8B5CF6]/[0.12] text-[#C4B5FD]',
  slate: 'border-white/10 bg-white/[0.04] text-slate-300',
};

const DOT_MAP: Record<Tone, string> = {
  cyan: 'bg-[#00D9FF]',
  green: 'bg-[#22C55E]',
  red: 'bg-[#FF3B4D]',
  amber: 'bg-[#F59E0B]',
  purple: 'bg-[#8B5CF6]',
  slate: 'bg-slate-400',
};

export function StatusBadge({
  label,
  tone = 'slate',
  dot = false,
  pulse = false,
}: {
  label: string;
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${TONE_MAP[tone]}`}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5">
          {pulse && (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${DOT_MAP[tone]}`}
            />
          )}
          <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${DOT_MAP[tone]}`} />
        </span>
      )}
      {label}
    </span>
  );
}

type Tone = 'cyan' | 'green' | 'red' | 'amber' | 'purple' | 'slate';

const TONE_MAP: Record<Tone, string> = {
  cyan: 'border-[#38BDF8]/25 bg-[#38BDF8]/10 text-[#7DD3FC]',
  green: 'border-[#10B981]/25 bg-[#10B981]/10 text-[#6EE7B7]',
  red: 'border-[#F43F5E]/30 bg-[#F43F5E]/10 text-[#FDA4AF]',
  amber: 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FCD34D]',
  purple: 'border-white/10 bg-white/[0.06] text-zinc-200',
  slate: 'border-white/[0.07] bg-white/[0.03] text-zinc-400',
};

const DOT_MAP: Record<Tone, string> = {
  cyan: 'bg-[#38BDF8]',
  green: 'bg-[#10B981]',
  red: 'bg-[#F43F5E]',
  amber: 'bg-[#F59E0B]',
  purple: 'bg-zinc-300',
  slate: 'bg-zinc-500',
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${TONE_MAP[tone]}`}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {pulse && (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${DOT_MAP[tone]}`}
            />
          )}
          <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${DOT_MAP[tone]}`} />
        </span>
      )}
      {label}
    </span>
  );
}

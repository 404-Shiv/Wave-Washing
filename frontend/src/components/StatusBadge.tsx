type Tone = 'cyan' | 'green' | 'red' | 'amber' | 'purple' | 'slate';

const TONE_MAP: Record<Tone, string> = {
  cyan: 'text-[#7DD3FC]',
  green: 'text-[#34D399]',
  red: 'text-[#F87171]',
  amber: 'text-[#FBBF24]',
  purple: 'text-zinc-300',
  slate: 'text-zinc-400',
};

const DOT_MAP: Record<Tone, string> = {
  cyan: 'bg-[#38BDF8]',
  green: 'bg-[#10B981]',
  red: 'bg-[#EF4444]',
  amber: 'bg-[#F59E0B]',
  purple: 'bg-zinc-400',
  slate: 'bg-zinc-500',
};

export function StatusBadge({
  label,
  tone = 'slate',
  dot = false,
}: {
  label: string;
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[12px] font-normal whitespace-nowrap ${TONE_MAP[tone]}`}
    >
      {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_MAP[tone]}`} />}
      {label}
    </span>
  );
}

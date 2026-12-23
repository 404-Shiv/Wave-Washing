type Tone = 'cyan' | 'green' | 'red' | 'amber' | 'purple' | 'slate';

const TEXT_MAP: Record<Tone, string> = {
  cyan: 'text-[#9DA3AE]',
  green: 'text-[#30A46C]',
  red: 'text-[#E5484D]',
  amber: 'text-[#E5A93B]',
  purple: 'text-[#EDEEF0]',
  slate: 'text-[#9DA3AE]',
};

const DOT_MAP: Record<Tone, string> = {
  cyan: 'bg-[#9DA3AE]',
  green: 'bg-[#30A46C]',
  red: 'bg-[#E5484D]',
  amber: 'bg-[#E5A93B]',
  purple: 'bg-[#9DA3AE]',
  slate: 'bg-[#6C727E]',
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
  const formatted = label
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .replace(/\b[A-Z]{3,}\b/g, (w) => w.charAt(0) + w.slice(1).toLowerCase());

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap ${TEXT_MAP[tone]}`}
    >
      {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_MAP[tone]}`} />}
      <span>{formatted}</span>
    </span>
  );
}

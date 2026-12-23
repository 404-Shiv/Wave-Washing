export function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-zinc-100 text-zinc-950 shadow-sm">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M1.5 9.5L3.8 3.5L6.3 11.5L8.6 5.2L10.8 11.5L14.5 3.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className="text-[13px] font-semibold tracking-tight text-white">
            Wave Washing
          </div>
          <div className="text-[10px] font-medium text-zinc-500">
            AI Red Team
          </div>
        </div>
      )}
    </div>
  );
}

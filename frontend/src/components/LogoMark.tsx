export function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2 select-none">
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-zinc-100"
      >
        <path
          d="M1.5 9.5L3.8 4L6.3 11L8.5 5.5L10.8 11.5L14.5 3.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="text-[13px] font-medium text-zinc-100">
          Wave Washing
        </span>
      )}
    </div>
  );
}

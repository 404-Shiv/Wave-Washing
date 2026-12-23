export function LogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2 select-none">
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        className="shrink-0 text-[#EDEEF0]"
        aria-hidden="true"
      >
        <path
          d="M1.5 9.5L3.8 3.5L6.3 11.5L8.6 5.2L10.8 11.5L14.5 3.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="text-[14px] font-medium tracking-tight text-[#EDEEF0]">
          Wave Washing
        </span>
      )}
    </div>
  );
}

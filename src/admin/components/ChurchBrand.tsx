export function ChurchBrand() {
  return (
    <span className="flex items-center gap-3 text-left">
      <svg viewBox="0 0 48 48" width="42" height="42" fill="none" stroke="#efcf8c" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <path d="M6 36V21a18 18 0 0 1 36 0v15M2 34q12-1 22 7 10-8 22-7M4 39q10 0 20 6 10-6 20-6" />
        <path strokeWidth="2.7" d="M24 12v23m-8-15h16" />
        <path d="M14 12l3 3m17-3-3 3M11 25l4-1m22 1-4-1M15 31l4-4m14 4-4-4" />
      </svg>
      <span>
        <span className="block text-white font-display text-[19px] leading-tight">Beholding Jesus</span>
        <span className="block text-[10px] mt-1 font-semibold text-[#efcf8c] tracking-[0.26em] uppercase">Church Admin</span>
      </span>
    </span>
  );
}

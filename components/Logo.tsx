// Footnote mark: an "F" with a superscript reference dot.
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <rect x="0.5" y="3.5" width="15" height="18" rx="2" fill="none" stroke="currentColor" />
        <path d="M5 17V8h6.5M5 12.5h5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="18.5" cy="3.5" r="3" fill="var(--color-human)" />
      </svg>
      <span className="font-serif text-[19px] font-medium tracking-tight">Footnote</span>
    </span>
  );
}

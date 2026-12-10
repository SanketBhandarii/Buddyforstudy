// Small things drawn by hand: every stroke here is an SVG path that the stylesheet can draw line by line
// (pathLength is 1, so a dash offset from 1 to 0 draws it whatever its real length).

/** A marker stroke under the word that matters. */
export function MarkerUnderline() {
  return (
    <svg className="hm-underline" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
      <path pathLength={1} d="M4 16 C 40 8, 90 6, 196 12" />
      <path pathLength={1} d="M10 20 C 60 14, 120 16, 180 18" />
    </svg>
  );
}

/** A tick, as a teacher marks a right answer. */
export function Tick({ className = '' }: { className?: string }) {
  return <svg className={`hm-tick ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path pathLength={1} d="M4 13 C 6 15, 8 17, 9.5 19 C 12 13, 16 8, 21 4" /></svg>;
}

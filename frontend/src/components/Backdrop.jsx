/** Quiet queue lanes behind the glass. Decorative only. */
export default function Backdrop() {
  return (
    <svg
      aria-hidden="true" viewBox="0 0 1440 1000" preserveAspectRatio="xMidYMid slice"
      className="fixed inset-0 w-full h-full -z-10 pointer-events-none print:hidden"
    >
      <g fill="none" strokeWidth="96" strokeLinejoin="miter">
        <path stroke="var(--lane-a)" d="M-60 170H1220V420H250V670H1500" />
        <path stroke="var(--lane-b)" d="M1500 890H690V720" />
        <path stroke="var(--lane-a)" d="M-60 890H450" />
      </g>
    </svg>
  );
}

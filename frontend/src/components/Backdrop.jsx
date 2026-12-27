/**
 * A quiet wash behind the glass. Decorative only. It has no edges of its own,
 * so the only lines on a page are the ones its content sits on.
 */
export default function Backdrop() {
  return (
    <div
      aria-hidden="true" className="fixed inset-0 -z-10 pointer-events-none print:hidden"
      style={{ background: 'linear-gradient(168deg, var(--lane-a) 0%, rgb(var(--ground)) 42%, rgb(var(--ground)) 62%, var(--lane-b) 100%)' }}
    />
  );
}

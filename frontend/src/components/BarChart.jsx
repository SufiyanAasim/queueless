/**
 * Single-series column chart. `bars` is [{ label, value, title }]. Every bar
 * carries its own label and value, so it also reads without hovering.
 */
export default function BarChart({ bars, height = 150, label }) {
  const max = Math.max(...bars.map(b => b.value), 1);
  // A day of hours has no room for 24 labels, so every third one is written.
  const step = bars.length > 12 ? 3 : 1;
  return (
    <div role="img" aria-label={`${label}: ${bars.filter(b => b.value).map(b => `${b.title || b.label} ${b.value}`).join(', ') || 'no data'}`} >
      <div className={`flex items-end ${step > 1 ? 'gap-0.5 px-2.5' : 'gap-1'}`}>
        {bars.map((b, i) => (
          <div key={i} className="flex-1 min-w-0 text-center" title={`${b.title || b.label}: ${b.value}`}>
            <div className="flex flex-col justify-end border-b border-field-line" style={{ height }}>
              {b.value > 0 && <span className="text-xs font-semibold leading-tight">{b.value}</span>}
              <div className="mx-auto w-full max-w-[40px] rounded-t-[3px] bg-accent" style={{ height: `${(b.value / max) * (height - 18)}px`, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }} />
            </div>
            <div className="mt-1.5 h-4 flex justify-center text-xs text-graphite whitespace-nowrap">{i % step === 0 ? b.label : ''}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

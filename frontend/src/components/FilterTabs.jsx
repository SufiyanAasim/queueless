/** Row of filters. `options` is [key, label, count?]. */
export default function FilterTabs({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2 mb-4">
      {options.map(([key, text, count]) => (
        <button key={key} onClick={() => onChange(key)} aria-pressed={value === key} className="choice min-h-[36px] px-3 text-sm font-medium">
          {text}{count !== undefined && <span className="text-graphite"> {count}</span>}
        </button>
      ))}
    </div>
  );
}

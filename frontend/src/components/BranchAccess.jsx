/** Which branches an admin may use. `value` is null for all of them, or a list of ids. */
export default function BranchAccess({ branches, value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  const row = 'flex items-center gap-3 min-h-[36px] text-sm';
  return (
    <fieldset>
      <legend className="label mb-1">Branches</legend>
      <label className={row}>
        <input type="checkbox" checked={value === null} onChange={e => onChange(e.target.checked ? null : [])} className="w-[18px] h-[18px] shrink-0" />Every branch, also new ones
      </label>
      {value !== null && branches.map(b => (
        <label key={b.id} className={`${row} ps-7`}>
          <input type="checkbox" checked={value.includes(b.id)} onChange={() => toggle(b.id)} className="w-[18px] h-[18px] shrink-0" />{b.name}
        </label>
      ))}
    </fieldset>
  );
}

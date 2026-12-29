import { currentBranch, switchBranch } from '../utils/branch.js';

/** Shows the branch and switches to another one. Nothing when there is only one. */
export default function BranchSelect({ branches, label, className = '' }) {
  if (!branches || branches.length < 2) return null;
  const known = branches.some(b => b.id === currentBranch());
  return (
    <select value={known ? currentBranch() : ''} onChange={e => switchBranch(e.target.value)} aria-label={label} className={`field ${className}`}>
      {!known && <option value="" disabled>{label}</option>}
      {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
}

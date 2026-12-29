import { useLanguage } from '../context/LanguageContext.jsx';
import { switchBranch } from '../utils/branch.js';
import { Page, PageHeader } from './ui.jsx';

/** Asked once, before a customer sees a queue, when there are several branches. */
export default function BranchPicker({ branches }) {
  const { t } = useLanguage();
  return (
    <Page>
      <PageHeader title={t('Which branch are you visiting?')} sub={t('Each branch has its own queue. You can change this at any time.')} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {branches.map(b => (
          <button key={b.id} onClick={() => switchBranch(b.id)} className="choice p-5 min-h-[88px] text-start text-lg font-semibold"><bdi>{b.name}</bdi></button>
        ))}
      </div>
    </Page>
  );
}

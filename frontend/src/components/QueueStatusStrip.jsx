import { useLanguage } from '../context/LanguageContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useQueueState } from '../hooks/useQueueState.js';
import { hasChosenBranch } from '../utils/branch.js';
import BranchSelect from './BranchSelect.jsx';
import { Icon } from './ui.jsx';

/** Who runs this queue, whether it is open, and what they want you to know. */
export default function QueueStatusStrip() {
  const cfg = useAppConfig();
  const { t } = useLanguage();
  const { state, announcement, loading, error } = useQueueState();
  // Nothing to say about a queue until the customer has picked a branch.
  if (cfg.branches?.length > 1 && !hasChosenBranch) {
    return <div className="border-b border-rule text-sm print:hidden"><div className="gutter py-2.5 font-semibold">{cfg.orgName}</div></div>;
  }
  const paused = state?.status === 'paused';
  const text = loading ? 'Checking the queue' : error || !state ? 'Live updates are off' : paused ? 'Queue paused' : 'Queue open';
  const dot = loading || error || !state ? 'bg-ash' : paused ? 'bg-warn' : 'bg-success';

  return (
    <div className="border-b border-rule text-sm print:hidden">
      <div className="gutter flex flex-wrap items-center gap-x-5 gap-y-1 py-2.5">
        <span className="font-semibold">{cfg.orgName}</span>
        <BranchSelect branches={cfg.branches} label={t('Branch')} className="!w-auto max-w-[220px] !min-h-[32px] !py-0.5 !text-sm" />
        {cfg.location && !(cfg.branches?.length > 1) && (
          <span className="inline-flex items-center gap-1.5 text-graphite"><Icon name="place" size={15} />{cfg.location}</span>
        )}
        <span className="sm:ms-auto inline-flex items-center gap-2 font-medium">
          <span className={`w-2 h-2 rounded-full ${dot}`} />{t(text)}
        </span>
      </div>
      {announcement?.message && (
        <div role="status" className="bg-warn-soft text-warn">
          <div className="gutter flex items-start gap-2.5 py-2.5 font-medium">
            <Icon name="message" size={17} className="mt-0.5" />
            <span><span className="font-semibold">{t('Notice')}: </span><bdi>{announcement.message}</bdi></span>
          </div>
        </div>
      )}
    </div>
  );
}

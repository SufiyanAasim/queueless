import { useAppConfig } from '../hooks/useAppConfig.js';
import { useQueueState } from '../hooks/useQueueState.js';
import { Icon } from './ui.jsx';

/** Who runs this queue, whether it is open, and what they want you to know. */
export default function QueueStatusStrip() {
  const cfg = useAppConfig();
  const { state, announcement, loading, error } = useQueueState();
  const paused = state?.status === 'paused';
  const text = loading ? 'Checking the queue' : error || !state ? 'Live updates are off' : paused ? 'Queue paused' : 'Queue open';
  const dot = loading || error || !state ? 'bg-ash' : paused ? 'bg-warn' : 'bg-success';

  return (
    <div className="mt-2 px-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm print:hidden">
      <span className="font-semibold">{cfg.orgName}</span>
      {cfg.location && (
        <span className="inline-flex items-center gap-1.5 text-graphite"><Icon name="place" size={15} />{cfg.location}</span>
      )}
      <span className="inline-flex items-center gap-2 text-graphite">
        <span className={`w-2 h-2 rounded-full ${dot}`} />{text}
      </span>
      {announcement?.message && (
        <span role="status" className="basis-full notice notice-warn mt-1 flex items-start gap-2.5">
          <Icon name="message" size={17} className="mt-0.5" />
          <span><span className="font-semibold">Notice: </span>{announcement.message}</span>
        </span>
      )}
    </div>
  );
}

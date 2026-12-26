import { Chip } from './ui.jsx';

export default function QueueStatusChips({ queue }) {
  return (
    <>
      {queue.archived ? <Chip>Archived</Chip> : queue.enabled ? <Chip tone="success">Active</Chip> : <Chip tone="warn">Disabled</Chip>}
      {queue.atCapacity && <Chip tone="accent">Full</Chip>}
    </>
  );
}

export const queueCode = (queue, number) =>
  (number == null ? 'None' : `${queue.prefix || queue.label.slice(0, 1).toUpperCase()}-${String(number).padStart(3, '0')}`);

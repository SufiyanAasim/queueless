export const SUGGESTIONS = [
  'Which queue has the longest wait?',
  'Give me a summary',
  'Is a rush expected?',
  'How can we reduce waiting?',
  'How is each staff member doing?',
];

/** Minimal, safe Markdown-ish text (bold, italic, bullets, line breaks). No HTML injection. */
export function AssistantText({ text }) {
  return String(text || '').split('\n').map((line, i) => {
    const isBullet = /^\s*[-*]\s+/.test(line);
    const parts = line.replace(/^\s*[-*]\s+/, '').split(/(\*\*[^*]+\*\*|_[^_]+_)/g).filter(Boolean).map((seg, j) => {
      if (/^\*\*[^*]+\*\*$/.test(seg)) return <strong key={j}>{seg.slice(2, -2)}</strong>;
      if (/^_[^_]+_$/.test(seg)) return <em key={j}>{seg.slice(1, -1)}</em>;
      return <span key={j}>{seg}</span>;
    });
    if (isBullet) return <li key={i} className="ml-4 list-disc">{parts}</li>;
    if (line.trim() === '') return <div key={i} className="h-2" />;
    return <p key={i} className="mb-1">{parts}</p>;
  });
}

export function ChatBubble({ mine, error, children }) {
  const look = mine ? 'bg-accent text-on-accent' : error ? 'bg-accent-soft text-accent' : 'tile';
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] px-3 py-2 rounded-control leading-snug break-words ${look}`}>{children}</div>
    </div>
  );
}

export function SuggestionList({ onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {SUGGESTIONS.map(s => (
        <button key={s} onClick={() => onPick(s)} className="choice px-2.5 py-1.5 text-[13px] font-medium">{s}</button>
      ))}
    </div>
  );
}

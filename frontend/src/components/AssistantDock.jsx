import { useState, useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { apiAssistant } from '../services/api.js';
import { onDock, openDock } from '../utils/docks.js';
import { AssistantText, ChatBubble, SuggestionList } from './AssistantText.jsx';
import { Icon } from './ui.jsx';

/** Floating assistant. Layout only mounts it for a signed-in admin or staff member. */
export default function AssistantDock() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, busy, open]);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => onDock(name => setOpen(name === 'assistant')), []);

  // The full workspace already covers this.
  if (pathname === '/assistant') return null;

  const send = async (text) => {
    const question = (text ?? input).trim();
    if (!question || busy) return;
    setInput('');
    const history = messages.filter(m => !m.error).map(m => ({ role: m.role, content: m.content }));
    setMessages(m => [...m, { role: 'user', content: question }]);
    setBusy(true);
    try {
      const res = await apiAssistant(question, history);
      setMessages(m => [...m, { role: 'assistant', content: res.answer }]);
    } catch {
      setMessages(m => [...m, { role: 'assistant', content: 'The queue data could not be reached. Please ask again in a moment.', error: true }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="print:hidden">
      <button
        onClick={() => (open ? setOpen(false) : openDock('assistant'))}
        className="btn-secondary popover fixed bottom-3 right-3 z-[60]" aria-expanded={open}
      >
        <Icon name={open ? 'down' : 'help'} />Ask
      </button>

      {open && (
        <section aria-label="Assistant" className="popover fixed bottom-[4.25rem] right-3 z-[60] w-[min(calc(100vw-1.5rem),24rem)] h-[min(calc(100vh-7rem),32rem)] flex flex-col">
          <div className="px-4 py-3 border-b border-rule flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Assistant</h2>
              <p className="text-[13px] text-graphite">Answers from your live queue data</p>
            </div>
            <Link to="/assistant" className="btn-text underline underline-offset-[3px]">Open full page</Link>
          </div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3 text-sm">
            {messages.length === 0 && <SuggestionList onPick={send} />}
            {messages.map((m, i) => (
              <ChatBubble key={i} mine={m.role === 'user'} error={m.error}>
                {m.role === 'assistant' ? <AssistantText text={m.content} /> : m.content}
              </ChatBubble>
            ))}
            {busy && <p role="status" className="text-graphite text-[13px]">Checking the data…</p>}
          </div>
          <form onSubmit={e => { e.preventDefault(); send(); }} className="border-t border-rule p-3 flex gap-2">
            <input value={input} onChange={e => setInput(e.target.value)} aria-label="Your question" placeholder="Ask about queues or waits" className="field" />
            <button disabled={busy || !input.trim()} className="btn-primary">Send</button>
          </form>
        </section>
      )}
    </div>
  );
}

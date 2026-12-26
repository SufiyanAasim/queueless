import { useState, useEffect, useRef, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useStaff } from '../context/StaffContext.jsx';
import {
  apiAssistant, apiListAiConversations, apiCreateAiConversation,
  apiGetAiConversation, apiUpdateAiConversation, apiDeleteAiConversation,
} from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { AssistantText, ChatBubble, SuggestionList } from '../components/AssistantText.jsx';
import { Icon, Notice, Page, PageHeader } from '../components/ui.jsx';

function exportConversation(conv) {
  const lines = [`# ${conv.title}`, ''];
  (conv.messages || []).forEach(m => {
    lines.push(`**${m.role === 'user' ? 'You' : 'Assistant'}:**`, m.content, '');
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${conv.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AssistantWorkspace() {
  const { user } = useAuth();
  const { staff } = useStaff();
  const me = user?.username || staff?.username || null;

  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [active, setActive] = useState(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [error, setError] = useState(null);
  const scrollRef = useRef(null);
  // Set while a question is being sent, so opening its new chat does not wipe it.
  const sending = useRef(false);

  const loadList = useCallback(async () => {
    try { setConversations(await apiListAiConversations()); } catch (e) { setError(apiError(e, 'Your saved chats could not be loaded.')); }
  }, []);

  const loadConversation = useCallback(async (id) => {
    try { setActive(await apiGetAiConversation(id)); } catch (e) { setError(apiError(e, 'This chat could not be opened.')); }
  }, []);

  useEffect(() => { if (me) loadList(); }, [me, loadList]);
  useEffect(() => {
    if (sending.current) return;
    if (activeId) loadConversation(activeId); else setActive(null);
  }, [activeId, loadConversation]);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [active, busy]);

  if (!user && !staff) return <Navigate to="/admin/login" replace />;

  const attempt = async (fn, fallback) => {
    setError(null);
    try { await fn(); } catch (e) { setError(apiError(e, fallback)); }
  };

  // The chat is saved once the first question is asked, so no empty ones pile up.
  const newChat = () => { setActiveId(null); setActive(null); setError(null); };

  const send = async (text) => {
    const question = (text ?? input).trim();
    if (!question || busy) return;
    const before = active;
    setInput('');
    setError(null);
    setBusy(true);
    sending.current = true;
    setActive(a => ({ ...a, messages: [...(a?.messages || []), { id: 'pending', role: 'user', content: question }] }));
    try {
      let id = activeId;
      if (!id) { id = (await apiCreateAiConversation()).id; setActiveId(id); }
      await apiAssistant(question, [], id);
      await loadConversation(id);
      await loadList();
    } catch (e) {
      setActive(before);
      setInput(question);
      setError(apiError(e, 'The assistant could not answer. Please try again.'));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const togglePin = (c) => attempt(async () => { await apiUpdateAiConversation(c.id, { pinned: !c.pinned }); await loadList(); }, 'The chat could not be pinned.');
  const rename = (c) => {
    const title = renameText.trim();
    setRenaming(null);
    if (!title || title === c.title) return;
    attempt(async () => {
      await apiUpdateAiConversation(c.id, { title });
      await loadList();
      if (c.id === activeId) await loadConversation(c.id);
    }, 'The chat could not be renamed.');
  };
  const remove = (c) => {
    if (!window.confirm(`Delete the chat "${c.title}"?`)) return;
    attempt(async () => {
      await apiDeleteAiConversation(c.id);
      if (c.id === activeId) newChat();
      await loadList();
    }, 'The chat could not be deleted.');
  };

  const tool = 'p-1.5 rounded-chip text-graphite hover:text-ink hover:bg-hover';
  return (
    <Page>
      <PageHeader title="Assistant" sub="Answers come only from your live queue data." />
      {error && <Notice tone="error" className="mb-4">{error}</Notice>}

      <div className="grid md:grid-cols-[260px_1fr] gap-4">
        <section aria-label="Saved chats" className="panel flex flex-col md:h-[calc(100vh-15rem)] md:min-h-[420px]">
          <div className="p-3"><button onClick={newChat} className="btn-secondary w-full">New chat</button></div>
          <ul className="flex-1 overflow-y-auto max-h-48 md:max-h-none px-2 pb-2">
            {conversations.length === 0 && <li className="px-3 py-4 text-sm text-graphite">Your chats are saved here.</li>}
            {conversations.map(c => (
              <li key={c.id} className={`group flex items-center gap-1 pl-2 pr-1 rounded-control ${c.id === activeId ? 'bg-accent-soft' : 'hover:bg-hover'}`}>
                {renaming === c.id ? (
                  <input
                    autoFocus value={renameText} aria-label="Chat name" onChange={e => setRenameText(e.target.value)} onBlur={() => rename(c)}
                    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }} className="field my-1 !min-h-[34px] !py-1 !text-sm"
                  />
                ) : (
                  <>
                    <button onClick={() => setActiveId(c.id)} disabled={busy} className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2 text-left text-sm font-medium">
                      {c.pinned && <Icon name="pin" size={14} className="text-accent" />}<span className="truncate">{c.title}</span>
                    </button>
                    <span className="flex md:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                      <button onClick={() => togglePin(c)} aria-label={`${c.pinned ? 'Unpin' : 'Pin'} ${c.title}`} className={tool}><Icon name="pin" size={15} /></button>
                      <button onClick={() => { setRenaming(c.id); setRenameText(c.title); }} aria-label={`Rename ${c.title}`} className={tool}><Icon name="edit" size={15} /></button>
                      <button onClick={() => remove(c)} aria-label={`Delete ${c.title}`} className={tool}><Icon name="trash" size={15} /></button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Chat" className="panel flex flex-col h-[calc(100vh-15rem)] min-h-[420px]">
          <div className="px-5 py-3 border-b border-rule flex items-center justify-between gap-3">
            <h2 className="font-semibold truncate">{active?.title || 'New chat'}</h2>
            {active?.id && active.messages?.length > 0 && <button onClick={() => exportConversation(active)} className="btn-text">Export</button>}
          </div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            {!active?.messages?.length && (
              <div><p className="mb-3 text-graphite">Ask about waits, counters or today's traffic.</p><SuggestionList onPick={send} /></div>
            )}
            {active?.messages?.map(m => <ChatBubble key={m.id} mine={m.role === 'user'}>{m.role === 'assistant' ? <AssistantText text={m.content} /> : m.content}</ChatBubble>)}
            {busy && <p role="status" className="text-sm text-graphite">Checking the data…</p>}
          </div>
          <form onSubmit={e => { e.preventDefault(); send(); }} className="border-t border-rule p-3 flex gap-2">
            <input value={input} onChange={e => setInput(e.target.value)} aria-label="Your question" placeholder="Ask about queues or waits" className="field" />
            <button disabled={busy || !input.trim()} className="btn-primary">Send</button>
          </form>
        </section>
      </div>
    </Page>
  );
}

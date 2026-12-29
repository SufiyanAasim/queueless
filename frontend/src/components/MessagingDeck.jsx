import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useStaff } from '../context/StaffContext.jsx';
import { timeAgo } from './notificationParts.jsx';
import { db, ref, onValue } from '../firebase.js';
import { onDock, openDock } from '../utils/docks.js';
import { ChatBubble } from './AssistantText.jsx';
import { Icon } from './ui.jsx';
import {
  apiListConversations, apiCreateConversation, apiGetMessages, apiSendMessage,
  apiDirectory, apiMarkConversationRead, apiReactMessage,
} from '../services/api.js';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '✅'];
const ATTACH_MAX = 256 * 1024;
const ATTACH_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

/**
 * Team messages, docked beside the assistant button. The unread count updates
 * live (even while closed) through the content-free signals/messages node.
 */
export default function MessagingDeck() {
  const { user } = useAuth();
  const { staff } = useStaff();
  const { pathname } = useLocation();
  const me = user?.username || staff?.username || null;

  const [open, setOpen] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => onDock(name => setOpen(name === 'messages')), []);

  const [view, setView] = useState('list');
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [selected, setSelected] = useState({});
  const [groupName, setGroupName] = useState('');
  const [text, setText] = useState('');
  const [pendingFile, setPendingFile] = useState(null);
  const [reactFor, setReactFor] = useState(null);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);
  const fileRef = useRef(null);

  const loadConversations = useCallback(async () => {
    try { setConversations(await apiListConversations()); } catch { /* noop */ }
  }, []);

  const loadMessages = useCallback(async (id) => {
    try { setMessages(await apiGetMessages(id)); } catch { /* noop */ }
  }, []);

  // Load + live-subscribe whenever signed in (badge stays live even when collapsed).
  useEffect(() => {
    if (!me) return undefined;
    loadConversations();
    return onValue(ref(db, 'signals/messages'), () => {
      loadConversations();
      if (activeId) loadMessages(activeId);
    }, () => {});
  }, [me, activeId, loadConversations, loadMessages]);

  useEffect(() => {
    if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, open]);

  if (!me) return null;

  const totalUnread = conversations.reduce((s, c) => s + (c.unread || 0), 0);

  const openChat = async (id) => {
    setError(null);
    setMessages([]);
    setActiveId(id);
    setView('chat');
    await loadMessages(id);
    try { await apiMarkConversationRead(id); } catch { /* noop */ }
    loadConversations();
  };

  const openNew = async () => {
    setView('new'); setSelected({}); setGroupName('');
    try { setDirectory(await apiDirectory()); } catch { /* noop */ }
  };

  const createGroup = async () => {
    const members = Object.keys(selected).filter(u => selected[u]);
    if (members.length === 0) return;
    const isDirect = members.length === 1;
    setBusy(true);
    try {
      const conv = await apiCreateConversation({ type: isDirect ? 'direct' : 'group', name: isDirect ? null : (groupName.trim() || 'New group'), members });
      await loadConversations();
      await openChat(conv.id);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not start the conversation.');
    } finally { setBusy(false); }
  };

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ATTACH_TYPES.includes(file.type)) return setError('That file type is not supported. Use PNG, JPEG, GIF, WebP or PDF.');
    if (file.size > ATTACH_MAX) return setError('That file is over 256 KB. Use Files for larger ones.');
    setError(null);
    const dataUrl = await readFileAsDataUrl(file);
    setPendingFile({ name: file.name, type: file.type, dataUrl });
  };

  const send = async () => {
    const body = text.trim();
    if ((!body && !pendingFile) || !activeId || busy) return;
    const attachment = pendingFile;
    setText(''); setPendingFile(null); setError(null);
    setBusy(true);
    try {
      const msg = await apiSendMessage(activeId, body, attachment);
      // The live signal may already have brought it in.
      setMessages(m => (m.some(x => x.id === msg.id) ? m : [...m, msg]));
    } catch (err) {
      // Give the text back so nothing typed is lost.
      setText(body); setPendingFile(attachment);
      setError(err.response?.data?.error || 'Could not send the message.');
    } finally { setBusy(false); }
  };

  const react = async (mid, emoji) => {
    setReactFor(null);
    try { await apiReactMessage(activeId, mid, emoji); await loadMessages(activeId); } catch { /* noop */ }
  };

  const active = conversations.find(c => c.id === activeId);
  const convTitle = (c) => c.type === 'direct' ? (c.members.find(m => m !== me) || 'Direct') : (c.name || 'Group');
  const myLast = [...messages].reverse().find(m => m.sender === me);
  const seenByOther = myLast && active?.reads && Object.entries(active.reads).some(([u, ts]) => u !== me && ts >= myLast.createdAt);

  const back = () => { setView('list'); setActiveId(null); setError(null); };
  const picked = Object.values(selected).filter(Boolean).length;
  const title = view === 'list' ? 'Team messages' : view === 'new' ? 'New conversation' : (active ? convTitle(active) : 'Conversation');

  return (
    <div className="print:hidden">
      <button
        onClick={() => (open ? setOpen(false) : openDock('messages'))}
        className="btn-secondary popover fixed bottom-3 right-[6.25rem] z-[60]" aria-expanded={open}
      >
        <Icon name={open ? 'down' : 'message'} />Messages
        {totalUnread > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-chip bg-accent text-on-accent text-[11px] font-bold grid place-items-center">{totalUnread > 99 ? '99+' : totalUnread}</span>
        )}
      </button>

      {open && (
        <section aria-label="Team messages" className="popover fixed bottom-[4.25rem] right-3 z-[60] w-[min(calc(100vw-1.5rem),23rem)] h-[min(calc(100vh-7rem),32rem)] flex flex-col">
          <div className="px-3 py-2 min-h-[50px] border-b border-rule flex items-center gap-1 shrink-0">
            {view !== 'list' && <button onClick={back} className="p-2 rounded-control hover:bg-hover" aria-label="Back to conversations"><Icon name="back" /></button>}
            <h2 className="text-sm font-semibold px-1 truncate">{title}</h2>
          </div>

          {view === 'list' && (
            <div className="flex-1 overflow-y-auto">
              <div className="p-3"><button onClick={openNew} className="btn-primary w-full">New conversation</button></div>
              {conversations.length === 0 ? (
                <p className="px-4 py-6 text-sm text-graphite text-center">No conversations yet.</p>
              ) : (
                <div className="rows border-t border-rule">
                  {conversations.map(c => (
                    <button key={c.id} onClick={() => openChat(c.id)} className="w-full text-left px-4 py-3 hover:bg-hover">
                      <span className="flex items-center justify-between gap-2">
                        <span className={`text-sm truncate ${c.unread ? 'font-bold' : 'font-medium'}`}>{convTitle(c)}</span>
                        <span className="flex items-center gap-2 shrink-0 text-xs text-graphite">
                          {c.unread > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-chip bg-accent text-on-accent text-[11px] font-bold grid place-items-center">{c.unread}</span>}
                          {timeAgo(c.lastMessage?.createdAt)}
                        </span>
                      </span>
                      <span className="block text-[13px] text-graphite truncate">
                        {c.type === 'group' && `${c.members.length} members, `}
                        {c.lastMessage ? `${c.lastMessage.sender}: ${c.lastMessage.text}` : 'no messages yet'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {view === 'new' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <p className="text-[13px] text-graphite">Pick one person for a private chat, or several for a group.</p>
              <div className="tile rows max-h-56 overflow-y-auto">
                {directory.map(u => (
                  <label key={u.username} className="flex items-center gap-3 px-3 min-h-[42px] text-sm cursor-pointer hover:bg-hover">
                    <input type="checkbox" checked={!!selected[u.username]} onChange={e => setSelected(s => ({ ...s, [u.username]: e.target.checked }))} className="w-4 h-4" />
                    <span className="flex-1 truncate">{u.displayName}</span>
                    <span className="text-xs text-graphite">{u.online ? 'Online, ' : ''}{u.role}</span>
                  </label>
                ))}
                {directory.length === 0 && <p className="px-3 py-3 text-sm text-graphite">No teammates yet.</p>}
              </div>
              {picked > 1 && (
                <input value={groupName} onChange={e => setGroupName(e.target.value)} aria-label="Group name" placeholder="Group name" maxLength={80} className="field" />
              )}
              {error && <p role="alert" className="notice notice-error">{error}</p>}
              <button onClick={createGroup} disabled={busy || picked === 0} className="btn-primary w-full">{busy ? 'Starting…' : 'Start conversation'}</button>
            </div>
          )}

          {view === 'chat' && (
            <>
              <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-sm">
                {messages.length === 0 && <p className="text-graphite text-center py-6">No messages yet.</p>}
                {messages.map(m => {
                  const mine = m.sender === me;
                  return (
                    <div key={m.id} className="group">
                      <ChatBubble mine={mine}>
                        {!mine && <div className="text-xs font-semibold text-graphite">{m.senderName}</div>}
                        {m.text && <div className="whitespace-pre-wrap">{m.text}</div>}
                        {m.attachment && (
                          m.attachment.type.startsWith('image/')
                            ? <img src={m.attachment.dataUrl} alt={m.attachment.name} className="mt-1 max-h-40 rounded-chip" />
                            : <a href={m.attachment.dataUrl} download={m.attachment.name} className="mt-1 inline-flex items-center gap-1 text-[13px] underline"><Icon name="clip" size={15} />{m.attachment.name}</a>
                        )}
                        <div className="text-[11px] mt-0.5 opacity-75">{timeAgo(m.createdAt)}</div>
                      </ChatBubble>
                      <div className={`flex items-center gap-1 mt-1 ${mine ? 'justify-end' : ''}`}>
                        {Object.entries(m.reactions || {}).map(([emoji, users]) => (
                          <button key={emoji} onClick={() => react(m.id, emoji)} title={Object.keys(users).join(', ')} className={`text-xs px-1.5 py-0.5 rounded-chip border ${users[me] ? 'border-accent bg-accent-soft' : 'border-field-line'}`}>
                            {emoji} {Object.keys(users).length}
                          </button>
                        ))}
                        {reactFor === m.id ? (
                          QUICK_REACTIONS.map(e => <button key={e} onClick={() => react(m.id, e)} aria-label={`React with ${e}`} className="p-1 rounded-chip hover:bg-hover">{e}</button>)
                        ) : (
                          <button onClick={() => setReactFor(m.id)} className="text-xs text-graphite hover:text-ink opacity-0 group-hover:opacity-100 focus:opacity-100 px-1">React</button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {seenByOther && <div className="text-xs text-graphite text-right">Seen</div>}
              </div>
              {(pendingFile || error) && (
                <div className="px-3 pt-2 text-[13px]">
                  {error && <p role="alert" className="notice notice-error">{error}</p>}
                  {pendingFile && (
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{pendingFile.name}</span>
                      <button onClick={() => setPendingFile(null)} className="btn-text">Remove</button>
                    </div>
                  )}
                </div>
              )}
              <form onSubmit={e => { e.preventDefault(); send(); }} className="border-t border-rule p-3 flex gap-2 shrink-0">
                <input ref={fileRef} type="file" accept={ATTACH_TYPES.join(',')} onChange={pickFile} className="hidden" />
                <button type="button" onClick={() => fileRef.current?.click()} className="btn-icon" aria-label="Attach a file"><Icon name="clip" /></button>
                <input value={text} onChange={e => setText(e.target.value)} aria-label="Message" placeholder="Message" className="field" />
                <button disabled={busy || (!text.trim() && !pendingFile)} className="btn-primary">Send</button>
              </form>
            </>
          )}
        </section>
      )}
    </div>
  );
}

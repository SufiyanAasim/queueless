import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { apiCreateShare } from '../services/api.js';
import { Icon, Loading, Notice } from './ui.jsx';

/**
 * Creates a secure share on open and presents the capability link + QR code.
 * `payload` = { type, title, data }.
 */
export default function ShareDialog({ payload, onClose }) {
  const [share, setShare] = useState(null);
  const [qr, setQr] = useState(null);
  const [err, setErr] = useState(null);
  const [copied, setCopied] = useState(false);
  // Snapshot the payload once; the dialog must create exactly ONE share even if
  // the parent re-renders (e.g. polling) and hands us a fresh payload object.
  const payloadRef = useRef(payload);
  const createdRef = useRef(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (createdRef.current) return;
    createdRef.current = true;
    apiCreateShare(payloadRef.current)
      .then(s => {
        setShare(s);
        QRCode.toDataURL(s.url, { margin: 1, width: 220 }).then(setQr).catch(() => {});
      })
      .catch(e => setErr(e.response?.data?.error || 'Could not create share link.'));
  }, []);

  const copy = async () => {
    try { await navigator.clipboard.writeText(share.url); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* noop */ }
  };

  // Rendered on <body>: a glass panel's blur would otherwise trap a fixed child inside it.
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/45 grid place-items-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Share" className="popover w-full max-w-md p-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="section-title">Share a snapshot</h2>
          <button onClick={onClose} className="p-2 -mr-2 rounded-control hover:bg-hover" aria-label="Close"><Icon name="close" /></button>
        </div>
        {err ? (
          <Notice tone="error">{err}</Notice>
        ) : !share ? (
          <Loading>Creating the link</Loading>
        ) : (
          <>
            <p className="text-sm text-graphite">Anyone with this link can view <span className="font-semibold text-ink">{share.title}</span> until {new Date(share.expiresAt).toLocaleDateString()}.</p>
            {qr && <img src={qr} alt="QR code for the shared link" className="mx-auto my-4 rounded-control" />}
            <div className="flex gap-2">
              <input readOnly value={share.url} aria-label="Shared link" className="field text-[13px]" onFocus={e => e.target.select()} />
              <button onClick={copy} className="btn-primary">{copied ? 'Copied' : 'Copy'}</button>
            </div>
            <a href={share.url} target="_blank" rel="noreferrer" className="btn-text mt-3 underline underline-offset-[3px]">Open the shared page</a>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

import { useState, useEffect, useRef, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useStaff } from '../context/StaffContext.jsx';
import { apiUploadFile, apiListFiles, apiGetFile, apiDeleteFile } from '../services/api.js';
import { apiError } from '../utils/tokens.js';
import { Empty, Icon, Loading, Notice, Page, PageHeader } from '../components/ui.jsx';

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = [
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/csv', 'text/plain',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip', 'application/x-zip-compressed',
];

function fmtSize(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
function readAsDataUrl(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}

export default function SharedFiles() {
  const { user } = useAuth();
  const { staff } = useStaff();
  const me = user?.username || staff?.username || null;

  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  const load = useCallback(async () => {
    try { setFiles(await apiListFiles()); } catch (e) { setErr(apiError(e, 'Your files could not be loaded.')); } finally { setLoading(false); }
  }, []);

  useEffect(() => { if (me) load(); }, [me, load]);

  if (!user && !staff) return <Navigate to="/admin/login" replace />;

  const upload = async (file) => {
    if (!file) return;
    setErr(null);
    if (!ALLOWED.includes(file.type)) { setErr('That file type is not supported.'); return; }
    if (file.size > MAX_BYTES) { setErr('That file is over the 2 MB limit.'); return; }
    setBusy(true);
    try {
      const dataUrl = await readAsDataUrl(file);
      await apiUploadFile({ name: file.name, type: file.type, dataUrl });
      await load();
    } catch (e) {
      setErr(apiError(e, 'The upload failed. Please try again.'));
    } finally { setBusy(false); }
  };

  const download = async (f) => {
    try {
      const full = await apiGetFile(f.id);
      const a = document.createElement('a');
      a.href = full.dataUrl; a.download = full.name; a.click();
    } catch { setErr('The file could not be downloaded.'); }
  };

  const remove = async (f) => {
    if (!window.confirm(`Delete ${f.name}?`)) return;
    try { await apiDeleteFile(f.id); load(); } catch (e) { setErr(apiError(e, 'The file could not be deleted.')); }
  };

  return (
    <Page>
      <PageHeader title="Files" sub="Reports and documents kept with your account. Only you see this list." />
      {err && <Notice tone="error" className="mb-4">{err}</Notice>}

      <button
        type="button" disabled={busy} onClick={() => inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
        onDrop={e => { e.preventDefault(); setDragOver(false); upload(e.dataTransfer.files?.[0]); }}
        className={`panel w-full mb-4 px-5 py-7 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center hover:bg-hover ${dragOver ? '!border-accent' : ''}`}
      >
        <Icon name="upload" size={22} className="text-accent" />
        <span><span className="font-semibold">{busy ? 'Uploading…' : 'Choose a file or drop it here'}</span> <span className="text-sm text-graphite">Images, PDF, Word, Excel, CSV or ZIP, up to 2 MB</span></span>
      </button>
      <input ref={inputRef} type="file" aria-label="File to upload" accept={ALLOWED.join(',')} onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} className="hidden" />

      {loading ? <Loading>Loading files</Loading> : files.length === 0 ? <Empty title="No files yet" /> : (
        <ul className="panel rows">
          {files.map(f => (
            <li key={f.id} className="px-5 py-3 flex items-center gap-4">
              <Icon name="doc" className="text-graphite" />
              <span className="flex-1 min-w-0">
                <span className="block font-semibold truncate">{f.name}</span>
                <span className="block text-[13px] text-graphite">{fmtSize(f.size)}, added {new Date(f.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
              </span>
              <button onClick={() => download(f)} className="btn-secondary btn-sm">Download</button>
              <button onClick={() => remove(f)} className="btn-text !text-accent">Delete</button>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

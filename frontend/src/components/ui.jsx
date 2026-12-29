/** Small building blocks shared by every screen. */
import { useContext } from 'react';
import { useLanguage } from '../context/LanguageContext.jsx';
import { ShellActions } from './shellContext.js';

const PATHS = {
  dash: 'M3 3h8v8H3zM13 3h8v5h-8zM13 11h8v10h-8zM3 14h8v7H3z',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
  list: 'M4 6h16M4 12h16M4 18h10',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  model: 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM10.5 7.5L6.5 16M13.5 7.5l4 8.5M8 19h8',
  doc: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7',
  message: 'M4 5h16v11H9l-5 4z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  folder: 'M3 6h6l2 2h10v11H3z',
  help: 'M4 4h16v12h-8l-4 4v-4H4zM9 9h6M9 12h4',
  key: 'M9 15a5 5 0 1 0 0-1zM13 13h8v3M18 13v3',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14 6l-6 6 6 6',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  exit: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  clip: 'M8 12v5a4 4 0 0 0 8 0V7a3 3 0 0 0-6 0v9a1 1 0 0 0 2 0V8',
  pin: 'M8 3h8l-1 7 3 4H6l3-4zM12 14v7',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  place: 'M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12zM12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
};

export function Icon({ name, size = 18, className = '' }) {
  return (
    <svg
      aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Wordmark({ className = 'text-[23px]' }) {
  return (
    <span className={`font-bold leading-none tracking-tight text-ink ${className}`} style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
      Queue<em className="text-accent">Less</em>
    </span>
  );
}

const WIDTHS = {
  narrow: 'max-w-md',
  form: 'max-w-2xl',
  reading: 'max-w-4xl',
  wide: 'max-w-[1680px]',
};

export function Page({ width = 'wide', className = '', children }) {
  return <div className={`page ${WIDTHS[width]} ${className}`}>{children}</div>;
}

export function PageHeader({ title, sub, children }) {
  const shellActions = useContext(ShellActions);
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 mb-5">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {sub && <div className="mt-1 text-sm text-graphite max-w-2xl">{sub}</div>}
      </div>
      {(children || shellActions) && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">{children}{shellActions}</div>
      )}
    </header>
  );
}

/** A short form or list beside its own heading, so the page still fills the frame. */
export function SplitPage({ title, sub, aside, children }) {
  return (
    <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-6 lg:gap-16 items-start">
      <header>
        <h1 className="text-[34px] lg:text-[48px] leading-[1.06] font-semibold tracking-[-0.035em]">{title}</h1>
        {sub && <p className="mt-3 lg:text-lg text-graphite max-w-md">{sub}</p>}
        {aside && <div className="mt-5">{aside}</div>}
      </header>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// Full class names: Tailwind drops component classes it cannot find written out.
const NOTICE = { warn: 'notice notice-warn', error: 'notice notice-error', success: 'notice notice-success' };
const CHIP = { accent: 'chip chip-accent', success: 'chip chip-success', warn: 'chip chip-warn' };

export function Notice({ tone = 'warn', className = '', children }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`${NOTICE[tone]} ${className}`}>{children}</div>
  );
}

export function Chip({ tone, children, className = '', ...rest }) {
  return <span className={`${CHIP[tone] || 'chip'} ${className}`} {...rest}>{children}</span>;
}

export function Stat({ label, value, hint, accent = false }) {
  return (
    <>
      <div className="label">{label}</div>
      <div className={`stat-value ${accent ? 'text-accent' : ''}`}>{value}</div>
      {hint && <div className="text-[13px] text-graphite">{hint}</div>}
    </>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="panel px-6 py-12 text-center">
      <div className="section-title">{title}</div>
      {children && <p className="mt-1 text-sm text-graphite">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Loading({ children = 'Loading' }) {
  return <div role="status" className="py-16 text-center text-sm text-graphite">{children}…</div>;
}

export function Field({ label, hint, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint block mt-1.5">{hint}</span>}
    </label>
  );
}

const STATUS = {
  missed: ['Missed', 'warn'],
  waiting: ['Waiting', 'warn'],
  called: ['Called', 'accent'],
  served: ['Served', 'success'],
  expired: ['Expired', ''],
};

export function TokenStatus({ status }) {
  const { t } = useLanguage();
  const [text, tone] = STATUS[status] || [status, ''];
  return <Chip tone={tone}>{t(text)}</Chip>;
}

/** Marks why a token is ahead of the regular order. */
export function TierChip({ token }) {
  const { t } = useLanguage();
  if (token.referred) return <Chip tone="accent">{t('Referred')}</Chip>;
  if (token.priority === 'priority') return <Chip tone="warn">{t('Priority')}</Chip>;
  return null;
}

import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useStaff } from '../context/StaffContext.jsx';
import { EnglishOnly, useLanguage } from '../context/LanguageContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { useDismiss } from '../hooks/useDismiss.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import { useSessionExpiry } from '../hooks/useSessionExpiry.js';
import { setFlash } from '../utils/flash.js';
import { ROLE_NAME } from '../utils/roles.js';
import { apiAdminProfile } from '../services/api.js';
import { branchesFor, branchOfPath, currentBranch, hasChosenBranch, switchBranch } from '../utils/branch.js';
import AssistantDock from './AssistantDock.jsx';
import Backdrop from './Backdrop.jsx';
import BranchPicker from './BranchPicker.jsx';
import BranchSelect from './BranchSelect.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import LanguageButton from './LanguageButton.jsx';
import MessagingDeck from './MessagingDeck.jsx';
import NotificationBell from './NotificationBell.jsx';
import QueueStatusStrip from './QueueStatusStrip.jsx';
import { ShellActions } from './shellContext.js';
import { Icon, Wordmark } from './ui.jsx';
import { RELEASE_BADGE } from '../config/release.js';

const ADMIN_NAV = [
  ['Operations', [
    ['/admin', 'Queue control', 'dash'],
    ['/admin/appointments', 'Appointments', 'calendar'],
    ['/admin/queues', 'Queues', 'list'],
  ]],
  ['Insights', [
    ['/admin/analytics', 'Analytics', 'chart'],
    ['/admin/report', 'Traffic report', 'doc'],
    ['/admin/training', 'Model training', 'model'],
    ['/admin/feedback', 'Feedback', 'message'],
    ['/assistant', 'Assistant', 'help'],
  ]],
  ['Organisation', [
    ['/admin/branches', 'Branches', 'place'],
    ['/admin/staff', 'Staff', 'user'],
    ['/admin/manage', 'Admins', 'shield'],
    ['/files', 'Files', 'folder'],
    ['/admin/audit', 'Audit log', 'clock'],
    ['/admin/setup', 'Settings', 'sliders'],
  ]],
];
const STAFF_NAV = [
  ['/staff', 'My counter', 'dash'],
  ['/files', 'Files', 'folder'],
  ['/assistant', 'Assistant', 'help'],
];
const PUBLIC_NAV = [
  ['/take', 'Take a token'],
  ['/book', 'Book a visit'],
  ['/lookup', 'Find my token'],
  ['/history', 'My tokens'],
];

const SHARED_PORTAL = ['/assistant', '/files', '/notifications'];
const SIGN_IN = ['/admin/login', '/staff/login'];
// Pages inside the customer frame that are not translated.
const ENGLISH_ONLY = /^\/(credits|share|admin|staff)/;

// Pages that make no sense before a branch is known.
const NEEDS_BRANCH = ['/', '/take', '/book', '/display', '/self-service'];

/** Which frame a page gets: 'bare', 'admin', 'staff' or 'public'. */
function shellFor(pathname, user, staff) {
  if (['/display', '/kiosk', '/self-service'].includes(pathname)) return 'bare';
  if (SIGN_IN.includes(pathname)) return 'public';
  if (pathname.startsWith('/admin')) return user ? 'admin' : 'public';
  if (pathname.startsWith('/staff')) return staff ? 'staff' : 'public';
  if (SHARED_PORTAL.includes(pathname)) return user ? 'admin' : staff ? 'staff' : 'public';
  return 'public';
}

function ThemeButton({ t = (text) => text }) {
  const { dark, toggle } = useTheme();
  const label = t(dark ? 'Use light theme' : 'Use dark theme');
  return (
    <button onClick={toggle} className="btn-icon" aria-label={label} title={label}>
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  );
}

function AccountMenu({ name, detail, links, onSignOut, up = false, children }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const item = 'flex items-center gap-3 min-h-[40px] w-full px-3 text-sm font-medium rounded-chip hover:bg-hover text-left';
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2.5 w-full p-1.5 rounded-control hover:bg-hover text-left">
        <span aria-hidden="true" className="w-9 h-9 shrink-0 grid place-items-center rounded-control bg-ink text-ground text-sm font-semibold">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold truncate">{name}</span>
          <span className="block text-[13px] text-graphite truncate">{detail}</span>
        </span>
        <Icon name={open !== up ? 'up' : 'down'} size={16} className="text-graphite" />
      </button>
      {open && (
        <div role="menu" className={`popover absolute z-50 w-56 p-1.5 ${up ? 'left-0 bottom-full mb-2' : 'right-0 top-full mt-2'}`}>
          {links.map(([to, label, icon]) => (
            <Link key={to} to={to} role="menuitem" onClick={() => setOpen(false)} className={item}><Icon name={icon} />{label}</Link>
          ))}
          {children}
          <button role="menuitem" onClick={onSignOut} className={`${item} text-accent`}><Icon name="exit" />Sign out</button>
        </div>
      )}
    </div>
  );
}

const navClass = ({ isActive }) =>
  `flex items-center gap-3 min-h-[40px] px-3 rounded-control text-sm transition-colors ${
    isActive ? 'bg-accent-soft text-accent font-semibold' : 'font-medium hover:bg-hover'
  }`;

// "/admin" and "/staff" are prefixes of every page below them.
const exact = (to) => to === '/admin' || to === '/staff';

function AdminNav() {
  return ADMIN_NAV.map(([group, items]) => (
    <div key={group}>
      <div className="px-3 pb-1 text-xs font-semibold text-graphite">{group}</div>
      {items.map(([to, label, icon]) => (
        <NavLink key={to} to={to} end={exact(to)} className={navClass}><Icon name={icon} />{label}</NavLink>
      ))}
    </div>
  ));
}

/** The last line of the admin and staff frames. */
function Footer({ docked = false, className = '' }) {
  return (
    <footer className={`border-t border-rule text-[13px] text-graphite print:hidden ${docked ? 'pb-16' : ''}`}>
      <div className={`flex flex-wrap items-center justify-between gap-3 py-4 ${className}`}>
        <span>{RELEASE_BADGE}</span>
        <Link to="/credits" className="font-medium hover:text-ink underline underline-offset-[3px]">Credits</Link>
      </div>
    </footer>
  );
}

function PublicFooter({ docked, portal, credits, t }) {
  const link = 'inline-block py-1 text-graphite hover:text-ink';
  return (
    <footer className={`bar border-t border-rule text-sm print:hidden ${docked ? 'pb-16' : ''}`}>
      <div className="gutter py-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Wordmark className="text-xl" />
          <p className="mt-2 text-graphite max-w-md">{t('Tokens, bookings and live waiting times.')}</p>
        </div>
        <nav aria-label={t('Customers')}>
          <div className="mb-1 font-semibold">{t('Customers')}</div>
          {PUBLIC_NAV.map(([to, label]) => <div key={to}><Link to={to} className={link}>{t(label)}</Link></div>)}
        </nav>
        <nav aria-label={t('Organisation')}>
          <div className="mb-1 font-semibold">{t('Organisation')}</div>
          <div><Link to={portal[0]} className={link}>{t(portal[1])}</Link></div>
          {!portal[2] && <div><Link to="/admin/login" className={link}>{t('Admin sign in')}</Link></div>}
          <div><Link to="/display" className={link}>{t('Display board')}</Link></div>
          <div><Link to="/credits" className={link}>{t('Credits')}</Link></div>
        </nav>
      </div>
      <div className="border-t border-rule">
        <div className="gutter py-4 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-graphite">
          <span dir="ltr">{RELEASE_BADGE}</span>
          {/* The credits page already says this in its heading. */}
          {!credits && <span dir="ltr">Developed by Muhammad Sufiyan Aasim</span>}
        </div>
      </div>
    </footer>
  );
}

export default function Layout({ children }) {
  const { user, logout, updateUser } = useAuth();
  const { staff, logout: staffLogout } = useStaff();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const cfg = useAppConfig();
  const { lang, dir, t } = useLanguage();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [menuOpen, setMenuOpen] = useState(false);

  // Signs out with a "session expired" notice when the JWT lapses.
  useSessionExpiry();
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  const shell = shellFor(pathname, user, staff);
  const severalBranches = cfg.branches?.length > 1;

  // A ticket belongs to one branch, and staff always work in their own.
  const wanted = shell === 'staff' ? staff.branch : branchOfPath(pathname);
  const elsewhere = Boolean(wanted) && wanted !== currentBranch();
  useEffect(() => { if (elsewhere) switchBranch(wanted, window.location.pathname); }, [elsewhere, wanted]);

  // An owner may have changed which branches this admin can use.
  const asAdmin = shell === 'admin';
  useEffect(() => {
    if (asAdmin && severalBranches) apiAdminProfile().then(p => updateUser({ branches: p.branches })).catch(() => {});
  }, [asAdmin, severalBranches, updateUser]);

  const english = ENGLISH_ONLY.test(pathname);
  const askBranch = severalBranches && !hasChosenBranch && NEEDS_BRANCH.includes(pathname);
  const page = <ErrorBoundary key={pathname}>{askBranch ? <BranchPicker branches={cfg.branches} /> : children}</ErrorBoundary>;
  const content = english ? <EnglishOnly>{page}</EnglishOnly> : page;
  if (elsewhere) return <Backdrop />;
  if (shell === 'bare') return <><Backdrop />{askBranch ? <main lang={lang} dir={dir} className="gutter py-10">{content}</main> : content}</>;

  const signOut = (area) => {
    setFlash('signed-out');
    if (area === 'staff') staffLogout(); else logout();
    navigate(`/${area}/login`, { replace: true });
  };

  const docks = (user || staff) && <><AssistantDock /><MessagingDeck /></>;
  const menuButton = (
    <button className="btn-icon lg:hidden" onClick={() => setMenuOpen(o => !o)} aria-expanded={menuOpen} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>
      <Icon name={menuOpen ? 'close' : 'menu'} />
    </button>
  );

  if (shell === 'admin') {
    const account = (
      <AccountMenu
        up={wide} name={user.displayName || user.username} detail={ROLE_NAME[user.role] || ROLE_NAME.admin}
        links={[['/admin/profile', 'My profile', 'user'], ['/admin/change-password', 'Change password', 'key'], ['/', 'Customer site', 'place'], ['/display', 'Display board', 'dash']]}
        onSignOut={() => signOut('admin')}
      />
    );
    const org = (
      <div className="text-[13px] text-graphite mt-1.5 leading-snug">
        {cfg.orgName !== 'QueueLess' ? cfg.orgName : 'Set your organisation name'}{!severalBranches && cfg.location && `, ${cfg.location}`}
      </div>
    );
    const branchSelect = <BranchSelect branches={branchesFor(user, cfg)} label="Branch" className="!min-h-[36px] !py-1 !text-sm mb-3" />;
    return (
      <div className="min-h-screen lg:flex lg:gap-4 p-3 sm:p-4">
        <Backdrop />
        {wide ? (
          <nav aria-label="Admin" className="panel sticky top-4 w-[216px] shrink-0 h-[calc(100vh-2rem)] flex flex-col p-3 print:hidden">
            <Link to="/admin" className="block px-3 pt-2 pb-4"><Wordmark />{org}</Link>
            {branchSelect}
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hide space-y-4"><AdminNav /></div>
            <div className="border-t border-rule mt-3 pt-2">{account}</div>
          </nav>
        ) : (
          <div className="panel sticky top-3 z-40 mb-4 p-2 pl-4 print:hidden">
            <div className="flex items-center gap-2">
              <Link to="/admin" className="flex-1"><Wordmark className="text-xl" /></Link>
              <NotificationBell /><ThemeButton />{menuButton}
            </div>
            {menuOpen && (
              <div className="mt-3 -ml-2 pb-1 max-h-[calc(100vh-6rem)] overflow-y-auto">
                <div className="px-3 pb-3">{org}</div>
                {branchSelect}
                <nav aria-label="Admin" className="grid sm:grid-cols-3 gap-4"><AdminNav /></nav>
                <div className="border-t border-rule mt-3 pt-2">{account}</div>
              </div>
            )}
          </div>
        )}
        <div className="flex-1 min-w-0 lg:pt-1 lg:pr-1 pb-16 flex flex-col">
          <main className="flex-1">
            <ShellActions.Provider value={wide ? <><NotificationBell /><ThemeButton /></> : null}>{content}</ShellActions.Provider>
          </main>
          <div className="mt-10"><Footer /></div>
        </div>
        {/* Wrapped, so the floating buttons do not count as flex columns. */}
        <div className="absolute">{docks}</div>
      </div>
    );
  }

  if (shell === 'staff') {
    const links = STAFF_NAV.map(([to, label, icon]) => (
      <NavLink key={to} to={to} end={exact(to)} className={navClass}><Icon name={icon} />{label}</NavLink>
    ));
    return (
      <div className="min-h-screen flex flex-col">
        <Backdrop />
        <header className="bar border-b border-rule sticky top-0 z-40 print:hidden">
          <div className="gutter flex items-center gap-2 min-h-[64px]">
            <Link to="/staff"><Wordmark className="text-xl" /></Link>
            <span className="hidden sm:block flex-1 min-w-0 truncate pl-2 text-sm text-graphite">
              {cfg.orgName}{cfg.location && `, ${cfg.location}`}
            </span>
            <nav aria-label="Staff" className="hidden lg:flex items-center gap-1">{links}</nav>
            <span className="flex-1 sm:hidden" />
            <NotificationBell /><ThemeButton />
            <div className="hidden lg:block w-48">
              <AccountMenu
                name={staff.displayName || staff.username} detail="Staff"
                links={[['/staff/profile', 'My profile', 'user'], ['/staff/change-password', 'Change password', 'key']]}
                onSignOut={() => signOut('staff')}
              />
            </div>
            {menuButton}
          </div>
          {menuOpen && !wide && (
            <nav aria-label="Staff" className="px-1 sm:px-3 pb-3">
              {links}
              <NavLink to="/staff/profile" className={navClass}><Icon name="user" />My profile</NavLink>
              <NavLink to="/staff/change-password" className={navClass}><Icon name="key" />Change password</NavLink>
              <button onClick={() => signOut('staff')} className={`${navClass({ isActive: false })} w-full text-accent`}><Icon name="exit" />Sign out</button>
            </nav>
          )}
        </header>
        <main className="gutter flex-1 pt-6 pb-10">{content}</main>
        <Footer docked={Boolean(docks)} className="gutter" />
        {docks}
      </div>
    );
  }

  const portal = user ? ['/admin', 'Open dashboard', true] : staff ? ['/staff', 'My counter', true] : ['/staff/login', 'Staff sign in'];
  return (
    <div lang={lang} dir={dir} className="min-h-screen flex flex-col">
      <Backdrop />
      <header className="bar border-b border-rule sticky top-0 z-40 print:hidden">
        <div className="gutter flex items-center gap-2 min-h-[64px]">
          <Link to="/" aria-label="QueueLess home"><Wordmark className="text-xl sm:text-[23px]" /></Link>
          <nav aria-label="Main" className="hidden lg:flex items-center gap-1 ps-6 flex-1">
            {PUBLIC_NAV.map(([to, label]) => <NavLink key={to} to={to} className={navClass}>{t(label)}</NavLink>)}
          </nav>
          <span className="flex-1 lg:hidden" />
          <LanguageButton />
          <ThemeButton t={t} />
          {!SIGN_IN.includes(pathname) && <Link to={portal[0]} className="btn-secondary hidden sm:inline-flex">{t(portal[1])}</Link>}
          {menuButton}
        </div>
        {menuOpen && !wide && (
          <nav aria-label="Main" className="px-1 sm:px-3 pb-3">
            {PUBLIC_NAV.map(([to, label]) => <NavLink key={to} to={to} className={navClass}>{t(label)}</NavLink>)}
            <NavLink to={portal[0]} className={navClass}>{t(portal[1])}</NavLink>
            {!user && <NavLink to="/admin/login" className={navClass}>{t('Admin sign in')}</NavLink>}
          </nav>
        )}
      </header>
      {!SIGN_IN.includes(pathname) && <QueueStatusStrip />}
      <main {...(english ? { lang: 'en', dir: 'ltr' } : {})} className="gutter flex-1 pt-8 pb-14 lg:pt-12 flex flex-col [&>*]:w-full">{content}</main>
      <PublicFooter portal={portal} credits={pathname === '/credits'} docked={Boolean(docks)} t={t} />
      {docks && <div lang="en" dir="ltr">{docks}</div>}
    </div>
  );
}

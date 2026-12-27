import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import ur from '../i18n/ur.js';

const LanguageContext = createContext(null);
const KEY = 'queueless.language';
const TABLES = { ur };

/** Fills {name} placeholders. Unknown text stays in English, never blank. */
export function translate(lang, text, vars) {
  const found = TABLES[lang]?.[text] ?? text;
  return vars ? found.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '') : found;
}

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem(KEY) === 'ur' ? 'ur' : 'en'; } catch { return 'en'; }
  });
  useEffect(() => { try { localStorage.setItem(KEY, lang); } catch { /* storage blocked */ } }, [lang]);

  const t = useCallback((text, vars) => translate(lang, text, vars), [lang]);
  const value = useMemo(() => ({
    lang, t,
    dir: lang === 'ur' ? 'rtl' : 'ltr',
    // For dates and times. English follows the visitor's own device.
    locale: lang === 'ur' ? 'ur-PK' : undefined,
    toggle: () => setLang(l => (l === 'ur' ? 'en' : 'ur')),
  }), [lang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

const ENGLISH = { lang: 'en', dir: 'ltr', locale: undefined, t: (text, vars) => translate('en', text, vars), toggle: () => {} };

/** Staff and admin screens share parts with the customer pages but are not translated. */
export const EnglishOnly = ({ children }) => <LanguageContext.Provider value={ENGLISH}>{children}</LanguageContext.Provider>;

export const useLanguage = () => useContext(LanguageContext);

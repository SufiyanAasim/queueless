import { useLanguage } from '../context/LanguageContext.jsx';

/** Named in the language it switches to, so the person who needs it can read it. */
export default function LanguageButton({ className = 'btn-secondary' }) {
  const { lang, toggle } = useLanguage();
  const next = lang === 'ur' ? 'en' : 'ur';
  return <button type="button" onClick={toggle} lang={next} className={className}>{next === 'ur' ? 'اردو' : 'English'}</button>;
}

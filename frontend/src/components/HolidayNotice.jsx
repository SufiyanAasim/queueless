import { useLanguage } from '../context/LanguageContext.jsx';
import { useAppConfig } from '../hooks/useAppConfig.js';
import { holidayToday } from '../utils/availability.js';
import { Notice } from './ui.jsx';

/** Says why the counters are closed on a holiday. Nothing on any other day. */
export default function HolidayNotice({ className = 'mb-4' }) {
  const { t } = useLanguage();
  const holiday = holidayToday(useAppConfig());
  if (!holiday) return null;
  return <Notice className={className}>{holiday.name ? <>{t('Closed today')}: <bdi>{t(holiday.name)}</bdi></> : t('We are closed today.')}</Notice>;
}

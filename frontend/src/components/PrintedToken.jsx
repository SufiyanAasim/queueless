import { useLanguage } from '../context/LanguageContext.jsx';

/** Paper copy: black on white, with the full link so it can be typed or scanned. `width` is for receipt paper, in millimetres. */
export default function PrintedToken({ token, code, serviceLabel, cfg, qr, url, width }) {
  const { t, locale } = useLanguage();
  // A bold character is about 0.64 of its height wide, and a millimetre is 3.78 pixels.
  const fontSize = width && Math.min(60, Math.floor((width * 3.78) / (code.length * 0.64)));
  return (
    <div className={`hidden print:block text-black text-center mx-auto ${width ? 'py-2' : 'w-[300px] border border-black p-6'}`} style={width ? { width: `${width}mm` } : undefined}>
      <div className="text-lg font-bold">{cfg.orgName}</div>
      {cfg.location && <div className="text-sm">{cfg.location}</div>}
      <div className={`${width ? 'mt-2' : 'mt-5'} text-sm`}>{serviceLabel}{token.priority === 'priority' && `${t(', ')}${t('Priority')}`}</div>
      <div className={`${width ? '' : 'text-7xl'} font-bold leading-tight`} style={width ? { fontSize } : undefined}>{code}</div>
      <div className="text-xs">{t('Issued {time}', { time: new Date(token.issuedAt).toLocaleString(locale) })}</div>
      {qr && <img src={qr} alt="" className={`mx-auto w-36 h-36 ${width ? 'mt-2' : 'mt-5'}`} />}
      <div className="mt-2 text-xs">{t('Scan to follow your place, or open')}</div>
      <div className="text-[10px] break-all" dir="ltr">{url}</div>
    </div>
  );
}

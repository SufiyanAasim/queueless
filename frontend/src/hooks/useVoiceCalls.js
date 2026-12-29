import { useEffect, useRef, useState } from 'react';
import { translate } from '../context/LanguageContext.jsx';
import { announcedAt, deskName, tokenCode } from '../utils/tokens.js';
import { playChime } from '../utils/sound.js';

const KEY = 'queueless.voice';
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
export const VOICE_CHOICES = [['off', 'Voice off'], ['en', 'English'], ['ur', 'Urdu'], ['both', 'English and Urdu']];

const voiceFor = (lang) => synth?.getVoices().find(v => v.lang.toLowerCase().startsWith(lang)) || null;

/** "G-041" is read as "G, 41". */
function sentence(token, label, lang, industry) {
  const code = `${tokenCode(token, industry).split('-')[0]}, ${token.number}`;
  const t = (text, vars) => translate(lang, text, vars);
  const place = [t(label), token.desk && deskName(token.desk, t)].filter(Boolean).join(t(', '));
  return t('Token {code}. Please go to {service}.', { code, service: place });
}

function say(text, lang) {
  const line = new SpeechSynthesisUtterance(text);
  line.voice = voiceFor(lang);
  line.lang = line.voice?.lang || lang;
  line.rate = 0.9;
  synth.speak(line);
}

/**
 * Speaks each number as it is called, on whichever screen has it turned on.
 * Uses the voices installed on the device, so nothing is sent anywhere.
 */
export function useVoiceCalls({ called, labelOf, industry, ready }) {
  const [choice, setChoice] = useState(() => { try { return localStorage.getItem(KEY) || 'off'; } catch { return 'off'; } });
  const [, voicesChanged] = useState(0);
  // Browsers stay silent until someone has touched the page.
  const [touched, setTouched] = useState(() => navigator.userActivation?.hasBeenActive ?? false);
  const seen = useRef(null);

  useEffect(() => {
    const refresh = () => voicesChanged(n => n + 1);
    const touch = () => setTouched(true);
    synth?.addEventListener?.('voiceschanged', refresh);
    window.addEventListener('pointerdown', touch, { once: true });
    window.addEventListener('keydown', touch, { once: true });
    return () => {
      synth?.removeEventListener?.('voiceschanged', refresh);
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      synth?.cancel();
    };
  }, []);

  const keys = called.map(t => `${t.id}:${announcedAt(t)}`).sort().join('|');
  useEffect(() => {
    if (!ready) return;
    const before = seen.current;
    seen.current = new Set(keys ? keys.split('|') : []);
    // Numbers already up when the screen starts are not news.
    if (!before || choice === 'off' || !synth) return;
    const fresh = called.filter(t => !before.has(`${t.id}:${announcedAt(t)}`)).sort((a, b) => announcedAt(a) - announcedAt(b));
    if (!fresh.length) return;
    playChime();
    const langs = (choice === 'both' ? ['en', 'ur'] : [choice]).filter(voiceFor);
    fresh.forEach(t => langs.forEach(lang => say(sentence(t, labelOf(t.service), lang, industry), lang)));
  }, [keys, ready]);

  return {
    supported: Boolean(synth),
    choice,
    choose: (next) => {
      setChoice(next);
      try { localStorage.setItem(KEY, next); } catch { /* storage blocked */ }
      synth?.cancel();
      const lang = next === 'ur' ? 'ur' : 'en';
      if (next !== 'off' && voiceFor(lang)) say(translate(lang, 'Voice calls are on.'), lang);
    },
    needsTouch: choice !== 'off' && !touched,
    missingUrdu: (choice === 'ur' || choice === 'both') && !voiceFor('ur'),
  };
}

/**
 * Firebase client SDK, used only to listen for live queue changes.
 *
 * Browsers can read the queue state, the public board and the notice. They can
 * never write: see /firebase/database.rules.json. Google Analytics is left out
 * on purpose, because it reports full page addresses and a ticket's address is
 * what opens it.
 */
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, onValue } from 'firebase/database';

const app = initializeApp({
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  databaseURL:       import.meta.env.VITE_FIREBASE_DATABASE_URL,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
});
const db = getDatabase(app);

export { db, ref, onValue };

import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, GoogleAuthProvider, getAuth } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase } from 'firebase/database';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

// Configuration publique (la securite repose sur les regles Firestore/Storage).
const firebaseConfig = {
  apiKey: 'AIzaSyDL9RRpd6kiJTe8xoeHWt2HNcufUjUmrK4',
  authDomain: 'onlineboard-6991f.firebaseapp.com',
  projectId: 'onlineboard-6991f',
  storageBucket: 'onlineboard-6991f.firebasestorage.app',
  messagingSenderId: '726289861932',
  appId: '1:726289861932:web:d862362e0613367605b089',
  databaseURL: 'https://onlineboard-6991f-default-rtdb.europe-west1.firebasedatabase.app',
};

const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

export const app = initializeApp(firebaseConfig);

// App Check (reCAPTCHA Enterprise) : actif seulement si une clé de site est fournie au build.
// Chargé avant les autres services pour que leurs premières requêtes portent déjà le jeton.
const appCheckKey = import.meta.env.VITE_APPCHECK_SITE_KEY;
if (appCheckKey && !useEmulators) {
  const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check');
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(appCheckKey),
    isTokenAutoRefreshEnabled: true,
  });
}
export const auth = getAuth(app);
auth.languageCode = 'fr';

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const storage = getStorage(app);
export const rtdb = getDatabase(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
}

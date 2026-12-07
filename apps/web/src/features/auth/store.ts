import { LIMITS } from '@onlineboard/shared';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { create } from 'zustand';
import { auth, db, googleProvider } from '@/lib/firebase';

export interface SessionUser {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string | null;
}

interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: SessionUser | null;
}

export const useAuth = create<AuthState>(() => ({ status: 'loading', user: null }));

function toSessionUser(u: User): SessionUser {
  const name = (u.displayName || u.email?.split('@')[0] || 'Aventurier').slice(0, LIMITS.displayName);
  return { uid: u.uid, displayName: name, photoURL: u.photoURL, email: u.email };
}

/** Cree ou met a jour le profil users/{uid}. */
async function syncProfile(u: SessionUser): Promise<void> {
  const ref = doc(db, 'users', u.uid);
  const snap = await getDoc(ref).catch(() => null);
  if (snap?.exists()) {
    await updateDoc(ref, {
      displayName: u.displayName,
      photoURL: u.photoURL,
      lastLoginAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      displayName: u.displayName,
      photoURL: u.photoURL,
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });
  }
}

let started = false;
export function startAuthListener(): void {
  if (started) return;
  started = true;
  onAuthStateChanged(auth, (fbUser) => {
    if (!fbUser) {
      useAuth.setState({ status: 'signedOut', user: null });
      return;
    }
    const user = toSessionUser(fbUser);
    useAuth.setState({ status: 'signedIn', user });
    syncProfile(user).catch((e) => console.warn('[auth] profile sync failed', e));
  });
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithPopup(auth, googleProvider);
}

export async function logout(): Promise<void> {
  await signOut(auth);
}

/** Utilisateur courant (a utiliser dans les pages protegees). */
export function useCurrentUser(): SessionUser {
  const user = useAuth((s) => s.user);
  if (!user) throw new Error('useCurrentUser appele hors session');
  return user;
}

// Connexion de test, uniquement avec les emulateurs (supprime du build de production).
if (import.meta.env.VITE_USE_EMULATORS === 'true') {
  (window as unknown as Record<string, unknown>).__signInAs = (name: string, email: string) =>
    signInWithCredential(
      auth,
      GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name })),
    );
}

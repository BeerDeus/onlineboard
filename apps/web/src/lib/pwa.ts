import { create } from 'zustand';

/** Evenement non standard (Chromium) qui permet de proposer l'installation de l'appli. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  prompt: InstallPromptEvent | null;
  installed: boolean;
  install: () => Promise<boolean>;
}

export const usePwa = create<PwaState>((set, get) => ({
  prompt: null,
  installed:
    typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches ?? false),
  install: async () => {
    const p = get().prompt;
    if (!p) return false;
    await p.prompt();
    const { outcome } = await p.userChoice;
    set({ prompt: null, installed: outcome === 'accepted' });
    return outcome === 'accepted';
  },
}));

/** Service worker (production uniquement) + capture de l'invitation a installer. */
export function startPwa(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwa.setState({ prompt: e as InstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => usePwa.setState({ prompt: null, installed: true }));
  if (!import.meta.env.PROD || import.meta.env.VITE_USE_EMULATORS === 'true') return;
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .catch((e) => console.warn('[pwa] enregistrement impossible', e));
  });
}

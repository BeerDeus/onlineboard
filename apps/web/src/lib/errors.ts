const MESSAGES: Record<string, string> = {
  'permission-denied': 'Action non autorisée. Vérifie que tu as les droits nécessaires.',
  'not-found': 'Élément introuvable.',
  unavailable: 'Connexion au serveur impossible. Réessaie dans un instant.',
  'auth/popup-closed-by-user': 'Connexion annulée.',
  'auth/cancelled-popup-request': 'Connexion annulée.',
  'auth/popup-blocked': 'Le navigateur a bloqué la fenêtre de connexion. Autorise les pop-ups pour ce site.',
  'auth/unauthorized-domain': "Ce domaine n'est pas autorisé dans Firebase Authentication.",
  'auth/operation-not-allowed': "La connexion Google n'est pas activée sur le projet Firebase.",
  'auth/network-request-failed': 'Problème réseau. Vérifie ta connexion.',
};

export function errorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code: unknown }).code).replace(/^firestore\//, '');
    if (MESSAGES[code]) return MESSAGES[code];
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Une erreur inattendue est survenue.';
}

export function isCode(err: unknown, code: string): boolean {
  return !!err && typeof err === 'object' && 'code' in err && (err as { code: unknown }).code === code;
}

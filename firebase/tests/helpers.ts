import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { type Firestore, serverTimestamp } from 'firebase/firestore';

export const CID = 'camp1';
export const rules = (file: string) => readFileSync(resolve(import.meta.dirname, '..', file), 'utf8');

export async function makeEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: 'demo-onlineboard',
    firestore: { rules: rules('firestore.rules') },
    database: { rules: rules('database.rules.json') },
    storage: { rules: rules('storage.rules') },
  });
}

export const fs = (env: RulesTestEnvironment, uid: string | null) =>
  (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore() as unknown as Firestore;

export const member = (role: string) => ({
  role,
  displayName: role,
  photoURL: null,
  color: '#e9b949',
  inviteCode: null,
  joinedAt: serverTimestamp(),
});

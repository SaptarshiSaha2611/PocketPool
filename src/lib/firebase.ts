import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { AppFirestoreError, OperationType } from './errors';

export { AppFirestoreError, getUserErrorMessage, OperationType } from './errors';

function requireEnv(key: keyof ImportMetaEnv, value: string | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) {
    console.error(`Missing Firebase environment variable: ${String(key)}`);
  }
  return trimmed;
}

export const firebaseConfig = {
  apiKey: requireEnv('VITE_FIREBASE_API_KEY', import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: requireEnv('VITE_FIREBASE_AUTH_DOMAIN', import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: requireEnv('VITE_FIREBASE_PROJECT_ID', import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: requireEnv('VITE_FIREBASE_STORAGE_BUCKET', import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: requireEnv(
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
  ),
  appId: requireEnv('VITE_FIREBASE_APP_ID', import.meta.env.VITE_FIREBASE_APP_ID),
  firestoreDatabaseId: requireEnv(
    'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
    import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID
  ),
  measurementId: (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? '').trim(),
};

const app = initializeApp(firebaseConfig);
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? error.code
      : undefined;

  const context = {
    operationType,
    path,
    code,
    userId: auth.currentUser?.uid ?? null,
    email: auth.currentUser?.email ?? null,
    emailVerified: auth.currentUser?.emailVerified ?? null,
  };

  console.error('Firestore Error:', { ...context, rawMessage });

  if (error instanceof AppFirestoreError) {
    throw error;
  }

  const label = path ? `${operationType} on ${path}` : operationType;
  const readable =
    code === 'permission-denied'
      ? `Permission denied during ${label}.`
      : code === 'resource-exhausted' || rawMessage.toLowerCase().includes('quota exceeded')
        ? 'Daily database quota exceeded.'
        : rawMessage || `Database error during ${label}.`;

  throw new AppFirestoreError(readable, context, error);
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

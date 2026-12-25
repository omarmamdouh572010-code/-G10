/**
 * ============================================================================
 * Firebase Authentication & Cloud Firestore Initialization (Hardened)
 * ============================================================================
 * - Loads public Firebase web config from firebase-applet-config.json (never secrets)
 * - Uses explicit `firestoreDatabaseId` (required for Enterprise named database)
 * - Enables resilient offline multi-tab IndexedDB persistence cleanly
 * - Runs startup `testConnection()` check + exports structured `handleFirestoreError`
 */

import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentSingleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// 1. Singleton Firebase App Initialization
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// 2. Initialize Firestore with explicit named database ID + forced HTTPS long-polling
//    (eliminates WebChannel hangs/drops behind proxies, iframes, and restrictive ISPs)
//    + forced single-tab ownership (prevents IndexedDB lease deadlocks on preview reloads)
function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: true }),
        }),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    try {
      // Fallback when IndexedDB is restricted (e.g. strict iframe/private browsing mode)
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          localCache: memoryLocalCache(),
        },
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      // Already initialized (e.g. module re-evaluation) — retrieve named instance safely
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const db: Firestore = createFirestoreInstance();

// 3. Initialize Firebase Auth with reload-safe persistence
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.warn('Firebase Auth persistence fallback active:', error);
});

// 4. Configure Google Sign-In Provider
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_INFO = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
} as const;

function hasValidFirebaseConfig(): boolean {
  return Boolean(
    firebaseConfig.projectId &&
      firebaseConfig.projectId !== 'remixed-project-id' &&
      firebaseConfig.apiKey &&
      firebaseConfig.firestoreDatabaseId,
  );
}

/**
 * Startup connectivity validation against Firestore server.
 * Distinguishes real config problems from transient client network/proxy drops.
 */
async function testConnection(): Promise<void> {
  if (!hasValidFirebaseConfig()) {
    console.error('Please check your Firebase configuration.');
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      // Transient client network/firewall delay: retry once quietly, then continue offline-first
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          console.warn(
            'Firestore server temporarily unreachable from this network; running with local cache until connection resumes.',
          );
        }
      }
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Detect transient offline or network drop errors so callers can fall back gracefully.
 */
export function isTransientFirestoreError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: string }).code ?? '';
  const msg = error.message.toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('network')
  );
}

/**
 * Structured Firestore error handler capturing auth context & operation metadata.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * ============================================================================
 * تهيئة Firebase Authentication و Cloud Firestore
 * Firebase Authentication & Cloud Firestore Initialization
 * ============================================================================
 *
 * ملاحظات أمنية ومعمارية / Security & Architecture Notes:
 * 1. مفاتيح firebaseConfig هي مُعرِّفات عامة للواجهة الأمامية (Public Client Identifiers)
 *    وليس فيها أي كلمات مرور أو أسرار خادم. الحماية الفعلية تتم عبر Firebase Auth Tokens
 *    وقواعد الأمان (Firestore Security Rules).
 * 2. يتم حفظ جلسة المستخدم تلقائياً وبشكل آمن عبر browserLocalPersistence (IndexedDB)
 *    بواسطة Firebase SDK باستخدام رموز JWT موقّعة، دون تخزين كلمة المرور إطلاقاً.
 */

import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// 1. Initialize Firebase App / تهيئة تطبيق Firebase
const app = initializeApp(firebaseConfig);

// 2. Initialize Firestore with explicit named database ID (CRITICAL)
// تهيئة قاعدة بيانات Firestore باستخدام المعرّف المخصص للمشروع
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// 3. Initialize Firebase Auth & enable reload-safe session persistence
// تهيئة خدمة المصادقة وتفعيل حفظ الجلسة بأمان بعد إعادة تحميل الصفحة (Reload)
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.error('Failed to configure Firebase Auth persistence:', error);
});

// 4. Configure Google Sign-In Provider / إعداد مزوّد تسجيل الدخول بجوجل
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Export public project metadata for Setup Guide display (no secrets)
export const FIREBASE_PROJECT_INFO = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
} as const;

/**
 * فحص الاتصال الأولي بقاعدة بيانات Firestore عند بدء التطبيق
 * Startup connectivity check against Firestore server
 */
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

/**
 * أنواع عمليات Firestore لأغراض التتبع ومعالجة أخطاء الصلاحيات
 * Firestore operation types for structured error diagnostics
 */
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
 * معالج أخطاء Firestore المنظّم (يلتقط أخطاء الصلاحيات ويُرفق سياق المصادقة)
 * Structured Firestore error handler capturing auth context & operation metadata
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

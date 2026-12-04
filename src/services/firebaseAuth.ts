import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  GoogleAuthProvider,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';

/** Public Firebase Web app configuration; never put service-account keys here. */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export function validateFirebaseConfig(config: FirebaseWebConfig): FirebaseOptions {
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error('Firebase Web app settings are missing.');
  }
  return config;
}

let firebaseAuth: Auth | undefined;

export function getFirebaseAuth(): Auth {
  if (firebaseAuth) return firebaseAuth;
  const config = validateFirebaseConfig({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
  });
  const name = 'mealshare';
  const app: FirebaseApp = getApps().find(existing => existing.name === name) ?? initializeApp(config, name);
  firebaseAuth = initializeAuth(app, {
    persistence: browserSessionPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  return firebaseAuth;
}

export async function signInWithFirebaseGoogle(auth: Auth = getFirebaseAuth()): Promise<User> {
  const result = await signInWithPopup(auth, new GoogleAuthProvider());
  return result.user;
}

export async function getFirebaseIdToken(auth: Auth = getFirebaseAuth()): Promise<string | null> {
  await auth.authStateReady();
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}

export async function signOutFirebase(auth: Auth = getFirebaseAuth()): Promise<void> {
  await signOut(auth);
}

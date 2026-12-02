import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth/web-extension';
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { DEFAULT_GEMINI_MODEL } from './constants';
import { getFirebaseServices, isFirebaseConfigured } from './firebase';
import { getLocalUserId } from './storage-cache';
import type { UserProfile } from '../types/models';

function getIdentityApi(): typeof chrome.identity | undefined {
  const g = globalThis as { browser?: { identity?: typeof chrome.identity } };
  return g.browser?.identity || globalThis.chrome?.identity;
}

export function isWebAuthFlowSupported(): boolean {
  const idApi = getIdentityApi();
  return Boolean(idApi && typeof idApi.launchWebAuthFlow === 'function' && typeof idApi.getRedirectURL === 'function');
}

export async function getCurrentUid(): Promise<string> {
  const fb = getFirebaseServices();
  if (fb) {
    await fb.auth.authStateReady();
    if (fb.auth.currentUser) {
      return fb.auth.currentUser.uid;
    }
  }
  return getLocalUserId();
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  const fb = getFirebaseServices();
  if (!fb) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(fb.auth, callback);
}

async function upsertUserRecord(db: Firestore, user: User): Promise<UserProfile> {
  const now = Date.now();
  const userRef = doc(db, 'users', user.uid);
  const existingSnap = await getDoc(userRef);

  const profile: UserProfile = existingSnap.exists()
    ? {
        ...(existingSnap.data() as UserProfile),
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'ApplyPilot User',
        photoURL: user.photoURL || undefined,
        updatedAt: now,
      }
    : {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'ApplyPilot User',
        photoURL: user.photoURL || undefined,
        preferredModel: DEFAULT_GEMINI_MODEL,
        createdAt: now,
        updatedAt: now,
      };

  await setDoc(userRef, profile, { merge: true });

  if (user.email) {
    const emailLower = user.email.trim().toLowerCase();
    await setDoc(
      doc(db, 'userDirectory', emailLower),
      {
        uid: user.uid,
        email: emailLower,
        displayName: profile.displayName,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  return profile;
}

export async function signInWithGoogle(): Promise<UserProfile> {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase is not configured yet. Add your Firebase keys to .env to enable Cloud Sync.');
  }

  const identityApi = getIdentityApi();
  if (!identityApi || typeof identityApi.launchWebAuthFlow !== 'function' || typeof identityApi.getRedirectURL !== 'function') {
    throw new Error('Google browser OAuth is not supported on this mobile browser. Please sign in with Email & Password.');
  }

  const clientId = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID;
  if (!clientId || String(clientId).startsWith('your_')) {
    throw new Error('Google OAuth Client ID is missing in .env (VITE_GOOGLE_OAUTH_CLIENT_ID).');
  }

  const fb = getFirebaseServices();
  if (!fb) throw new Error('Firebase failed to initialize.');

  const redirectUri = identityApi.getRedirectURL();
  const nonce = crypto.randomUUID();
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'id_token');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('nonce', nonce);
  authUrl.searchParams.set('prompt', 'select_account');

  const responseUrl = await identityApi.launchWebAuthFlow({
    url: authUrl.toString(),
    interactive: true,
  });

  if (!responseUrl) {
    throw new Error('Google sign-in was cancelled.');
  }

  const hashFragment = new URL(responseUrl).hash.substring(1);
  const params = new URLSearchParams(hashFragment);
  const idToken = params.get('id_token');

  if (!idToken) {
    throw new Error('Failed to obtain Google ID token from OAuth redirect.');
  }

  const credential = GoogleAuthProvider.credential(idToken);
  const userCred = await signInWithCredential(fb.auth, credential);
  return upsertUserRecord(fb.db, userCred.user);
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile> {
  const fb = getFirebaseServices();
  if (!fb) throw new Error('Firebase is not configured.');
  const userCred = await signInWithEmailAndPassword(fb.auth, email.trim(), password);
  return upsertUserRecord(fb.db, userCred.user);
}

export async function signUpWithEmail(email: string, password: string): Promise<UserProfile> {
  const fb = getFirebaseServices();
  if (!fb) throw new Error('Firebase is not configured.');
  const userCred = await createUserWithEmailAndPassword(fb.auth, email.trim(), password);
  return upsertUserRecord(fb.db, userCred.user);
}

export async function signOutUser(): Promise<void> {
  const fb = getFirebaseServices();
  if (fb) {
    await signOut(fb.auth);
  }
}

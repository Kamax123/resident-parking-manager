/**
 * Optional manual Firebase Web App config fallback.
 *
 * When deployed to Firebase Hosting, the app automatically loads your project config
 * from Firebase Hosting's built-in same-origin `/__/firebase/init.json` — so you do NOT
 * need to edit this file for standard `firebase deploy`.
 *
 * IMPORTANT:
 * - Never put the community password in this file or anywhere in Git.
 * - Do NOT add a `measurementId` (Google Analytics is intentionally disabled).
 */
export const FIREBASE_CONFIG = {
  // Optional: fill in only if hosting outside Firebase Hosting without /__/firebase/init.json
  // apiKey: '',
  // authDomain: '',
  // projectId: '',
  // appId: '',
};

/**
 * Shared Firebase Authentication email used behind the single-field community password gate.
 * Residents never see or type this address; they only enter the 16+ character community password
 * that you create later in Firebase Console -> Authentication -> Users.
 */
export const COMMUNITY_AUTH_EMAIL = 'residents@parking.local';

/**
 * Optional public base URL for WhatsApp share links (e.g. 'https://your-site.web.app').
 * Leave empty to automatically use window.location.origin.
 */
export const PUBLIC_URL = '';

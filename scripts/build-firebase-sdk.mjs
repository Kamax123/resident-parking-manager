import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

/**
 * Builds a minimal, self-hosted ESM bundle containing ONLY Firebase App, Auth, and Firestore
 * (strictly ZERO Analytics, Performance, Messaging, or third-party CDN scripts).
 */
const entrySource = `
export { initializeApp } from 'firebase/app';
export {
  getAuth,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
export {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  onSnapshot,
  runTransaction,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
`;

await esbuild.build({
  stdin: {
    contents: entrySource,
    resolveDir: rootDir,
    sourcefile: 'firebase-sdk-entry.js',
  },
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2022'],
  outfile: path.join(rootDir, 'public/vendor/firebase-sdk.js'),
  legalComments: 'none',
});

console.log('[build:sdk] Bundled public/vendor/firebase-sdk.js (App + Auth + Firestore only, zero Analytics)');

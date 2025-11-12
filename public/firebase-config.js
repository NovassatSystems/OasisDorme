import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import {
  getFirestore,
  doc,
  setDoc,
  updateDoc,
  runTransaction,
  onSnapshot,
  getDoc,
  arrayUnion,
  serverTimestamp,
  increment
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

const firebaseConfig = {
  apiKey: "AIzaSyDvyl2x3XBbNPjsxLSKpJnVgFV5qlLo5lc",
  authDomain: "oasisdorme.firebaseapp.com",
  projectId: "oasisdorme",
  storageBucket: "oasisdorme.firebasestorage.app",
  messagingSenderId: "977227074360",
  appId: "1:977227074360:web:f1bc11e626307af6b14fcd"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export async function initAuth() {
  try {
    await signInAnonymously(auth);
    return auth.currentUser?.uid ?? null;
  } catch (error) {
    console.error('Erro no login:', error);
    throw error;
  }
}

export {
  doc,
  setDoc,
  updateDoc,
  runTransaction,
  onSnapshot,
  getDoc,
  arrayUnion,
  serverTimestamp,
  increment
};

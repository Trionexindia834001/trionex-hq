import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyAXZU7NuK3Wnd3zBHmUJUt3NLDq74-mi8o',
  authDomain: 'trionex-control.firebaseapp.com',
  projectId: 'trionex-control',
  storageBucket: 'trionex-control.firebasestorage.app',
  messagingSenderId: '806471649180',
  appId: '1:806471649180:web:ce9d530afc6e2fa03b2a59',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

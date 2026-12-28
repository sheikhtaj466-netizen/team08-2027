import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

// Paste your exact firebaseConfig values from Firebase Project Settings here
const firebaseConfig = {
  apiKey: "AIzaSyCbTq4paB8iXBzcgzHOJG6hZyJ1jq3PQVs",
  authDomain: "team08-2027.firebaseapp.com",
  projectId: "team08-2027",
  storageBucket: "team08-2027.firebasestorage.app",
  messagingSenderId: "56406344612",
  appId: "1:56406344612:web:757a83a4beecabe79d3731"
};

export const PARTY_CONFIG = {
  gangName: "Team_08",
  eventTitle: "Happy New Year 2027",
  upiId: "7660989466-ub05-3@ybl",
  payeeName: "Team_08 NYE 2027",
  minAmount: 320,
  countdownISO: "2027-01-01T00:00:00+05:30",
  dateLabel: "31 Dec 2026 • 8:00 PM Onwards",
  venueLabel: "Shared in Team_08 Group"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export {
  collection,
  addDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
};

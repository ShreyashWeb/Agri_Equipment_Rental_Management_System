"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { api, configureApiAuth, setMockRole, USE_MOCK } from "./api";
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from "./firebase";
import type { MeResponse, UserRole } from "./types";

interface AuthContextValue {
  user: MeResponse | null;
  loading: boolean;
  isDemoMode: boolean;
  error: string | null;
  loginWithRoleDemo: (role: UserRole) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const DEMO_STORAGE_KEY = "dharti_demo_role";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);

  useEffect(() => {
    configureApiAuth(async () => {
      if (fbUser) {
        return fbUser.getIdToken();
      }
      return null;
    });
  }, [fbUser]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!USE_MOCK && auth) {
      const unsub = onAuthStateChanged(auth, async (nextUser) => {
        setFbUser(nextUser);
        if (nextUser) {
          try {
            const me = await api.getMe();
            setUser(me);
            setError(null);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to load profile");
            setUser(null);
          }
        } else {
          setUser(null);
        }
        setLoading(false);
      });
      return () => unsub();
    }

    // Mock / Demo mode restores last selected role automatically
    const saved =
      typeof window !== "undefined"
        ? (window.localStorage.getItem(DEMO_STORAGE_KEY) as UserRole | null)
        : null;
    if (saved) {
      setMockRole(saved);
      api
        .getMe()
        .then((me) => setUser(me))
        .catch(() => setUser(null))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const loginWithRoleDemo = useCallback(async (role: UserRole) => {
    setError(null);
    setLoading(true);
    try {
      setMockRole(role);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(DEMO_STORAGE_KEY, role);
      }
      const me = await api.getMe();
      setUser(me);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in");
    } finally {
      setLoading(false);
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setError(null);
    const auth = getFirebaseAuth();
    if (USE_MOCK || !isFirebaseConfigured || !auth) {
      const lower = email.trim().toLowerCase();
      const demoAccounts: Record<string, { role: UserRole; pass: string }> = {
        "owner@dhartirentals.in": { role: "owner", pass: "owner123" },
        "asha@dhartirentals.in": { role: "manager", pass: "manager123" },
        "manager@dhartirentals.in": { role: "manager", pass: "manager123" },
        "office@dhartirentals.in": { role: "staff", pass: "staff123" },
        "staff@dhartirentals.in": { role: "staff", pass: "staff123" },
        "ramesh@dhartirentals.in": { role: "operator", pass: "operator123" },
        "operator@dhartirentals.in": { role: "operator", pass: "operator123" },
      };
      const match = demoAccounts[lower];
      if (!match || password !== match.pass) {
        const msg = "Invalid email or password. Use one of the 4 role accounts shown on the login screen.";
        setError(msg);
        throw new Error(msg);
      }
      await loginWithRoleDemo(match.role);
      return;
    }
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Email login failed");
      setLoading(false);
      throw e;
    }
  }, [loginWithRoleDemo]);

  const loginWithGoogle = useCallback(async () => {
    setError(null);
    const auth = getFirebaseAuth();
    if (USE_MOCK || !isFirebaseConfigured || !auth) {
      await loginWithRoleDemo("manager");
      return;
    }
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google sign-in failed");
      setLoading(false);
      throw e;
    }
  }, [loginWithRoleDemo]);

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth && fbUser) {
      await firebaseSignOut(auth);
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
    }
    setUser(null);
    setFbUser(null);
  }, [fbUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode: USE_MOCK || !isFirebaseConfigured,
        error,
        loginWithRoleDemo,
        loginWithEmail,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

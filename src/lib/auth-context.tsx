"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { ApiError, api, apiFetch, configureApiAuth, setMockRole, USE_MOCK } from "./api";
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from "./firebase";
import { ROLE_PERMISSIONS, ROLE_SCOPE_LABEL } from "./permissions";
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

function normalizeMeResponse(raw: Partial<MeResponse>): MeResponse {
  const role: UserRole = raw.role ?? "staff";
  return {
    id: raw.id ?? 0,
    name: raw.name ?? raw.email ?? "Dharti User",
    role,
    email: raw.email,
    phone: raw.phone,
    permissions: raw.permissions?.length ? raw.permissions : ROLE_PERMISSIONS[role],
    scope: raw.scope ?? ROLE_SCOPE_LABEL[role],
  };
}

function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes("auth/popup-closed-by-user") || raw.includes("auth/cancelled-popup-request")) {
    return "Google sign-in was cancelled. Try again or click a Role card above.";
  }
  if (raw.includes("auth/popup-blocked")) {
    return "Popup blocked by browser. Allow popups or use Email & Password / Role Login.";
  }
  if (
    raw.includes("auth/invalid-credential") ||
    raw.includes("auth/wrong-password") ||
    raw.includes("auth/user-not-found")
  ) {
    return "Incorrect email or password.";
  }
  return raw;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);

  useEffect(() => {
    configureApiAuth(async () => {
      const auth = getFirebaseAuth();
      if (auth?.currentUser) {
        return auth.currentUser.getIdToken();
      }
      if (fbUser) {
        return fbUser.getIdToken();
      }
      return null;
    });
  }, [fbUser]);

  const loadBackendProfile = useCallback(async (firebaseUser: FirebaseUser) => {
    const auth = getFirebaseAuth();
    // Ensure fresh ID token from auth.currentUser before calling GET /me
    if (auth?.currentUser) {
      await auth.currentUser.getIdToken();
    } else {
      await firebaseUser.getIdToken();
    }
    try {
      const raw = await apiFetch<MeResponse>("/me");
      setUser(normalizeMeResponse(raw));
      setError(null);
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 401 || e.code === "invalid_token") {
          setError("Session expired or invalid token. Please sign in again.");
          if (auth) await firebaseSignOut(auth);
          setUser(null);
          if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
            window.location.replace("/login");
          }
          return;
        }
        if (e.status === 403 && e.code === "not_registered") {
          setError("Account not registered — contact office");
          if (auth) await firebaseSignOut(auth);
          setUser(null);
          return;
        }
        if (e.status === 403) {
          setError(e.message || "Access forbidden — contact office");
          setUser(null);
          return;
        }
      }
      setError(e instanceof Error ? e.message : "Failed to verify account with backend");
      setUser(null);
    }
  }, []);

  useEffect(() => {
    // Restore demo role session if user signed in via 1-click role card
    const saved =
      typeof window !== "undefined"
        ? (window.localStorage.getItem(DEMO_STORAGE_KEY) as UserRole | null)
        : null;
    if (saved) {
      setMockRole(saved, true);
      api
        .getMe()
        .then((me) => setUser(normalizeMeResponse(me)))
        .catch(() => setUser(null))
        .finally(() => setLoading(false));
      return;
    }

    const auth = getFirebaseAuth();
    if (!USE_MOCK && auth) {
      const unsub = onAuthStateChanged(auth, async (nextUser) => {
        setFbUser(nextUser);
        if (nextUser) {
          setMockRole("manager", false);
          await loadBackendProfile(nextUser);
        } else {
          setUser(null);
        }
        setLoading(false);
      });
      return () => unsub();
    }

    setLoading(false);
  }, [loadBackendProfile]);

  const loginWithRoleDemo = useCallback(async (role: UserRole) => {
    setError(null);
    setLoading(true);
    try {
      setMockRole(role, true);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(DEMO_STORAGE_KEY, role);
      }
      const me = await api.getMe();
      setUser(normalizeMeResponse(me));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in");
    } finally {
      setLoading(false);
    }
  }, []);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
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
          const msg =
            "Invalid email or password. Use one of the 4 role accounts shown on the login screen.";
          setError(msg);
          throw new Error(msg);
        }
        await loginWithRoleDemo(match.role);
        return;
      }

      setLoading(true);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await loadBackendProfile(cred.user);
      } catch (e) {
        const msg = formatFirebaseAuthError(e, "Email login failed");
        setError(msg);
        throw e;
      } finally {
        setLoading(false);
      }
    },
    [loginWithRoleDemo, loadBackendProfile]
  );

  const loginWithGoogle = useCallback(async () => {
    setError(null);
    const auth = getFirebaseAuth();
    if (USE_MOCK || !isFirebaseConfigured || !auth) {
      await loginWithRoleDemo("manager");
      return;
    }
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await loadBackendProfile(cred.user);
    } catch (e) {
      const msg = formatFirebaseAuthError(e, "Google sign-in failed");
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [loginWithRoleDemo, loadBackendProfile]);

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth && (fbUser || auth.currentUser)) {
      await firebaseSignOut(auth);
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
    }
    setMockRole("manager", false);
    setUser(null);
    setFbUser(null);
    setError(null);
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

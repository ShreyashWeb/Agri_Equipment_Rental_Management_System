"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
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
  clearError: () => void;
  loginWithRoleDemo: (role: UserRole) => Promise<void>;
  loginWithEmail: (email: string, password: string, expectedRole?: UserRole) => Promise<void>;
  loginWithGoogle: (expectedRole?: UserRole) => Promise<void>;
  signupWithEmail: (payload: {
    name: string;
    phone: string;
    email: string;
    password: string;
    requestedRole: Exclude<UserRole, "owner">;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const DEMO_STORAGE_KEY = "dharti_demo_role";
const PENDING_STORAGE_KEY = "dharti_pending_user";

export const DEMO_ACCOUNTS: Record<string, { role: UserRole; pass: string }> = {
  "owner@dhartirentals.in": { role: "owner", pass: "owner123" },
  "asha@dhartirentals.in": { role: "manager", pass: "manager123" },
  "manager@dhartirentals.in": { role: "manager", pass: "manager123" },
  "office@dhartirentals.in": { role: "staff", pass: "staff123" },
  "staff@dhartirentals.in": { role: "staff", pass: "staff123" },
  "ramesh@dhartirentals.in": { role: "operator", pass: "operator123" },
  "operator@dhartirentals.in": { role: "operator", pass: "operator123" },
};

const ROLE_DISPLAY: Record<UserRole, string> = {
  owner: "Owner",
  manager: "Manager",
  staff: "Office staff",
  operator: "Operator",
};

function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes("auth/popup-closed-by-user") || raw.includes("auth/cancelled-popup-request")) {
    return "Google sign-in was cancelled. Please try again.";
  }
  if (raw.includes("auth/popup-blocked")) {
    return "Popup blocked by browser. Please allow popups and try again.";
  }
  if (
    raw.includes("auth/invalid-credential") ||
    raw.includes("auth/wrong-password") ||
    raw.includes("auth/user-not-found")
  ) {
    return "Incorrect email or password.";
  }
  if (raw.includes("auth/email-already-in-use")) {
    return "An account with this email already exists.";
  }
  return raw;
}

function normalizeMeResponse(raw: Partial<MeResponse>): MeResponse {
  const role: UserRole = raw.role ?? "staff";
  const isPending = raw.status === "pending";
  return {
    id: raw.id ?? 0,
    name: raw.name ?? raw.email ?? "Dharti User",
    role,
    status: raw.status ?? "active",
    email: raw.email,
    phone: raw.phone,
    permissions: isPending
      ? []
      : raw.permissions?.length
      ? raw.permissions
      : ROLE_PERMISSIONS[role],
    scope: isPending ? "Pending approval" : raw.scope ?? ROLE_SCOPE_LABEL[role],
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const loginInFlightRef = useRef(false);

  const clearError = useCallback(() => setError(null), []);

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

  const loadBackendProfile = useCallback(
    async (
      firebaseUser: FirebaseUser,
      expectedRole?: UserRole,
      isGoogleFlow = false
    ): Promise<void> => {
      const auth = getFirebaseAuth();
      if (auth?.currentUser) {
        await auth.currentUser.getIdToken();
      } else {
        await firebaseUser.getIdToken();
      }

      try {
        const raw = await apiFetch<MeResponse>("/me");
        const normalized = normalizeMeResponse(raw);

        if (normalized.status === "pending") {
          setUser(normalized);
          setError(null);
          return;
        }

        if (expectedRole && normalized.role !== expectedRole) {
          if (auth) await firebaseSignOut(auth);
          setUser(null);
          const msg = `This account is not registered as ${ROLE_DISPLAY[expectedRole]}.`;
          setError(msg);
          throw new Error(msg);
        }

        setUser(normalized);
        setError(null);
      } catch (e) {
        if (e instanceof ApiError) {
          if (e.status === 401 || e.code === "invalid_token") {
            if (auth) await firebaseSignOut(auth);
            setUser(null);
            const msg = "Session expired or invalid token. Please sign in again.";
            setError(msg);
            if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
              window.location.replace("/login");
            }
            return;
          }
          if (e.status === 403 && e.code === "not_registered" && isGoogleFlow) {
            // New Google user is saved as pending with no permissions
            const pendingRole: Exclude<UserRole, "owner"> =
              expectedRole && expectedRole !== "owner" ? expectedRole : "operator";
            await api
              .registerPendingUser({
                name: firebaseUser.displayName || firebaseUser.email || "New User",
                phone: firebaseUser.phoneNumber || "",
                email: firebaseUser.email || "",
                requested_role: pendingRole,
                provider: "google",
              })
              .catch(() => null);
            const pendingMe = normalizeMeResponse({
              id: firebaseUser.uid,
              name: firebaseUser.displayName || firebaseUser.email || "New User",
              email: firebaseUser.email || undefined,
              role: pendingRole,
              status: "pending",
              permissions: [],
            });
            if (typeof window !== "undefined") {
              window.localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(pendingMe));
            }
            setUser(pendingMe);
            setError(null);
            return;
          }
          if (e.status === 403 && e.code === "not_registered") {
            if (auth) await firebaseSignOut(auth);
            setUser(null);
            setError("Account not registered — contact office");
            return;
          }
          if (e.status === 403) {
            setUser(null);
            setError(e.message || "Access forbidden — contact office");
            return;
          }
        }
        throw e;
      }
    },
    []
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      const pendingRaw = window.localStorage.getItem(PENDING_STORAGE_KEY);
      if (pendingRaw) {
        try {
          const parsed = JSON.parse(pendingRaw) as MeResponse;
          setUser(normalizeMeResponse({ ...parsed, status: "pending", permissions: [] }));
          setLoading(false);
          return;
        } catch {
          window.localStorage.removeItem(PENDING_STORAGE_KEY);
        }
      }

      const saved = window.localStorage.getItem(DEMO_STORAGE_KEY) as UserRole | null;
      if (saved) {
        setMockRole(saved, true);
        api
          .getMe()
          .then((me) => setUser(normalizeMeResponse(me)))
          .catch(() => setUser(null))
          .finally(() => setLoading(false));
        return;
      }
    }

    const auth = getFirebaseAuth();
    if (!USE_MOCK && auth) {
      const unsub = onAuthStateChanged(auth, async (nextUser) => {
        setFbUser(nextUser);
        if (loginInFlightRef.current) {
          // loginWithEmail / loginWithGoogle is already loading the backend profile
          return;
        }
        if (nextUser) {
          setMockRole("manager", false);
          try {
            await loadBackendProfile(nextUser);
          } catch {
            // handled in loadBackendProfile
          }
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
        window.localStorage.removeItem(PENDING_STORAGE_KEY);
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
    async (email: string, password: string, expectedRole?: UserRole) => {
      setError(null);
      const auth = getFirebaseAuth();
      const lower = email.trim().toLowerCase();
      const demoMatch = DEMO_ACCOUNTS[lower];

      if (USE_MOCK && demoMatch && password === demoMatch.pass) {
        if (expectedRole && demoMatch.role !== expectedRole) {
          const msg = `This account is not registered as ${ROLE_DISPLAY[expectedRole]}.`;
          setError(msg);
          throw new Error(msg);
        }
        await loginWithRoleDemo(demoMatch.role);
        return;
      }

      if (USE_MOCK || !isFirebaseConfigured || !auth) {
        const msg = "Incorrect email or password.";
        setError(msg);
        throw new Error(msg);
      }

      loginInFlightRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        setFbUser(cred.user);
        setMockRole("manager", false);
        await loadBackendProfile(cred.user, expectedRole, false);
      } catch (e) {
        const msg = formatFirebaseAuthError(e, "Email login failed");
        setError(msg);
        throw e;
      } finally {
        loginInFlightRef.current = false;
        setLoading(false);
      }
    },
    [loginWithRoleDemo, loadBackendProfile]
  );

  const loginWithGoogle = useCallback(
    async (expectedRole?: UserRole) => {
      setError(null);
      const auth = getFirebaseAuth();
      if (USE_MOCK || !isFirebaseConfigured || !auth) {
        const target = expectedRole ?? "manager";
        await loginWithRoleDemo(target);
        return;
      }
      loginInFlightRef.current = true;
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        setFbUser(cred.user);
        setMockRole("manager", false);
        await loadBackendProfile(cred.user, expectedRole, true);
      } catch (e) {
        const msg = formatFirebaseAuthError(e, "Google sign-in failed");
        setError(msg);
        throw new Error(msg);
      } finally {
        loginInFlightRef.current = false;
        setLoading(false);
      }
    },
    [loginWithRoleDemo, loadBackendProfile]
  );

  const signupWithEmail = useCallback(
    async (payload: {
      name: string;
      phone: string;
      email: string;
      password: string;
      requestedRole: Exclude<UserRole, "owner">;
    }) => {
      setError(null);
      const auth = getFirebaseAuth();
      setLoading(true);
      try {
        if (!USE_MOCK && isFirebaseConfigured && auth) {
          const cred = await createUserWithEmailAndPassword(
            auth,
            payload.email.trim(),
            payload.password
          );
          await updateProfile(cred.user, { displayName: payload.name.trim() });
        }

        await api
          .registerPendingUser({
            name: payload.name.trim(),
            phone: payload.phone.trim(),
            email: payload.email.trim(),
            requested_role: payload.requestedRole,
            provider: "email",
          })
          .catch(() => null);

        const pendingMe = normalizeMeResponse({
          id: `pending-${Date.now()}`,
          name: payload.name.trim(),
          email: payload.email.trim(),
          phone: payload.phone.trim(),
          role: payload.requestedRole,
          status: "pending",
          permissions: [],
        });

        if (typeof window !== "undefined") {
          window.localStorage.removeItem(DEMO_STORAGE_KEY);
          window.localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(pendingMe));
        }
        setUser(pendingMe);
      } catch (e) {
        const msg = formatFirebaseAuthError(e, "Sign up failed");
        setError(msg);
        throw new Error(msg);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth && (fbUser || auth.currentUser)) {
      await firebaseSignOut(auth);
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(DEMO_STORAGE_KEY);
      window.localStorage.removeItem(PENDING_STORAGE_KEY);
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
        clearError,
        loginWithRoleDemo,
        loginWithEmail,
        loginWithGoogle,
        signupWithEmail,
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

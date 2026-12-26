"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Languages,
  Loader2,
  Sprout,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import { ROLE_META } from "@/lib/format";
import type { UserRole } from "@/lib/types";

const SHOW_DEMO_ACCOUNTS = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

const DEMO_ROLES: { role: UserRole; en: string; hi: string }[] = [
  { role: "owner", en: "Owner", hi: "मालिक" },
  { role: "manager", en: "Manager", hi: "मैनेजर" },
  { role: "staff", en: "Office staff", hi: "ऑफिस स्टाफ" },
  { role: "operator", en: "Operator", hi: "ऑपरेटर" },
];

function translateAuthError(raw: string | null, lang: "en" | "hi"): string | null {
  if (!raw) return null;
  if (lang === "en") return raw;

  const lower = raw.toLowerCase();
  if (lower.includes("cancel") || lower.includes("popup")) {
    return "Google साइन-इन रद्द हो गया। कृपया फिर से प्रयास करें।";
  }
  if (lower.includes("not registered")) {
    return "खाता पंजीकृत नहीं है — कृपया ऑफिस से संपर्क करें।";
  }
  if (lower.includes("invalid") || lower.includes("incorrect") || lower.includes("password")) {
    return "गलत ईमेल या पासवर्ड। कृपया फिर से जांचें।";
  }
  if (lower.includes("expired") || lower.includes("token")) {
    return "सत्र समाप्त हो गया है। कृपया फिर से साइन इन करें।";
  }
  return "साइन इन करने में समस्या आई। कृपया फिर से प्रयास करें।";
}

export default function LoginPage() {
  const { user, loginWithEmail, loginWithGoogle, loginWithRoleDemo, error } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      router.replace(ROLE_META[user.role].homePath);
    }
  }, [user, router]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Incorrect email or password."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setLocalError(null);
    setGoogleSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const displayError = translateAuthError(localError || error, lang);

  return (
    <div className="flex min-h-screen flex-col bg-soil-50 lg:grid lg:grid-cols-10">
      {/* Mobile Header (360px): compact logo + name only */}
      <header className="flex items-center justify-between bg-dharti-900 px-4 py-3.5 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-harvest-500 text-dharti-900">
            <Sprout className="h-5 w-5 stroke-[2.2]" />
          </div>
          <span className="text-base font-bold tracking-tight">
            {t("Dharti Agri Rentals", "धरती एग्री रेंटल्स")}
          </span>
        </div>
      </header>

      {/* Desktop Brand Panel (~40% width) */}
      <aside className="relative hidden overflow-hidden bg-dharti-900 p-10 text-white lg:col-span-4 lg:flex lg:flex-col lg:justify-between">
        {/* Subtle field furrow lines SVG background */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
          viewBox="0 0 400 768"
          preserveAspectRatio="none"
          aria-hidden
        >
          <g fill="none" stroke="#86efac" strokeWidth="1.5">
            <path d="M-40 90 C 90 130, 260 60, 440 120" />
            <path d="M-40 145 C 90 185, 260 115, 440 175" />
            <path d="M-40 200 C 90 240, 260 170, 440 230" />
            <path d="M-40 255 C 90 295, 260 225, 440 285" />
            <path d="M-40 310 C 90 350, 260 280, 440 340" />
            <path d="M-40 365 C 90 405, 260 335, 440 395" />
            <path d="M-40 420 C 90 460, 260 390, 440 450" />
            <path d="M-40 475 C 90 515, 260 445, 440 505" />
            <path d="M-40 530 C 90 570, 260 500, 440 560" />
            <path d="M-40 585 C 90 625, 260 555, 440 615" />
            <path d="M-40 640 C 90 680, 260 610, 440 670" />
            <path d="M-40 695 C 90 735, 260 665, 440 725" />
          </g>
        </svg>

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-harvest-500 text-dharti-900 shadow-sm">
            <Sprout className="h-6 w-6 stroke-[2.2]" />
          </div>
          <div>
            <p className="text-lg font-bold leading-tight">
              {t("Dharti Agri Rentals", "धरती एग्री रेंटल्स")}
            </p>
            <p className="text-xs text-dharti-200">
              {t("Indore • 40 Villages", "इंदौर • 40 गांव")}
            </p>
          </div>
        </div>

        <div className="relative space-y-6">
          <h1 className="text-3xl font-bold leading-snug tracking-tight">
            {t(
              "From the first phone call to the last payment after harvest",
              "पहले फोन कॉल से लेकर फसल कटाई के आखिरी भुगतान तक"
            )}
          </h1>

          <ul className="space-y-3 text-base text-dharti-100">
            {[
              t("No double bookings", "डबल बुकिंग नहीं"),
              t("Every job recorded", "हर काम दर्ज"),
              t("Clear bills and dues", "साफ़ बिल और बकाया"),
            ].map((point) => (
              <li key={point} className="flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-harvest-400" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-dharti-200/90">
          {t("Owner • Manager • Office staff • Operators", "मालिक • मैनेजर • ऑफिस स्टाफ • ऑपरेटर")}
        </p>
      </aside>

      {/* Sign-in Column (~60% width on desktop, first on mobile) */}
      <main className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8 lg:col-span-6 lg:py-8">
        <div className="w-full max-w-md space-y-5">
          {/* 1. Heading "Sign in" + Hindi/English toggle */}
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-bold tracking-tight text-soil-900 sm:text-3xl">
              {t("Sign in", "साइन इन")}
            </h2>
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-soil-300 bg-white px-4 text-base font-semibold text-dharti-900 transition hover:bg-soil-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-dharti-700"
              aria-label={t("Switch to Hindi", "Switch to English")}
            >
              <Languages className="h-5 w-5 text-dharti-800" />
              <span>{lang === "hi" ? "English" : "हिंदी"}</span>
            </button>
          </div>

          <div className="card space-y-4 p-5 sm:p-6">
            {/* 2. Email, Password (show/hide), full-width "Sign in" button */}
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-base font-semibold text-soil-800"
                >
                  {t("Email", "ईमेल")}
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white px-3.5 text-base text-soil-900 placeholder:text-soil-400 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-base font-semibold text-soil-800"
                >
                  {t("Password", "पासवर्ड")}
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white pl-3.5 pr-12 text-base text-soil-900 placeholder:text-soil-400 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? t("Hide password", "पासवर्ड छिपाएं")
                        : t("Show password", "पासवर्ड दिखाएं")
                    }
                    className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-soil-600 hover:bg-soil-100 hover:text-soil-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-dharti-700"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-dharti-800 px-4 text-base font-semibold text-white transition hover:bg-dharti-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-dharti-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>{t("Signing in...", "साइन इन हो रहा है...")}</span>
                  </>
                ) : (
                  <span>{t("Sign in", "साइन इन")}</span>
                )}
              </button>
            </form>

            {displayError && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-base font-medium text-red-800"
              >
                {displayError}
              </div>
            )}

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-soil-200" />
              <span className="text-sm font-medium text-soil-500">
                {t("or", "या")}
              </span>
              <div className="h-px flex-1 bg-soil-200" />
            </div>

            {/* 3. Continue with Google */}
            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting || googleSubmitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-soil-300 bg-white px-4 text-base font-semibold text-soil-900 transition hover:bg-soil-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-dharti-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {googleSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin text-dharti-800" />
              ) : (
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden>
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              <span>
                {googleSubmitting
                  ? t("Opening Google...", "Google खुल रहा है...")
                  : t("Continue with Google", "Google से जारी रखें")}
              </span>
            </button>
          </div>

          {/* 4. Collapsed "Try a demo account" (only when NEXT_PUBLIC_DEMO_MODE=true) */}
          {SHOW_DEMO_ACCOUNTS && (
            <div className="rounded-2xl border border-soil-200 bg-white">
              <button
                type="button"
                aria-expanded={demoOpen}
                onClick={() => setDemoOpen((prev) => !prev)}
                className="flex min-h-[48px] w-full items-center justify-between px-4 text-base font-semibold text-soil-800 hover:bg-soil-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-dharti-700"
              >
                <span>{t("Try a demo account", "डेमो खाता आज़माएं")}</span>
                <ChevronDown
                  className={`h-5 w-5 text-soil-500 transition-transform ${
                    demoOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {demoOpen && (
                <div className="grid grid-cols-2 gap-2 border-t border-soil-200 p-3">
                  {DEMO_ROLES.map((item) => (
                    <button
                      key={item.role}
                      type="button"
                      onClick={async () => {
                        await loginWithRoleDemo(item.role);
                        router.replace(ROLE_META[item.role].homePath);
                      }}
                      className="min-h-[48px] rounded-xl border border-soil-200 bg-soil-50 px-3 text-base font-semibold text-soil-900 transition hover:border-dharti-700 hover:bg-dharti-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-dharti-700"
                    >
                      {lang === "hi" ? item.hi : item.en}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

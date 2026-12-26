"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Languages, Loader2, Sprout } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import type { UserRole } from "@/lib/types";

export default function SignupPage() {
  const { user, signupWithEmail, error, clearError } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const router = useRouter();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [requestedRole, setRequestedRole] = useState<Exclude<UserRole, "owner">>("operator");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();
    setSubmitting(true);
    try {
      await signupWithEmail({
        name,
        phone,
        email,
        password,
        requestedRole,
      });
      setSubmitted(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Sign up failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted || user?.status === "pending") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-soil-50 px-4 py-8">
        <div className="card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-harvest-100 text-harvest-700">
            <Sprout className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-soil-900">
            {t("Your account is waiting for approval.", "आपका खाता स्वीकृति की प्रतीक्षा में है।")}
          </h1>
          <div className="mt-6 flex justify-center gap-3">
            <button type="button" onClick={toggleLang} className="btn-secondary min-h-[48px]">
              <Languages className="h-4 w-4" />
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="btn-primary min-h-[48px]"
            >
              {t("Back to Sign in", "साइन इन पर जाएं")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const displayError = localError || error;

  return (
    <div className="flex min-h-screen flex-col bg-soil-50">
      <header className="flex items-center justify-between bg-dharti-900 px-4 py-3 text-white sm:px-8">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-harvest-500 text-dharti-900">
            <Sprout className="h-5 w-5 stroke-[2.2]" />
          </div>
          <span className="text-base font-bold tracking-tight">
            {t("Dharti Agri Rentals", "धरती एग्री रेंटल्स")}
          </span>
        </div>
        <button
          type="button"
          onClick={toggleLang}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3 text-sm font-semibold hover:bg-white/20"
        >
          <Languages className="h-4 w-4" />
          <span>{lang === "hi" ? "English" : "हिंदी"}</span>
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-6">
        <div className="w-full max-w-md space-y-4">
          <h1 className="text-2xl font-bold text-soil-900">
            {t("Sign up", "नया खाता बनाएं")}
          </h1>

          <form onSubmit={handleSubmit} className="card space-y-3.5 p-5 sm:p-6">
            <div>
              <label htmlFor="signup-name" className="mb-1 block text-base font-semibold text-soil-800">
                {t("Full name", "पूरा नाम")}
              </label>
              <input
                id="signup-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("Your full name", "आपका पूरा नाम")}
                className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white px-3.5 text-base text-soil-900 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
              />
            </div>

            <div>
              <label htmlFor="signup-phone" className="mb-1 block text-base font-semibold text-soil-800">
                {t("Phone", "फ़ोन नंबर")}
              </label>
              <input
                id="signup-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98260XXXXX"
                className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white px-3.5 text-base text-soil-900 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="mb-1 block text-base font-semibold text-soil-800">
                {t("Email", "ईमेल")}
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white px-3.5 text-base text-soil-900 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
              />
            </div>

            <div>
              <label htmlFor="signup-password" className="mb-1 block text-base font-semibold text-soil-800">
                {t("Password", "पासवर्ड")}
              </label>
              <div className="relative">
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white pl-3.5 pr-12 text-base text-soil-900 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? t("Hide password", "पासवर्ड छिपाएं") : t("Show password", "पासवर्ड दिखाएं")}
                  className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-soil-600 hover:bg-soil-100"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="signup-role" className="mb-1 block text-base font-semibold text-soil-800">
                {t("Requested role", "भूमिका चुनें")}
              </label>
              <select
                id="signup-role"
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value as Exclude<UserRole, "owner">)}
                className="min-h-[48px] w-full rounded-xl border border-soil-300 bg-white px-3.5 text-base text-soil-900 focus:border-dharti-800 focus:outline-none focus:ring-2 focus:ring-dharti-700/25"
              >
                <option value="operator">{t("Operator", "ऑपरेटर")}</option>
                <option value="staff">{t("Office staff", "ऑफिस स्टाफ")}</option>
                <option value="manager">{t("Manager", "मैनेजर")}</option>
              </select>
            </div>

            {displayError && (
              <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-base font-medium text-red-800">
                {displayError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-dharti-800 px-4 text-base font-semibold text-white transition hover:bg-dharti-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{t("Creating account...", "खाता बन रहा है...")}</span>
                </>
              ) : (
                <span>{t("Create account", "खाता बनाएं")}</span>
              )}
            </button>

            <p className="text-center text-base text-soil-700">
              {t("Already have an account?", "पहले से खाता है?")}{" "}
              <Link href="/login" className="font-bold text-dharti-800 underline">
                {t("Sign in", "साइन इन")}
              </Link>
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}

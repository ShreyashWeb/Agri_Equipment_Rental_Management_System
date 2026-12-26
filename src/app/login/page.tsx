"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Languages,
  ShieldCheck,
  Sprout,
  Tractor,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import { ROLE_META } from "@/lib/format";
import type { UserRole } from "@/lib/types";

const ROLE_CARDS: {
  role: UserRole;
  title: string;
  titleHi: string;
  name: string;
  email: string;
  password: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight: string;
  highlightHi: string;
}[] = [
  {
    role: "owner",
    title: "Owner",
    titleHi: "मालिक (Owner)",
    name: "Mahesh Patidar",
    email: "owner@dhartirentals.in",
    password: "owner123",
    icon: BarChart3,
    highlight: "Revenue, machine work, maintenance & dues only",
    highlightHi: "आय, मशीन का काम, रखरखाव और बकाया",
  },
  {
    role: "manager",
    title: "Manager",
    titleHi: "मैनेजर (Manager)",
    name: "Asha Verma",
    email: "asha@dhartirentals.in",
    password: "manager123",
    icon: ShieldCheck,
    highlight: "Requests, bookings, calendar, diesel & bills",
    highlightHi: "अनुरोध, बुकिंग, कैलेंडर, डीज़ल और बिल",
  },
  {
    role: "staff",
    title: "Office Staff",
    titleHi: "ऑफिस स्टाफ (Staff)",
    name: "Vikas Solanki",
    email: "office@dhartirentals.in",
    password: "staff123",
    icon: ClipboardList,
    highlight: "Bookings, farmers, small tools & payments (no profit dashboard)",
    highlightHi: "बुकिंग, किसान, छोटे उपकरण और भुगतान",
  },
  {
    role: "operator",
    title: "Operator (Phone)",
    titleHi: "ऑपरेटर (Operator)",
    name: "Ramesh Yadav",
    email: "ramesh@dhartirentals.in",
    password: "operator123",
    icon: Tractor,
    highlight: "हिंदी लेबल • Own jobs only, meter, photo & diesel",
    highlightHi: "केवल अपने काम, मीटर रीडिंग, फोटो और डीज़ल",
  },
];

export default function LoginPage() {
  const { user, loginWithEmail, loginWithGoogle, loginWithRoleDemo, error } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const router = useRouter();
  const [email, setEmail] = useState("asha@dhartirentals.in");
  const [password, setPassword] = useState("manager123");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      router.replace(ROLE_META[user.role].homePath);
    }
  }, [user, router]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await loginWithEmail(email, password);
    } catch {
      // handled in context
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Brand / Story Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-dharti-900 p-8 text-white lg:col-span-5 lg:p-12">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-harvest-500/15 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-dharti-500/20 blur-3xl"
          aria-hidden
        />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-harvest-500 text-dharti-900">
            <Sprout className="h-6 w-6 stroke-[2.2]" />
          </div>
          <div>
            <p className="text-lg font-bold leading-tight">Dharti Agri Rentals</p>
            <p className="text-xs text-dharti-200">Indore • Malwa Farming Operations</p>
          </div>
        </div>

        <div className="relative my-10 space-y-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-harvest-200">
            <Users className="h-3.5 w-3.5" /> {t("Serving 1,200 farmers across 40 villages", "इंदौर के 40 गांवों के 1,200 किसानों की सेवा")}
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight lg:text-4xl">
            {t(
              "From the first phone call to the last payment after harvest.",
              "पहले फोन कॉल से लेकर फसल कटाई के आखिरी भुगतान तक।"
            )}
          </h1>
          <p className="text-sm leading-relaxed text-dharti-100/90">
            {t(
              "One digital backbone replacing diaries, lost WhatsApp voice notes, bigha disputes, and the paper khata. Built for soybean monsoon sowing & wheat winter harvest.",
              "डायरी, खोए हुए व्हाट्सएप संदेश, बीघा विवाद और कागज़ी खाते की जगह एक डिजिटल प्लेटफॉर्म।"
            )}
          </p>
          <ul className="space-y-2.5 text-sm text-dharti-100">
            {[
              t("Zero double-bookings with travel time between villages", "गांवों के बीच आने-जाने के समय के साथ डबल बुकिंग से बचाव"),
              t("Fields saved once in acres; meter readings & farmer confirm", "खेत एक बार एकड़ में सेव; मीटर रीडिंग और किसान की पुष्टि"),
              t("Small tool deposits, late fees & damage refunds tracked", "छोटे उपकरणों की जमा राशि, लेट फीस और रिफंड का पूरा हिसाब"),
              t("No GST agricultural billing with UPI & cash part payments", "बिना GST कृषि बिलिंग और नकद / UPI से आंशिक भुगतान"),
            ].map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-harvest-400" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative grid grid-cols-3 gap-3 border-t border-white/10 pt-5 text-xs">
          <div>
            <p className="text-lg font-bold text-harvest-300">8</p>
            <p className="text-dharti-200">Tractors</p>
          </div>
          <div>
            <p className="text-lg font-bold text-harvest-300">5 + 2 + 2</p>
            <p className="text-dharti-200">Drills • Harvesters</p>
          </div>
          <div>
            <p className="text-lg font-bold text-harvest-300">10</p>
            <p className="text-dharti-200">Operators</p>
          </div>
        </div>
      </div>

      {/* Sign-in Panel */}
      <div className="flex items-center justify-center bg-soil-50 p-6 lg:col-span-7 lg:p-12">
        <div className="w-full max-w-lg space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-soil-900">
                {t("Sign in to Dharti", "धरती पोर्टल में लॉगिन करें")}
              </h2>
              <p className="mt-1 text-sm text-soil-600">
                {t(
                  "Office, Owner, and Operator portal. Farmers book directly on WhatsApp.",
                  "ऑफिस, मालिक और ऑपरेटर के लिए। किसान सीधे व्हाट्सएप से बुकिंग करते हैं।"
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-soil-200 bg-white px-3 py-2 text-xs font-bold text-dharti-800 shadow-sm hover:bg-soil-50"
            >
              <Languages className="h-4 w-4" />
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
          </div>

            <div className="rounded-2xl border border-harvest-200 bg-harvest-50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-harvest-800">
                  {t("Separate Role Logins (Role-Isolated Access)", "अलग-अलग भूमिका लॉगिन (रोल के अनुसार)")}
                </span>
                <span className="rounded-full bg-harvest-200/70 px-2 py-0.5 text-[10px] font-bold text-harvest-900">
                  {t("Click to Sign In", "लॉगिन करें")}
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {ROLE_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.role}
                      type="button"
                      onClick={async () => {
                        setEmail(card.email);
                        setPassword(card.password);
                        await loginWithRoleDemo(card.role);
                        router.replace(ROLE_META[card.role].homePath);
                      }}
                      className="group flex items-start gap-3 rounded-xl border border-soil-200 bg-white p-3 text-left transition hover:border-dharti-700 hover:shadow-card"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-dharti-50 text-dharti-800 group-hover:bg-dharti-800 group-hover:text-white">
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-soil-900">
                          {lang === "hi" ? card.titleHi : card.title}
                        </p>
                        <p className="text-[11px] font-medium text-dharti-800">{card.name}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-soil-500">
                          {lang === "hi" ? card.highlightHi : card.highlight}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-soil-400">
                          {card.email} / {card.password}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

          <div className="card p-6">
            <button
              type="button"
              onClick={loginWithGoogle}
              className="btn-secondary w-full py-2.5"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden>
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
              {t("Continue with Google (Firebase)", "Google से लॉगिन करें (Firebase)")}
            </button>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-soil-200" />
              <span className="text-[11px] font-semibold uppercase tracking-wide text-soil-400">
                {t("Or email & password", "या ईमेल और पासवर्ड से")}
              </span>
              <div className="h-px flex-1 bg-soil-200" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5">
              <div>
                <label className="label-text" htmlFor="email">
                  {t("Email", "ईमेल")}
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="asha@dhartirentals.in"
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="password">
                  {t("Password", "पासवर्ड")}
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field"
                />
              </div>
              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {error}
                </p>
              )}
              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting ? t("Signing in...", "लॉगिन हो रहा है...") : t("Sign in", "लॉगिन करें")}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-dharti-200 bg-dharti-50/80 px-4 py-3 text-xs">
            <span className="text-dharti-900">
              <strong>{t("Farmer role?", "किसान?")}</strong>{" "}
              {t(
                "Farmers open a direct SMS/WhatsApp link (no login).",
                "किसान सीधे SMS/WhatsApp लिंक से पुष्टि करते हैं।"
              )}
            </span>
            <Link
              href="/confirm/demo-bk-1001"
              className="shrink-0 font-bold text-dharti-800 underline"
            >
              {t("Preview link →", "लिंक देखें →")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

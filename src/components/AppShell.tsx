"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CalendarClock,
  ClipboardList,
  LogOut,
  MessageSquare,
  ReceiptIndianRupee,
  ShieldAlert,
  Tractor,
  Users,
  Wrench,
  Droplets,
  Languages,
  Sprout,
  Inbox,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import { cn, ROLE_META } from "@/lib/format";
import type { UserRole } from "@/lib/types";
import { SplashLoader } from "./SplashLoader";

interface NavItem {
  href: string;
  label: string;
  labelHi?: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", labelHi: "डैशबोर्ड", icon: BarChart3, roles: ["owner", "manager"] },
  { href: "/requests", label: "Requests", labelHi: "अनुरोध", icon: Inbox, roles: ["manager", "staff"] },
  { href: "/bookings", label: "New Booking", labelHi: "नई बुकिंग", icon: ClipboardList, roles: ["manager", "staff"] },
  { href: "/schedule", label: "Calendar", labelHi: "कैलेंडर", icon: CalendarClock, roles: ["manager", "staff", "operator"] },
  { href: "/farmers", label: "Farmers", labelHi: "किसान", icon: Users, roles: ["manager", "staff"] },
  { href: "/operator", label: "My Jobs", labelHi: "मेरे काम", icon: Tractor, roles: ["operator", "manager"] },
  { href: "/tools", label: "Small Tools", labelHi: "उपकरण", icon: Droplets, roles: ["staff", "manager"] },
  { href: "/bills", label: "Ledger & Bills", labelHi: "बिल व बकाया", icon: ReceiptIndianRupee, roles: ["owner", "manager", "staff"] },
  { href: "/inbox", label: "WhatsApp Inbox", labelHi: "इनबॉक्स", icon: MessageSquare, roles: ["manager", "staff"] },
  { href: "/maintenance", label: "Maintenance", labelHi: "रखरखाव", icon: Wrench, roles: ["owner", "manager"] },
];

export function AppShell({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}) {
  const { user, loading, isDemoMode, logout } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading) {
    return <SplashLoader fullScreen label="Grow Smarter • Checking account..." />;
  }

  if (!user) return null;

  if (user.status === "pending") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-soil-50 p-6">
        <div className="card max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-harvest-100 text-harvest-700">
            <Sprout className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-soil-900">
            {t("Your account is waiting for approval.", "आपका खाता स्वीकृति की प्रतीक्षा में है।")}
          </h1>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={toggleLang}
              className="btn-secondary min-h-[48px]"
            >
              <Languages className="h-4 w-4" />
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
              className="btn-primary min-h-[48px]"
            >
              <LogOut className="h-4 w-4" />
              {t("Logout", "लॉगआउट")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const unauthorized = allowedRoles && !allowedRoles.includes(user.role);

  return (
    <div className="min-h-screen bg-soil-50">
      {/* Desktop Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-soil-200 bg-dharti-900 text-white lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-harvest-500 text-dharti-900 shadow-sm">
            <Sprout className="h-6 w-6 stroke-[2.2]" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight tracking-tight">
              {t("Dharti Agri Rentals", "धरती एग्री रेंटल्स")}
            </p>
            <p className="text-[11px] text-dharti-200">
              {t("Indore • 40 Villages", "इंदौर • 40 गांव")}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                  active
                    ? "bg-white text-dharti-900 shadow-sm"
                    : "text-dharti-100 hover:bg-white/10 hover:text-white"
                )}
              >
                <Icon className={cn("h-4 w-4", active ? "text-dharti-800" : "text-dharti-300")} />
                <span>{lang === "hi" && item.labelHi ? item.labelHi : item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] text-dharti-200">{user.scope}</span>
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-white hover:bg-white/20"
            >
              <Languages className="h-3 w-3" /> {lang === "hi" ? "EN" : "हिंदी"}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user.name}</p>
              <p className="text-xs capitalize text-dharti-300">{ROLE_META[user.role].label}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-dharti-100 transition hover:bg-white/20 hover:text-white"
              title={t("Sign out to switch account", "खाता बदलने के लिए लॉगआउट करें")}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t("Logout", "लॉगआउट")}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-soil-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-dharti-800 text-harvest-400">
            <Sprout className="h-4.5 w-4.5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-none text-soil-900">
              {t("Dharti Rentals", "धरती रेंटल्स")}
            </p>
            <p className="mt-0.5 text-[11px] capitalize text-soil-500">
              {user.name} • {user.role}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLang}
            className="rounded-lg border border-soil-200 bg-soil-50 px-2 py-1.5 text-[11px] font-bold text-dharti-800"
          >
            {lang === "hi" ? "EN" : "हिंदी"}
          </button>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-soil-200 px-2.5 py-1.5 text-xs font-semibold text-soil-700"
            aria-label="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t("Logout", "लॉगआउट")}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-24 lg:ml-64 lg:pb-10">
        {/* Status strip */}
        {isDemoMode && (
          <div className="no-print border-b border-harvest-200 bg-harvest-50 px-4 py-1.5 text-center text-xs font-medium text-harvest-800 lg:px-8 lg:text-left">
            {t(
              "Mock data mode active • Ready to connect to FastAPI (NEXT_PUBLIC_USE_MOCK=false) • No GST on agricultural hire",
              "डेमो डेटा मोड चालू • FastAPI से जोड़ने के लिए तैयार • कृषि मशीनरी किराए पर कोई GST नहीं"
            )}
          </div>
        )}
        <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
          {unauthorized ? (
            <div className="card mx-auto max-w-md p-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-harvest-100 text-harvest-700">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-soil-900">
                {t("Screen restricted for your role", "यह स्क्रीन आपके रोल के लिए नहीं है")}
              </h2>
              <p className="mt-1 text-sm text-soil-600">
                {t("You are signed in as", "आप लॉगिन हैं:")}{" "}
                <strong>{ROLE_META[user.role].label}</strong>.{" "}
                {t("This page is reserved for", "यह पेज केवल इनके लिए है:")}{" "}
                {allowedRoles?.join(" / ")}.
              </p>
              <Link href={ROLE_META[user.role].homePath} className="btn-primary mt-5">
                {t("Go to your home screen", "अपने होम पेज पर जाएं")}
              </Link>
            </div>
          ) : (
            children
          )}
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-soil-200 bg-white/95 px-1 py-2 backdrop-blur lg:hidden">
        {visibleNav.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-semibold transition",
                active ? "text-dharti-800" : "text-soil-500"
              )}
            >
              <Icon className={cn("h-5 w-5", active && "text-dharti-800")} />
              <span className="truncate">{lang === "hi" && item.labelHi ? item.labelHi : item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

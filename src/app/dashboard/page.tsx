"use client";

import React, { useEffect, useState } from "react";
import { Download, ExternalLink, MapPin, ShieldCheck, Share2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DASHBOARD_WIDGETS } from "@/components/widgets/DashboardWidgets";
import { ErrorState, LoadingState, PageHeader, Toast } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import { cn, formatINR, formatTime } from "@/lib/format";
import type {
  DashboardRange,
  DashboardResponse,
  JobRecord,
  MaintenanceAlert,
  PendingUser,
  SparePart,
} from "@/lib/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [range, setRange] = useState<DashboardRange>("week");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [alerts, setAlerts] = useState<MaintenanceAlert[]>([]);
  const [spares, setSpares] = useState<SparePart[]>([]);
  const [pendingUsers, setPendingUsers] = useState<PendingUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async (r: DashboardRange) => {
    setLoading(true);
    setError(null);
    try {
      const [dash, jobList, maint, pending] = await Promise.all([
        api.getDashboard(r),
        user?.role === "owner" ? Promise.resolve([]) : api.getOperatorJobs().catch(() => []),
        api.getMaintenanceData(),
        user?.role === "owner" ? api.getPendingUsers().catch(() => []) : Promise.resolve([]),
      ]);
      setData(dash);
      setJobs(jobList);
      setAlerts(maint.alerts);
      setSpares(maint.spares);
      setPendingUsers(pending);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, user?.role]);

  const handleApproveUser = async (id: string) => {
    await api.approvePendingUser(id);
    setPendingUsers((prev) => prev.filter((u) => u.id !== id));
    setToast(t("User approved and activated.", "उपयोगकर्ता स्वीकृत हो गया।"));
  };

  const handleRejectUser = async (id: string) => {
    await api.rejectPendingUser(id);
    setPendingUsers((prev) => prev.filter((u) => u.id !== id));
    setToast(t("User request rejected.", "अनुरोध अस्वीकार किया गया।"));
  };

  // Single dashboard: permissions decide which widget cards appear.
  const visibleWidgets = DASHBOARD_WIDGETS.filter(
    (w) =>
      user?.permissions?.includes(w.permission) &&
      (!w.ownerOnly || user?.role === "owner")
  );

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ["Machine", "Income (INR)", "Running Cost (INR)", "Net (INR)", "Busy %", "Jobs"],
      ...data.machines.map((m) => [
        m.name,
        String(m.income_paise / 100),
        String(m.cost_paise / 100),
        String((m.income_paise - m.cost_paise) / 100),
        `${m.busy_percent}%`,
        String(m.jobs_count),
      ]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dharti-report-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`Exported dharti-report-${range}.csv`);
  };

  const shareSummary = async () => {
    if (!data) return;
    const net = data.income_paise - data.running_cost_paise;
    const text = `Dharti Agri Rentals (${range.toUpperCase()} Report)\nIncome: ${formatINR(data.income_paise)}\nRunning Cost: ${formatINR(data.running_cost_paise)}\nNet Profit: ${formatINR(net)}\nPending Dues: ${formatINR(data.total_due_paise)}\n(No GST on agricultural machinery hire)`;
    try {
      await navigator.clipboard.writeText(text);
      setToast("Report summary copied — ready to paste on WhatsApp");
    } catch {
      setToast("Could not copy automatically");
    }
  };

  return (
    <AppShell allowedRoles={["owner", "manager"]}>
      <PageHeader
        title={t("Role-Based Dashboard", "रोल-आधारित डैशबोर्ड")}
        subtitle={
          user
            ? `${t("Scope", "दायरा")}: ${user.scope} • ${t("Showing", "दिख रहे हैं")} ${visibleWidgets.length} ${t("permission-gated widgets", "विजेट")}`
            : t(
                "Income, running cost, machine utilisation, and dues by village.",
                "आय, खर्च, मशीनों का काम और गांव के अनुसार बकाया।"
              )
        }
        action={
          <>
            <div className="inline-flex rounded-xl border border-soil-200 bg-white p-1">
              {(["today", "week", "season"] as DashboardRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition",
                    range === r ? "bg-dharti-800 text-white" : "text-soil-600 hover:bg-soil-50"
                  )}
                >
                  {r === "week"
                    ? t("This Week", "इस सप्ताह")
                    : r === "season"
                    ? t("This Season", "इस सीज़न")
                    : t("Today", "आज")}
                </button>
              ))}
            </div>
            <button type="button" onClick={exportCsv} className="btn-secondary">
              <Download className="h-4 w-4" />
              {t("Export CSV", "CSV डाउनलोड")}
            </button>
            <button type="button" onClick={shareSummary} className="btn-primary">
              <Share2 className="h-4 w-4" />
              {t("Share", "शेयर करें")}
            </button>
          </>
        }
      />

      {loading ? (
        <LoadingState label="Loading dashboard widgets..." />
      ) : error || !data ? (
        <ErrorState message={error || "No data"} onRetry={() => load(range)} />
      ) : (
        <div className="space-y-6">
          {/* Permission transparency banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dharti-200 bg-dharti-50/70 px-4 py-2.5 text-xs text-dharti-900">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="h-4 w-4 text-dharti-800" />
              Active widgets: <strong>{visibleWidgets.map((w) => w.title).join(" • ")}</strong>
            </span>
            <span className="text-dharti-700">
              UI gating only — FastAPI enforces permissions & scope on every request.
            </span>
          </div>

          {/* Operator Check-In Locations (captured before or at job start) */}
          <div className="card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-dharti-800" />
                <h2 className="text-base font-bold text-soil-900">
                  {t("Operator Check-In Locations", "ऑपरेटर लोकेशन (काम शुरू से पहले / समय)")}
                </h2>
              </div>
              <span className="text-xs text-soil-500">
                {t("Captured at arrival or job start", "पहुँचने पर या काम शुरू करते समय दर्ज")}
              </span>
            </div>

            {!data.operator_locations || data.operator_locations.length === 0 ? (
              <p className="rounded-xl bg-soil-50 px-4 py-3 text-sm text-soil-600">
                {t(
                  "No operator GPS check-ins yet. When an operator shares location or starts a job, it appears here.",
                  "अभी तक किसी ऑपरेटर ने लोकेशन नहीं भेजी है। काम शुरू या लोकेशन भेजते ही यहाँ दिखेगा।"
                )}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.operator_locations.map((loc) => {
                  const farAway = loc.distance_km !== null && loc.distance_km !== undefined && loc.distance_km > 5;
                  return (
                    <div
                      key={`${loc.operator_id}-${loc.captured_at}`}
                      className="rounded-xl border border-soil-200 bg-soil-50/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-soil-900">{loc.operator_name}</p>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                            loc.stage === "at_start"
                              ? "bg-dharti-100 text-dharti-900"
                              : "bg-harvest-100 text-harvest-900"
                          )}
                        >
                          {loc.stage === "at_start"
                            ? t("Job Started", "काम शुरू")
                            : t("Arriving", "पहुँच रहे हैं")}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-soil-600">
                        {loc.farmer_name ? `${loc.farmer_name} • ` : ""}
                        {loc.village || t("Field", "खेत")}
                        {loc.booking_id ? ` • #${loc.booking_id}` : ""}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={cn("font-medium", farAway ? "text-red-700" : "text-soil-700")}>
                          {loc.distance_km !== null && loc.distance_km !== undefined
                            ? `${loc.distance_km} km ${t("from village", "गांव से दूर")}`
                            : `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`}
                        </span>
                        <span className="text-soil-500">{formatTime(loc.captured_at)}</span>
                      </div>
                      <a
                        href={loc.map_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-dharti-800 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {t("View on Map", "मैप पर देखें")}
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Fleet Partner Revenue-Share Settlements (Immutable Ledger Split) */}
          {data.partner_settlements && data.partner_settlements.length > 0 && (
            <div className="card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-soil-900">
                    {t("Fleet Partner Revenue Split & Payouts", "फ्लीट पार्टनर हिस्सेदारी और भुगतान")}
                  </h2>
                  <p className="text-xs text-soil-500">
                    {t(
                      "Auto-split from immutable payment ledger • Partner covers maintenance • Tamper-proof job audit",
                      "लॉक किए गए पेमेंट लेजर से ऑटो-स्प्लिट • मेंटेनेंस पार्टनर का • सत्यापित जॉब प्रमाण"
                    )}
                  </p>
                </div>
                <span className="rounded-full bg-dharti-100 px-3 py-1 text-xs font-semibold text-dharti-800">
                  {t("Asset-Light Fleet Model", "एसेट-लाइट मॉडल")}
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {data.partner_settlements.map((ps) => (
                  <div
                    key={`${ps.partner_name}-${ps.lease_mode}`}
                    className="rounded-xl border border-soil-200 bg-soil-50/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-soil-900">{ps.partner_name}</p>
                        <p className="text-xs text-soil-500">
                          {ps.tractor_count} {t("tractors", "ट्रैक्टर")} •{" "}
                          {ps.lease_mode === "dry_lease"
                            ? t("Dry Lease (diesel + operator pay deducted)", "ड्राई लीज़ (डीज़ल + ऑपरेटर कटौती)")
                            : t("Full Service (partner covers diesel & operator)", "फुल सर्विस (डीज़ल/ऑपरेटर पार्टनर का)")}
                        </p>
                      </div>
                      <span className="rounded-full bg-harvest-100 px-2.5 py-0.5 text-xs font-bold text-harvest-900">
                        {ps.partner_share_pct}% Partner / {Math.round((100 - ps.partner_share_pct) * 100) / 100}% Platform
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                      <div className="rounded-lg bg-white p-2.5 border border-soil-100">
                        <p className="text-soil-500">{t("Collected", "वसूली")}</p>
                        <p className="mt-0.5 font-bold text-soil-900">{formatINR(ps.gross_collected_paise)}</p>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 border border-soil-100">
                        <p className="text-soil-500">{t("Diesel", "डीज़ल")}</p>
                        <p className="mt-0.5 font-bold text-soil-900">{formatINR(ps.diesel_deducted_paise)}</p>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 border border-soil-100">
                        <p className="text-soil-500">{t("Operator Pay", "ऑपरेटर वेतन")}</p>
                        <p className="mt-0.5 font-bold text-soil-900">
                          {formatINR(ps.operator_pay_deducted_paise ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-dharti-50 p-2.5 border border-dharti-200">
                        <p className="text-dharti-700">{t("Platform Share", "प्लेटफ़ॉर्म हिस्सा")}</p>
                        <p className="mt-0.5 font-bold text-dharti-900">{formatINR(ps.platform_commission_paise)}</p>
                      </div>
                      <div className="rounded-lg bg-harvest-50 p-2.5 border border-harvest-200">
                        <p className="text-harvest-800">{t("Partner Payout", "पार्टनर भुगतान")}</p>
                        <p className="mt-0.5 font-bold text-harvest-900">{formatINR(ps.partner_payout_paise)}</p>
                      </div>
                    </div>
                    <p className="mt-2.5 text-[11px] text-soil-600">
                      {t("Jobs in range:", "अवधि में काम:")} <strong>{ps.jobs_count}</strong> •{" "}
                      {t("Verified proof (GPS/Meter/Photo):", "सत्यापित प्रमाण:")}{" "}
                      <strong>{ps.verified_proof_jobs}/{ps.jobs_count}</strong>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {visibleWidgets.map((widget) => (
            <div key={widget.id}>
              {widget.render({
                data,
                jobs,
                alerts,
                spares,
                pendingUsers,
                onApproveUser: handleApproveUser,
                onRejectUser: handleRejectUser,
              })}
            </div>
          ))}
        </div>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { Download, ShieldCheck, Share2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DASHBOARD_WIDGETS } from "@/components/widgets/DashboardWidgets";
import { ErrorState, LoadingState, PageHeader, Toast } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import { cn, formatINR } from "@/lib/format";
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

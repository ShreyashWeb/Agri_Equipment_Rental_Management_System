"use client";

import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Download,
  IndianRupee,
  Landmark,
  Share2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, ErrorState, LoadingState, PageHeader, Toast } from "@/components/ui";
import { api } from "@/lib/api";
import { cn, formatDate, formatINR } from "@/lib/format";
import type { DashboardRange, DashboardResponse } from "@/lib/types";

export default function DashboardPage() {
  const [range, setRange] = useState<DashboardRange>("week");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async (r: DashboardRange) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboard(r);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(range);
  }, [range]);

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

  const netPaise = data ? data.income_paise - data.running_cost_paise : 0;
  const chartData =
    data?.machines.map((m) => ({
      name: m.name,
      Income: Math.round(m.income_paise / 100),
      Cost: Math.round(m.cost_paise / 100),
    })) ?? [];

  return (
    <AppShell allowedRoles={["owner", "manager"]}>
      <PageHeader
        title="Business Dashboard"
        subtitle="Income, running cost, machine utilization, and money owed by village."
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
                    range === r
                      ? "bg-dharti-800 text-white"
                      : "text-soil-600 hover:bg-soil-50"
                  )}
                >
                  {r === "week" ? "This Week" : r === "season" ? "This Season" : "Today"}
                </button>
              ))}
            </div>
            <button type="button" onClick={exportCsv} className="btn-secondary">
              <Download className="h-4 w-4" />
              Export CSV
            </button>
            <button type="button" onClick={shareSummary} className="btn-primary">
              <Share2 className="h-4 w-4" />
              Share
            </button>
          </>
        }
      />

      {loading ? (
        <LoadingState label="Loading business numbers..." />
      ) : error || !data ? (
        <ErrorState message={error || "No data"} onRetry={() => load(range)} />
      ) : (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-soil-500">
                <span>Total Income</span>
                <TrendingUp className="h-4 w-4 text-dharti-700" />
              </div>
              <p className="mt-2 text-2xl font-bold text-soil-900">
                {formatINR(data.income_paise)}
              </p>
              <p className="mt-1 text-xs text-soil-500">
                {data.active_jobs} jobs • No GST
              </p>
            </div>
            <div className="card p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-soil-500">
                <span>Running Cost</span>
                <TrendingDown className="h-4 w-4 text-harvest-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-soil-900">
                {formatINR(data.running_cost_paise)}
              </p>
              <p className="mt-1 text-xs text-soil-500">Diesel, service & spares</p>
            </div>
            <div className="card p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-soil-500">
                <span>Net Operating</span>
                <IndianRupee className="h-4 w-4 text-dharti-700" />
              </div>
              <p className="mt-2 text-2xl font-bold text-dharti-800">
                {formatINR(netPaise)}
              </p>
              <p className="mt-1 text-xs text-dharti-700">
                {data.income_paise > 0
                  ? `${Math.round((netPaise / data.income_paise) * 100)}% margin`
                  : "—"}
              </p>
            </div>
            <div className="card border-red-200/70 bg-red-50/40 p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-red-700">
                <span>Pending Dues</span>
                <Wallet className="h-4 w-4 text-red-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-red-800">
                {formatINR(data.total_due_paise)}
              </p>
              <p className="mt-1 text-xs text-red-700">
                Across {data.dues_by_village.length} villages
              </p>
            </div>
          </div>

          {/* Chart + Dues by Village */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="card p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-soil-900">
                    Income vs Running Cost per Machine
                  </h2>
                  <p className="text-xs text-soil-500">Values shown in INR (₹)</p>
                </div>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e0d5" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#63533f" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#63533f" }} />
                    <Tooltip
                      formatter={(val: number) => `₹${val.toLocaleString("en-IN")}`}
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid #dfd7c6",
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Income" fill="#166534" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Cost" fill="#d97706" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5 lg:col-span-5">
              <h2 className="text-base font-bold text-soil-900">Money Owed by Village</h2>
              <p className="mb-4 text-xs text-soil-500">
                Replaces the paper khata — live from unpaid & part-paid bills
              </p>
              {data.dues_by_village.length === 0 ? (
                <p className="rounded-xl bg-dharti-50 p-4 text-sm font-medium text-dharti-800">
                  All village accounts are settled!
                </p>
              ) : (
                <div className="space-y-3">
                  {data.dues_by_village.map((v) => {
                    const pct =
                      data.total_due_paise > 0
                        ? Math.round((v.due_paise / data.total_due_paise) * 100)
                        : 0;
                    return (
                      <div key={v.village}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="font-semibold text-soil-900">
                            {v.village}{" "}
                            <span className="text-xs font-normal text-soil-500">
                              ({v.farmers_count} farmer{v.farmers_count > 1 ? "s" : ""})
                            </span>
                          </span>
                          <span className="font-bold text-red-700">
                            {formatINR(v.due_paise)}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-soil-100">
                          <div
                            className="h-full rounded-full bg-red-500"
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Machine Utilization Table */}
          <div className="card overflow-hidden">
            <div className="border-b border-soil-100 px-5 py-4">
              <h2 className="text-base font-bold text-soil-900">
                Machine Earnings & Busy Percentage
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-soil-50 text-xs uppercase tracking-wide text-soil-500">
                  <tr>
                    <th className="px-5 py-3">Machine</th>
                    <th className="px-5 py-3">Jobs</th>
                    <th className="px-5 py-3">Income</th>
                    <th className="px-5 py-3">Running Cost</th>
                    <th className="px-5 py-3">Net Earned</th>
                    <th className="px-5 py-3">Busy %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-soil-100">
                  {data.machines.map((m) => (
                    <tr key={m.name} className="hover:bg-soil-50/60">
                      <td className="px-5 py-3 font-semibold text-soil-900">{m.name}</td>
                      <td className="px-5 py-3 text-soil-600">{m.jobs_count}</td>
                      <td className="px-5 py-3 font-medium text-soil-900">
                        {formatINR(m.income_paise)}
                      </td>
                      <td className="px-5 py-3 text-soil-600">
                        {formatINR(m.cost_paise)}
                      </td>
                      <td className="px-5 py-3 font-bold text-dharti-800">
                        {formatINR(m.income_paise - m.cost_paise)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-soil-100">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                m.busy_percent >= 65
                                  ? "bg-dharti-700"
                                  : m.busy_percent >= 40
                                  ? "bg-harvest-500"
                                  : "bg-red-500"
                              )}
                              style={{ width: `${m.busy_percent}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-soil-700">
                            {m.busy_percent}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Subsidy Claim + Tractor Loan EMIs (Good-to-have from PS) */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-base font-bold text-soil-900">
                    Government Subsidy Claim ({data.subsidy_claim.percent}%)
                  </h2>
                  <p className="text-xs text-soil-500">{data.subsidy_claim.machine}</p>
                </div>
                <Badge className="border-harvest-200 bg-harvest-100 text-harvest-800">
                  Pending Verification
                </Badge>
              </div>
              <p className="mt-4 text-3xl font-bold text-dharti-800">
                {formatINR(data.subsidy_claim.claim_paise)}
              </p>
              <p className="mt-1 text-xs text-soil-500">
                Last updated {formatDate(data.subsidy_claim.updated_at)}
              </p>
            </div>

            <div className="card p-5">
              <div className="mb-3 flex items-center gap-2">
                <Landmark className="h-4.5 w-4.5 text-dharti-800" />
                <h2 className="text-base font-bold text-soil-900">Tractor & Harvester Loan EMIs</h2>
              </div>
              <div className="space-y-2.5">
                {data.emi_dues.map((emi) => (
                  <div
                    key={emi.lender}
                    className="flex items-center justify-between rounded-xl border border-soil-100 bg-soil-50/70 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-soil-900">{emi.lender}</p>
                      <p className="text-xs text-soil-500">
                        {emi.asset} • Due {formatDate(emi.due_date)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-soil-900">
                        {formatINR(emi.amount_paise)}
                      </p>
                      <Badge
                        className={
                          emi.status === "paid"
                            ? "border-dharti-200 bg-dharti-100 text-dharti-800"
                            : "border-harvest-200 bg-harvest-100 text-harvest-800"
                        }
                      >
                        {emi.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

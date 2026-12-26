"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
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
  ChevronLeft,
  ChevronRight,
  IndianRupee,
  Landmark,
  Search,
  Tractor,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui";
import { cn, formatDate, formatINR } from "@/lib/format";
import type { DashboardResponse, JobRecord, PermissionKey } from "@/lib/types";

export interface DashboardWidgetDef {
  id: string;
  permission: PermissionKey;
  title: string;
  render: (props: { data: DashboardResponse; jobs: JobRecord[] }) => React.ReactNode;
}

function FleetSummaryWidget({ data }: { data: DashboardResponse }) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "tractor" | "harvester">("all");
  const [page, setPage] = useState(1);
  const pageSize = 4;

  const netPaise = data.income_paise - data.running_cost_paise;
  const chartData = data.machines.map((m) => ({
    name: m.name,
    Income: Math.round(m.income_paise / 100),
    Cost: Math.round(m.cost_paise / 100),
  }));

  const filteredMachines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.machines.filter((m) => {
      const matchType = typeFilter === "all" || m.type === typeFilter;
      const matchQuery = !q || m.name.toLowerCase().includes(q);
      return matchType && matchQuery;
    });
  }, [data.machines, search, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMachines.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedMachines = filteredMachines.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      {/* KPI Summary First */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-soil-500">
            <span>Total Income</span>
            <TrendingUp className="h-4 w-4 text-dharti-700" />
          </div>
          <p className="mt-2 text-2xl font-bold text-soil-900">{formatINR(data.income_paise)}</p>
          <p className="mt-1 text-xs text-soil-500">{data.active_jobs} jobs • No GST</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-soil-500">
            <span>Running Cost</span>
            <TrendingDown className="h-4 w-4 text-harvest-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-soil-900">{formatINR(data.running_cost_paise)}</p>
          <p className="mt-1 text-xs text-soil-500">Diesel, service & spares</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-soil-500">
            <span>Net Operating</span>
            <IndianRupee className="h-4 w-4 text-dharti-700" />
          </div>
          <p className="mt-2 text-2xl font-bold text-dharti-800">{formatINR(netPaise)}</p>
          <p className="mt-1 text-xs text-dharti-700">
            {data.income_paise > 0 ? `${Math.round((netPaise / data.income_paise) * 100)}% margin` : "—"}
          </p>
        </div>
        <div className="card border-red-200/70 bg-red-50/40 p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-red-700">
            <span>Pending Dues</span>
            <Wallet className="h-4 w-4 text-red-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-800">{formatINR(data.total_due_paise)}</p>
          <p className="mt-1 text-xs text-red-700">Across {data.dues_by_village.length} villages</p>
        </div>
      </div>

      {/* Chart */}
      <div className="card p-5">
        <h2 className="text-base font-bold text-soil-900">Income vs Running Cost per Machine</h2>
        <p className="mb-4 text-xs text-soil-500">Summary chart (INR ₹) — drill down by machine below</p>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e0d5" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#63533f" }} />
              <YAxis tick={{ fontSize: 11, fill: "#63533f" }} />
              <Tooltip
                formatter={(val: number) => `₹${val.toLocaleString("en-IN")}`}
                contentStyle={{ borderRadius: 12, border: "1px solid #dfd7c6", fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Income" fill="#166534" radius={[6, 6, 0, 0]} />
              <Bar dataKey="Cost" fill="#d97706" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Paginated, searchable drill-down table */}
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-soil-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-soil-900">Machine Drill-Down & Utilisation</h2>
            <p className="text-xs text-soil-500">Search, filter by type, and paginate for large fleets</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-soil-400" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search machine..."
                className="input-field py-1.5 pl-8 text-xs"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as "all" | "tractor" | "harvester");
                setPage(1);
              }}
              className="input-field w-auto py-1.5 text-xs"
            >
              <option value="all">All types</option>
              <option value="tractor">Tractors</option>
              <option value="harvester">Harvesters</option>
            </select>
          </div>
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
              {pagedMachines.map((m) => (
                <tr key={m.name} className="hover:bg-soil-50/60">
                  <td className="px-5 py-3 font-semibold text-soil-900">{m.name}</td>
                  <td className="px-5 py-3 text-soil-600">{m.jobs_count}</td>
                  <td className="px-5 py-3 font-medium text-soil-900">{formatINR(m.income_paise)}</td>
                  <td className="px-5 py-3 text-soil-600">{formatINR(m.cost_paise)}</td>
                  <td className="px-5 py-3 font-bold text-dharti-800">{formatINR(m.income_paise - m.cost_paise)}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-soil-100">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            m.busy_percent >= 65 ? "bg-dharti-700" : m.busy_percent >= 40 ? "bg-harvest-500" : "bg-red-500"
                          )}
                          style={{ width: `${m.busy_percent}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-soil-700">{m.busy_percent}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-soil-100 px-5 py-3 text-xs text-soil-600">
          <span>
            Showing {pagedMachines.length} of {filteredMachines.length} machines (Page {safePage} / {totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Subsidy & Loan EMIs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-bold text-soil-900">
                Government Subsidy Claim ({data.subsidy_claim.percent}%)
              </h2>
              <p className="text-xs text-soil-500">{data.subsidy_claim.machine}</p>
            </div>
            <Badge className="border-harvest-200 bg-harvest-100 text-harvest-800">Pending Verification</Badge>
          </div>
          <p className="mt-4 text-3xl font-bold text-dharti-800">{formatINR(data.subsidy_claim.claim_paise)}</p>
          <p className="mt-1 text-xs text-soil-500">Last updated {formatDate(data.subsidy_claim.updated_at)}</p>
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
                  <p className="text-sm font-bold text-soil-900">{formatINR(emi.amount_paise)}</p>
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
  );
}

function DuesTableWidget({ data }: { data: DashboardResponse }) {
  const [villageQuery, setVillageQuery] = useState("");
  const rows = data.dues_by_village.filter(
    (v) => !villageQuery.trim() || v.village.toLowerCase().includes(villageQuery.toLowerCase())
  );

  return (
    <div className="card p-5">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-soil-900">Money Owed by Village (DuesTable)</h2>
          <p className="text-xs text-soil-500">Replaces the paper khata — live from unpaid & part-paid bills</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={villageQuery}
            onChange={(e) => setVillageQuery(e.target.value)}
            placeholder="Filter village..."
            className="input-field w-40 py-1.5 text-xs"
          />
          <Link href="/bills" className="btn-secondary px-3 py-1.5 text-xs">
            Open Ledger
          </Link>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-dharti-50 p-4 text-sm font-medium text-dharti-800">
          No pending dues matching this filter.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((v) => {
            const pct = data.total_due_paise > 0 ? Math.round((v.due_paise / data.total_due_paise) * 100) : 0;
            return (
              <div key={v.village} className="rounded-xl border border-soil-100 bg-soil-50/70 p-3.5">
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-semibold text-soil-900">{v.village}</span>
                  <span className="font-bold text-red-700">{formatINR(v.due_paise)}</span>
                </div>
                <p className="mb-2 text-xs text-soil-500">
                  {v.farmers_count} farmer{v.farmers_count > 1 ? "s" : ""} pending
                </p>
                <div className="h-2 w-full overflow-hidden rounded-full bg-soil-200/70">
                  <div className="h-full rounded-full bg-red-500" style={{ width: `${Math.max(8, pct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TodayJobsWidget({ jobs }: { jobs: JobRecord[] }) {
  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Tractor className="h-5 w-5 text-dharti-800" />
          <div>
            <h2 className="text-base font-bold text-soil-900">Today&apos;s Active Field Jobs (TodayJobs)</h2>
            <p className="text-xs text-soil-500">Permission-gated widget (`view_jobs`)</p>
          </div>
        </div>
        <Link href="/operator" className="btn-primary px-3 py-1.5 text-xs">
          Open Operator Screen
        </Link>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {jobs.map((j) => (
          <div key={j.booking_id} className="rounded-xl border border-soil-200/80 bg-soil-50/60 p-3.5">
            <p className="font-bold text-soil-900">{j.farmer_name}</p>
            <p className="text-xs text-soil-600">
              {j.village} • {j.field_label} ({j.area_acres} ac)
            </p>
            <p className="mt-1 text-xs font-medium text-dharti-800">
              {j.tractor_name} • {j.status.replace("_", " ")}
            </p>
            <Link
              href={`/jobs/${j.booking_id}`}
              className="mt-2 inline-block text-xs font-semibold text-dharti-800 hover:underline"
            >
              View job record →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}

// Single dashboard widget registry (matches Frontend Design Doc Section 3)
export const DASHBOARD_WIDGETS: DashboardWidgetDef[] = [
  {
    id: "fleet",
    permission: "view_reports",
    title: "FleetSummary",
    render: ({ data }) => <FleetSummaryWidget data={data} />,
  },
  {
    id: "dues",
    permission: "view_dues",
    title: "DuesTable",
    render: ({ data }) => <DuesTableWidget data={data} />,
  },
  {
    id: "todayJobs",
    permission: "view_jobs",
    title: "TodayJobs",
    render: ({ jobs }) => <TodayJobsWidget jobs={jobs} />,
  },
];

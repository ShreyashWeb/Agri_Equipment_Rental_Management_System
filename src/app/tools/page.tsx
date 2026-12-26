"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Droplets,
  MessageSquare,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  Badge,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  Toast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { cn, formatDate, formatINR } from "@/lib/format";
import type { Farmer, ToolCondition, ToolRental } from "@/lib/types";

export default function ToolsPage() {
  const { t } = useLanguage();
  const [tools, setTools] = useState<ToolRental[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [tab, setTab] = useState<"out" | "available" | "returned">("out");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [checkOutTarget, setCheckOutTarget] = useState<ToolRental | null>(null);
  const [outForm, setOutForm] = useState({
    farmer_id: 12,
    days_expected: 1,
    condition: "good" as ToolCondition,
    deposit_rupees: 1000,
    notes: "",
  });

  const [checkInTarget, setCheckInTarget] = useState<ToolRental | null>(null);
  const [inForm, setInForm] = useState({
    condition: "good" as ToolCondition,
    damage_rupees: 0,
    notes: "",
  });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [tList, fList] = await Promise.all([api.getToolRentals(), api.getFarmers()]);
      setTools(tList);
      setFarmers(fList);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load small tools");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = tools.filter((t) => {
    if (tab === "out") return t.status === "checked_out" || t.status === "late";
    if (tab === "available") return t.status === "available";
    return t.status === "returned";
  });

  const handleCheckOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkOutTarget) return;
    await api.checkOutTool(checkOutTarget.booking_id, {
      farmer_id: Number(outForm.farmer_id),
      days_expected: Number(outForm.days_expected),
      condition: outForm.condition,
      deposit_paise: Math.round(Number(outForm.deposit_rupees) * 100),
      notes: outForm.notes,
    });
    setCheckOutTarget(null);
    setToast(`${checkOutTarget.tool_name} checked out with ₹${outForm.deposit_rupees} deposit`);
    await load();
    setTab("out");
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInTarget) return;
    const updated = await api.checkInTool(checkInTarget.booking_id, {
      condition: inForm.condition,
      damage_paise: Math.round(Number(inForm.damage_rupees) * 100),
      notes: inForm.notes,
    });
    setCheckInTarget(null);
    setToast(
      `Checked in! Refund to farmer: ${formatINR(updated.refund_paise ?? 0)} (late fee ${formatINR(updated.late_fee_paise ?? 0)}, damage ${formatINR(updated.damage_deduction_paise ?? 0)})`
    );
    await load();
    setTab("returned");
  };

  const lateCount = tools.filter((t) => t.status === "late").length;
  const outCount = tools.filter((t) => t.status === "checked_out" || t.status === "late").length;
  const availCount = tools.filter((t) => t.status === "available").length;

  return (
    <AppShell allowedRoles={["staff", "manager"]}>
      <PageHeader
        title={t("Small Tools Store", "छोटे उपकरण स्टोर")}
        subtitle={t(
          "Battery sprayers & water pumps — ₹300/day with ₹1,000 refundable deposit. Track condition, late days & damage.",
          "बैटरी स्प्रेयर और पानी पंप — ₹300/दिन व ₹1,000 जमा। देरी और नुकसान की जांच।"
        )}
      />

      {/* Quick counts */}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-soil-500">
            Out with Farmers
          </p>
          <p className="mt-1 text-2xl font-bold text-soil-900">{outCount}</p>
        </div>
        <div className="card border-red-200 bg-red-50/50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
            Late Returns
          </p>
          <p className="mt-1 text-2xl font-bold text-red-800">{lateCount}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-dharti-700">
            Ready in Store
          </p>
          <p className="mt-1 text-2xl font-bold text-dharti-800">{availCount}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-2">
        {(
          [
            { id: "out", label: `With Farmers / Late (${outCount})` },
            { id: "available", label: `Available Stock (${availCount})` },
            { id: "returned", label: "Check-In History" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "rounded-xl px-4 py-2 text-xs font-semibold transition",
              tab === t.id
                ? "bg-dharti-800 text-white"
                : "border border-soil-200 bg-white text-soil-700 hover:bg-soil-50"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading small tools..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((tool) => (
            <div key={tool.booking_id} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
                      <Droplets className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-soil-900">{tool.tool_name}</h3>
                      <p className="text-xs text-soil-500">
                        Code {tool.tool_code} • {formatINR(tool.daily_rate_paise)}/day • Deposit {formatINR(tool.deposit_paise)}
                      </p>
                    </div>
                  </div>
                  <Badge
                    className={
                      tool.status === "late"
                        ? "border-red-200 bg-red-100 text-red-800"
                        : tool.status === "checked_out"
                        ? "border-harvest-200 bg-harvest-100 text-harvest-800"
                        : tool.status === "available"
                        ? "border-dharti-200 bg-dharti-100 text-dharti-800"
                        : "border-soil-200 bg-soil-100 text-soil-700"
                    }
                  >
                    {tool.status === "late" && <AlertTriangle className="h-3 w-3" />}
                    {tool.status === "late"
                      ? `${tool.late_days}d Late`
                      : tool.status.replace("_", " ")}
                  </Badge>
                </div>

                {tool.status !== "available" && (
                  <div className="mt-4 space-y-1.5 rounded-xl bg-soil-50 p-3 text-xs text-soil-700">
                    <p>
                      <strong>Farmer:</strong> {tool.farmer_name} ({tool.village}) • {tool.farmer_phone}
                    </p>
                    {tool.checked_out_at && (
                      <p>
                        <strong>Out:</strong> {formatDate(tool.checked_out_at)} • Condition:{" "}
                        <span className="capitalize">{tool.out_condition}</span>
                      </p>
                    )}
                    {tool.status === "returned" && (
                      <div className="mt-2 grid grid-cols-3 gap-2 border-t border-soil-200 pt-2">
                        <div>
                          <span className="text-soil-500">Late fee</span>
                          <p className="font-bold text-soil-900">
                            {formatINR(tool.late_fee_paise ?? 0)}
                          </p>
                        </div>
                        <div>
                          <span className="text-soil-500">Damage</span>
                          <p className="font-bold text-red-700">
                            {formatINR(tool.damage_deduction_paise ?? 0)}
                          </p>
                        </div>
                        <div>
                          <span className="text-soil-500">Refunded</span>
                          <p className="font-bold text-dharti-800">
                            {formatINR(tool.refund_paise ?? 0)}
                          </p>
                        </div>
                      </div>
                    )}
                    {tool.notes && (
                      <p className="mt-1 italic text-soil-600">{tool.notes}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 flex gap-2">
                {tool.status === "available" && (
                  <button
                    type="button"
                    onClick={() => {
                      setCheckOutTarget(tool);
                      setOutForm({
                        farmer_id: farmers[0]?.id ?? 12,
                        days_expected: 1,
                        condition: "good",
                        deposit_rupees: 1000,
                        notes: "",
                      });
                    }}
                    className="btn-primary flex-1 text-xs"
                  >
                    <ArrowUpRight className="h-4 w-4" /> Check Out Tool
                  </button>
                )}

                {(tool.status === "checked_out" || tool.status === "late") && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckInTarget(tool);
                        setInForm({
                          condition: tool.notes?.toLowerCase().includes("crack") ? "damaged" : "good",
                          damage_rupees: tool.notes?.toLowerCase().includes("crack") ? 350 : 0,
                          notes: "",
                        });
                      }}
                      className="btn-primary flex-1 text-xs"
                    >
                      <ArrowDownLeft className="h-4 w-4" /> Check In & Refund
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setToast(`WhatsApp return reminder queued for ${tool.farmer_name} (${tool.farmer_phone})`)
                      }
                      className="btn-secondary text-xs"
                      title="Send Hindi WhatsApp reminder"
                    >
                      <MessageSquare className="h-4 w-4" /> Remind
                    </button>
                  </>
                )}

                {tool.status === "returned" && (
                  <div className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-dharti-50 py-2 text-xs font-semibold text-dharti-800">
                    <CheckCircle2 className="h-4 w-4" /> Settled & Returned
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Check-Out Modal */}
      <Modal
        open={Boolean(checkOutTarget)}
        onClose={() => setCheckOutTarget(null)}
        title={`Check Out — ${checkOutTarget?.tool_name ?? ""}`}
        subtitle="Record condition and deposit before handing over the tool."
      >
        <form onSubmit={handleCheckOut} className="space-y-4">
          <div>
            <label className="label-text">Farmer</label>
            <select
              value={outForm.farmer_id}
              onChange={(e) => setOutForm({ ...outForm, farmer_id: Number(e.target.value) })}
              className="input-field"
            >
              {farmers.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} — {f.village}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Expected Days</label>
              <input
                type="number"
                min={1}
                value={outForm.days_expected}
                onChange={(e) => setOutForm({ ...outForm, days_expected: Number(e.target.value) })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Deposit Taken (₹)</label>
              <input
                type="number"
                min={0}
                value={outForm.deposit_rupees}
                onChange={(e) => setOutForm({ ...outForm, deposit_rupees: Number(e.target.value) })}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Check-Out Condition</label>
            <select
              value={outForm.condition}
              onChange={(e) => setOutForm({ ...outForm, condition: e.target.value as ToolCondition })}
              className="input-field"
            >
              <option value="good">Good working condition</option>
              <option value="minor_wear">Minor wear noted</option>
            </select>
          </div>
          <button type="submit" className="btn-primary w-full">
            Confirm Check-Out
          </button>
        </form>
      </Modal>

      {/* Check-In Modal */}
      <Modal
        open={Boolean(checkInTarget)}
        onClose={() => setCheckInTarget(null)}
        title={`Check In — ${checkInTarget?.tool_name ?? ""}`}
        subtitle={`Deposit held: ${formatINR(checkInTarget?.deposit_paise ?? 0)} • Late days: ${checkInTarget?.late_days ?? 0}`}
      >
        <form onSubmit={handleCheckIn} className="space-y-4">
          <div>
            <label className="label-text">Returned Condition</label>
            <select
              value={inForm.condition}
              onChange={(e) => setInForm({ ...inForm, condition: e.target.value as ToolCondition })}
              className="input-field"
            >
              <option value="good">Good (no damage)</option>
              <option value="minor_wear">Minor wear</option>
              <option value="damaged">Damaged (e.g., cracked tank)</option>
            </select>
          </div>
          <div>
            <label className="label-text">Damage Deduction (₹)</label>
            <input
              type="number"
              min={0}
              value={inForm.damage_rupees}
              onChange={(e) => setInForm({ ...inForm, damage_rupees: Number(e.target.value) })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Inspection Notes</label>
            <input
              value={inForm.notes}
              onChange={(e) => setInForm({ ...inForm, notes: e.target.value })}
              placeholder="e.g., Cracked tank, nozzle okay"
              className="input-field"
            />
          </div>
          <p className="rounded-xl bg-soil-50 px-3 py-2 text-xs text-soil-600">
            Final late fee, damage deduction, and net refund from the ₹1,000 deposit are computed by the backend upon submission.
          </p>
          <button type="submit" className="btn-primary w-full">
            Complete Check-In & Calculate Refund
          </button>
        </form>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

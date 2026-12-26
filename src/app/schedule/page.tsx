"use client";

import React, { useEffect, useState } from "react";
import { ArrowUp, Navigation, ShieldAlert, Users, Wrench } from "lucide-react";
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
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import {
  BOOKING_STATUS_META,
  cn,
  formatINR,
  formatTime,
  SERVICE_META,
} from "@/lib/format";
import type { ScheduleItem, ScheduleResponse } from "@/lib/types";

const HOURS = [6, 8, 10, 12, 14, 16, 18, 20];

export default function SchedulePage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [priorityTarget, setPriorityTarget] = useState<ScheduleItem | null>(null);
  const [reason, setReason] = useState("");
  const [newPos, setNewPos] = useState(1);

  const load = async (d: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSchedule(d);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load schedule");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(date);
  }, [date]);

  const handlePrioritySave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priorityTarget || !reason.trim()) return;
    try {
      await api.patchBooking(priorityTarget.booking_id, {
        queue_position: newPos,
        priority_reason: reason.trim(),
      });
      setToast(`Queue updated with logged reason for #${priorityTarget.booking_id}`);
      setPriorityTarget(null);
      setReason("");
      await load(date);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Update failed");
    }
  };

  const canReorder = user?.role === "manager" || user?.role === "staff";
  const isOperator = user?.role === "operator";
  const visibleQueue =
    data && isOperator
      ? data.queue.filter((item) => item.operator_name === user?.name)
      : data?.queue ?? [];

  return (
    <AppShell allowedRoles={["manager", "staff", "operator"]}>
      <PageHeader
        title={t("Schedule & Fair Queue", "शेड्यूल और कतार")}
        hindiSubtitle={user?.role === "operator" ? "आज का शेड्यूल और गांव आने-जाने का समय" : undefined}
        subtitle={t(
          "See at a glance which machine and operator is free, including drive time between villages.",
          "एक नज़र में देखें कौन-सी मशीन और ऑपरेटर खाली हैं (गांवों के समय सहित)।"
        )}
        action={
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input-field w-auto"
          />
        }
      />

      {loading ? (
        <LoadingState label="Loading machine schedule..." />
      ) : error || !data ? (
        <ErrorState message={error || "No schedule"} onRetry={() => load(date)} />
      ) : (
        <div className="space-y-6">
          {/* Machine Timeline */}
          <div className="card overflow-hidden p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-soil-900">
                  Machine Availability Timeline (6 AM – 8 PM)
                </h2>
                <p className="text-xs text-soil-500">
                  Amber blocks show village travel time; red blocks show maintenance.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 rounded-full bg-dharti-100 px-2.5 py-0.5 text-dharti-800">
                  ● Field Job
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-harvest-100 px-2.5 py-0.5 text-harvest-800">
                  ● Travel Time
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-red-800">
                  ● Maintenance
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                {/* Time header */}
                <div className="mb-2 grid grid-cols-12 items-center text-[11px] font-semibold text-soil-500">
                  <div className="col-span-3 pr-3">Machine</div>
                  <div className="col-span-9 flex justify-between px-1">
                    {HOURS.map((h) => (
                      <span key={h}>{h > 12 ? `${h - 12} PM` : h === 12 ? "12 PM" : `${h} AM`}</span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  {data.resources.map((res) => (
                    <div
                      key={res.resource_id}
                      className="grid grid-cols-12 items-center rounded-xl border border-soil-100 bg-soil-50/50 py-2"
                    >
                      <div className="col-span-3 px-3">
                        <p className="text-sm font-bold text-soil-900">{res.resource_name}</p>
                        <p className="text-[11px] capitalize text-soil-500">
                          {res.status.replace("_", " ")}
                        </p>
                      </div>
                      <div className="relative col-span-9 mr-2 h-9 rounded-lg bg-white ring-1 ring-soil-200/80">
                        {res.slots.length === 0 && (
                          <span className="absolute inset-0 flex items-center justify-center text-[11px] font-medium text-dharti-700">
                            Free all day
                          </span>
                        )}
                        {res.slots.map((slot, i) => {
                          const leftPct = ((slot.start_hour - 6) / 14) * 100;
                          const widthPct = ((slot.end_hour - slot.start_hour) / 14) * 100;
                          return (
                            <div
                              key={i}
                              title={`${slot.label}${slot.village ? ` (${slot.village})` : ""}`}
                              style={{ left: `${Math.max(0, leftPct)}%`, width: `${Math.min(100 - leftPct, Math.max(4, widthPct))}%` }}
                              className={cn(
                                "absolute top-1 bottom-1 flex items-center overflow-hidden rounded-md px-2 text-[10px] font-bold shadow-sm",
                                slot.kind === "job"
                                  ? "bg-dharti-800 text-white"
                                  : slot.kind === "travel"
                                  ? "bg-harvest-300 text-harvest-900"
                                  : "bg-red-600 text-white"
                              )}
                            >
                              <span className="truncate">{slot.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Fair Queue + Operator Status */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="card p-5 lg:col-span-8">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-soil-900">
                    Fair Booking Queue Order
                  </h2>
                  <p className="text-xs text-soil-500">
                    Every priority jump requires a written reason visible to everyone.
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                {visibleQueue.map((item) => (
                  <div
                    key={item.booking_id}
                    className="flex flex-col gap-3 rounded-xl border border-soil-200/80 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-soil-900 text-sm font-bold text-white">
                        #{item.queue_position}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-soil-900">{item.farmer_name}</p>
                          <Badge className={SERVICE_META[item.service].color}>
                            {SERVICE_META[item.service].shortLabel}
                          </Badge>
                          <Badge className={BOOKING_STATUS_META[item.status].className}>
                            {BOOKING_STATUS_META[item.status].label}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-soil-600">
                          {item.village} • {item.field_label} ({item.area_acres} ac) •{" "}
                          {formatTime(item.start_at)} – {formatTime(item.end_at)}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-soil-500">
                          <span>{item.resources.join(" + ")}</span>
                          <span>• Op: {item.operator_name}</span>
                          <span className="inline-flex items-center gap-0.5 text-harvest-700">
                            <Navigation className="h-3 w-3" /> {item.travel_min}m drive
                          </span>
                        </p>
                        {item.priority_note && (
                          <p className="mt-2 inline-flex items-center gap-1 rounded-lg bg-harvest-50 px-2.5 py-1 text-[11px] font-medium text-harvest-800">
                            <ShieldAlert className="h-3.5 w-3.5" /> Priority reason: {item.priority_note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {!isOperator && (
                        <div className="text-right">
                          <p className="text-sm font-bold text-dharti-800">
                            {formatINR(item.estimate_paise)}
                          </p>
                          {item.is_group && (
                            <p className="text-[10px] font-semibold text-harvest-700">Group rate</p>
                          )}
                        </div>
                      )}
                      {canReorder && (
                        <button
                          type="button"
                          onClick={() => {
                            setPriorityTarget(item);
                            setNewPos(Math.max(1, item.queue_position - 1));
                            setReason("");
                          }}
                          className="btn-secondary px-3 py-2 text-xs"
                        >
                          <ArrowUp className="h-3.5 w-3.5" /> Move
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card p-5 lg:col-span-4">
              <div className="mb-3 flex items-center gap-2">
                <Users className="h-4.5 w-4.5 text-dharti-800" />
                <h2 className="text-base font-bold text-soil-900">Operators Today</h2>
              </div>
              <div className="space-y-2.5">
                {data.operators.map((op) => (
                  <div
                    key={op.id}
                    className="flex items-center justify-between rounded-xl border border-soil-100 bg-soil-50/70 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-soil-900">{op.name}</p>
                      <p className="text-xs text-soil-500">
                        {op.current_village} • {op.jobs_today} job{op.jobs_today !== 1 ? "s" : ""}
                      </p>
                    </div>
                    <Badge
                      className={
                        op.status === "free"
                          ? "border-dharti-200 bg-dharti-100 text-dharti-800"
                          : op.status === "on_job"
                          ? "border-sky-200 bg-sky-100 text-sky-800"
                          : "border-red-200 bg-red-100 text-red-800"
                      }
                    >
                      {op.status.replace("_", " ")}
                    </Badge>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <p className="inline-flex items-center gap-1 font-bold">
                  <Wrench className="h-3.5 w-3.5" /> Harvester 1 Offline
                </p>
                <p className="mt-0.5">Belt snapped — 3 farmers waiting in queue notified.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Priority Override Modal */}
      <Modal
        open={Boolean(priorityTarget)}
        onClose={() => setPriorityTarget(null)}
        title="Change Queue Priority"
        subtitle={`Booking #${priorityTarget?.booking_id} — ${priorityTarget?.farmer_name}`}
      >
        <form onSubmit={handlePrioritySave} className="space-y-4">
          <div>
            <label className="label-text">New Queue Position</label>
            <input
              type="number"
              min={1}
              max={data?.queue.length ?? 5}
              value={newPos}
              onChange={(e) => setNewPos(Number(e.target.value))}
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="label-text">Mandatory Reason (Audit Logged)</label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Rain forecast in Sanwer tomorrow — farmer's soybean sowing window closes tonight."
              className="input-field"
            />
            <p className="mt-1 text-xs text-soil-500">
              No silent queue jumping allowed — reason is visible to all office staff.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPriorityTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-harvest">
              Save Queue Change
            </button>
          </div>
        </form>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

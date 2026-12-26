"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Navigation,
  Sparkles,
  Tractor,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, ErrorState, LoadingState, PageHeader, Toast } from "@/components/ui";
import { api, ApiError, USE_MOCK } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { cn, formatINR, formatTime, SERVICE_META } from "@/lib/format";
import type {
  AvailabilitySlot,
  BookingConflictError,
  BookingResponse,
  Farmer,
  ServiceCode,
} from "@/lib/types";

const SERVICES: ServiceCode[] = [
  "rotavator",
  "seed_drill",
  "harvester",
  "small_tool",
  "straw_reaper",
];

function BookingsContent() {
  const { t } = useLanguage();
  const params = useSearchParams();
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [farmerId, setFarmerId] = useState<number>(0);
  const [fieldId, setFieldId] = useState<number>(0);
  const [service, setService] = useState<ServiceCode>("seed_drill");
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  const [hours, setHours] = useState(3);

  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [simulateConflict, setSimulateConflict] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState<BookingConflictError | null>(null);
  const [confirmed, setConfirmed] = useState<BookingResponse | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await api.getFarmers();
        setFarmers(list);
        const paramFarmer = Number(params.get("farmer_id"));
        const initial = list.find((f) => f.id === paramFarmer) ?? list[0];
        if (initial) {
          setFarmerId(initial.id);
          setFieldId(initial.fields[0]?.id ?? 0);
        }
        const paramService = params.get("service") as ServiceCode | null;
        if (paramService && SERVICES.includes(paramService)) {
          setService(paramService);
        }
        const paramDate = params.get("date");
        if (paramDate) setDate(paramDate);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load farmers");
      } finally {
        setLoading(false);
      }
    })();
  }, [params]);

  const selectedFarmer = farmers.find((f) => f.id === farmerId);
  const selectedField = selectedFarmer?.fields.find((fl) => fl.id === fieldId);

  const checkSlots = async () => {
    if (!selectedFarmer) return;
    if (service !== "small_tool" && !selectedField) return;
    setSlotsLoading(true);
    setConflict(null);
    setSelectedSlot("");
    try {
      const res = await api.getAvailability({
        service,
        date,
        village_id: selectedField?.village_id ?? selectedFarmer.village_id,
        field_id: selectedField?.id,
        hours,
        days: service === "small_tool" ? Math.max(1, Math.round(hours)) : undefined,
        tool_kind: service === "small_tool" ? "sprayer" : undefined,
      });
      setSlots(res.slots);
      if (res.slots[0]) setSelectedSlot(res.slots[0].start_at);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Could not check availability");
    } finally {
      setSlotsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedField) {
      checkSlots();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmerId, fieldId, service, date, hours]);

  const submitBooking = async (overrideStartAt?: string, skipConflictDemo = false) => {
    if (!selectedFarmer || !selectedField) return;
    const startAt = overrideStartAt || selectedSlot;
    if (!startAt) return;
    setSubmitting(true);
    setConflict(null);
    try {
      const payload =
        service === "small_tool"
          ? {
              farmer_id: selectedFarmer.id,
              service,
              start_at: startAt,
              days: Math.max(1, Math.round(hours)),
              tool_kind: "sprayer" as const,
              simulate_conflict: USE_MOCK && simulateConflict && !skipConflictDemo,
            }
          : {
              farmer_id: selectedFarmer.id,
              field_id: selectedField.id,
              service,
              start_at: startAt,
              hours: service === "rotavator" ? hours : undefined,
              simulate_conflict: USE_MOCK && simulateConflict && !skipConflictDemo,
            };
      const res = await api.createBooking(payload as Parameters<typeof api.createBooking>[0]);
      setConfirmed({
        ...res,
        farmer_name: res.farmer_name ?? selectedFarmer.name,
        field_label: res.field_label ?? selectedField.label,
        village: res.village ?? selectedField.village ?? selectedFarmer.village,
      });
      setToast(`Booking #${res.id} confirmed — Hindi WhatsApp message queued!`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.data) {
        setConflict(e.data as BookingConflictError);
      } else {
        setToast(e instanceof Error ? e.message : "Booking failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell allowedRoles={["manager", "staff"]}>
      <PageHeader
        title={t("New Booking", "नई बुकिंग")}
        subtitle={t(
          "Check free slots with travel time between villages. Backend blocks double-bookings automatically.",
          "गांवों के बीच समय के साथ खाली स्लॉट देखें। डबल-बुकिंग अपने आप रुकती है।"
        )}
      />

      {loading ? (
        <LoadingState label="Loading farmers & services..." />
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Booking Form */}
          <div className="card space-y-5 p-6 lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">1. Choose Farmer</label>
                <select
                  value={farmerId}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setFarmerId(nextId);
                    const f = farmers.find((x) => x.id === nextId);
                    setFieldId(f?.fields[0]?.id ?? 0);
                    setConfirmed(null);
                  }}
                  className="input-field"
                >
                  {farmers.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} — {f.village}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">2. Saved Field (in acres)</label>
                <select
                  value={fieldId}
                  onChange={(e) => {
                    setFieldId(Number(e.target.value));
                    setConfirmed(null);
                  }}
                  className="input-field"
                  disabled={!selectedFarmer || selectedFarmer.fields.length === 0}
                >
                  {selectedFarmer?.fields.map((fl) => (
                    <option key={fl.id} value={fl.id}>
                      {fl.label} ({fl.area_acres} ac • {fl.crop})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="label-text">3. Service (Prices set by backend • No GST)</label>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {SERVICES.map((code) => {
                  const meta = SERVICE_META[code];
                  const active = service === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setService(code);
                        setConfirmed(null);
                      }}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        active
                          ? "border-dharti-800 bg-dharti-50 ring-2 ring-dharti-800/15"
                          : "border-soil-200 bg-white hover:border-soil-300"
                      )}
                    >
                      <p className="text-sm font-bold text-soil-900">{meta.label}</p>
                      <p className="font-hindi text-xs text-soil-500">{meta.labelHi}</p>
                      <p className="mt-1 text-xs font-semibold text-dharti-800">
                        {meta.rateLabel}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">4. Preferred Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setConfirmed(null);
                  }}
                  className="input-field"
                />
              </div>
              {service === "rotavator" && (
                <div>
                  <label className="label-text">Estimated Hours</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value) || 3)}
                    className="input-field"
                  />
                </div>
              )}
            </div>

            {/* Free slots */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="label-text mb-0">5. Available Slots (GET /availability)</label>
                <button
                  type="button"
                  onClick={checkSlots}
                  className="text-xs font-semibold text-dharti-800 hover:underline"
                >
                  Refresh slots
                </button>
              </div>
              {slotsLoading ? (
                <p className="rounded-xl bg-soil-50 px-4 py-6 text-center text-sm text-soil-500">
                  Checking tractors, implements, operators & travel time...
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {slots.map((slot) => {
                    const active = selectedSlot === slot.start_at;
                    return (
                      <button
                        key={slot.start_at}
                        type="button"
                        onClick={() => {
                          setSelectedSlot(slot.start_at);
                          setConflict(null);
                        }}
                        className={cn(
                          "rounded-xl border p-3 text-left transition",
                          active
                            ? "border-dharti-800 bg-dharti-800 text-white"
                            : "border-soil-200 bg-soil-50/70 text-soil-900 hover:border-dharti-600"
                        )}
                      >
                        <div className="flex items-center justify-between text-sm font-bold">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" />
                            {formatTime(slot.start_at)} – {formatTime(slot.end_at)}
                          </span>
                        </div>
                        {slot.travel_min !== undefined && (
                          <p
                            className={cn(
                              "mt-1 inline-flex items-center gap-1 text-[11px]",
                              active ? "text-dharti-200" : "text-soil-500"
                            )}
                          >
                            <Navigation className="h-3 w-3" /> +{slot.travel_min} min drive time included
                          </p>
                        )}
                        {slot.resources_preview && (
                          <p
                            className={cn(
                              "mt-1 text-[11px]",
                              active ? "text-harvest-200" : "text-soil-600"
                            )}
                          >
                            {slot.resources_preview.join(" • ")}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {USE_MOCK && (
              <label className="flex items-center gap-2 rounded-xl border border-harvest-200 bg-harvest-50 px-3.5 py-2.5 text-xs font-medium text-harvest-900">
                <input
                  type="checkbox"
                  checked={simulateConflict}
                  onChange={(e) => setSimulateConflict(e.target.checked)}
                  className="h-4 w-4 rounded border-harvest-400 text-harvest-700"
                />
                <span>
                  <Sparkles className="mr-1 inline h-3.5 w-3.5" />
                  Demo helper: simulate 409 double-booking conflict response
                </span>
              </label>
            )}

            {/* 409 Conflict Banner */}
            {conflict && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  <div className="flex-1">
                    <p className="text-sm font-bold text-red-900">
                      Slot already taken (HTTP 409 — double booking blocked)
                    </p>
                    <p className="mt-1 text-sm text-red-700">{conflict.message}</p>
                    <p className="mt-1 text-xs font-medium text-red-800">
                      Next free slot suggested by backend:{" "}
                      <strong>{formatTime(conflict.next_free)}</strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => submitBooking(conflict.next_free, true)}
                      disabled={submitting}
                      className="btn-harvest mt-3 text-xs"
                    >
                      Book Next Free Slot ({formatTime(conflict.next_free)})
                    </button>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => submitBooking()}
              disabled={submitting || !selectedSlot || !selectedField}
              className="btn-primary w-full py-3 text-base"
            >
              <Tractor className="h-5 w-5" />
              {submitting ? "Confirming with backend..." : "Confirm Booking"}
            </button>
          </div>

          {/* Right Summary / Confirmation Panel */}
          <div className="space-y-4 lg:col-span-5">
            {confirmed ? (
              <div className="card border-dharti-300 bg-dharti-50/70 p-6">
                <div className="flex items-center gap-2 text-dharti-800">
                  <CheckCircle2 className="h-6 w-6" />
                  <h2 className="text-lg font-bold">Booking #{confirmed.id} Confirmed</h2>
                </div>
                <div className="mt-4 space-y-2 text-sm text-soil-800">
                  <div className="flex justify-between">
                    <span className="text-soil-500">Farmer</span>
                    <span className="font-semibold">{confirmed.farmer_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-soil-500">Field</span>
                    <span className="font-semibold">
                      {confirmed.field_label} ({confirmed.village})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-soil-500">Start Time</span>
                    <span className="font-semibold">{formatTime(confirmed.start_at)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-soil-500">Assigned</span>
                    <span className="font-semibold">{confirmed.resources.join(", ")}</span>
                  </div>
                  <div className="flex justify-between border-t border-dharti-200 pt-2">
                    <span className="font-semibold text-soil-700">Backend Estimate (No GST)</span>
                    <span className="text-lg font-bold text-dharti-900">
                      {formatINR(confirmed.estimate_paise)}
                    </span>
                  </div>
                </div>

                {confirmed.allocation_reasons && confirmed.allocation_reasons.length > 0 && (
                  <div className="mt-4 rounded-xl border border-dharti-200 bg-white p-3.5">
                    <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-dharti-800">
                      <Sparkles className="h-3.5 w-3.5" /> Best-Fit Fleet Allocation
                    </p>
                    <div className="space-y-2">
                      {confirmed.allocation_reasons.map((item) => (
                        <div
                          key={`${item.kind}-${item.resource_name}`}
                          className="rounded-lg border border-soil-100 bg-soil-50/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-soil-900">
                              {item.resource_name}
                            </span>
                            <span className="rounded-full bg-dharti-100 px-2 py-0.5 text-[10px] font-semibold text-dharti-800">
                              {item.candidates_considered > 1
                                ? `Best of ${item.candidates_considered} free`
                                : "1 free"}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-soil-600">{item.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {confirmed.hindi_confirmation && (
                  <div className="mt-5 rounded-xl border border-dharti-200 bg-white p-4">
                    <p className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-dharti-800">
                      <MessageSquare className="h-3.5 w-3.5" /> Hindi WhatsApp Confirmation Sent
                    </p>
                    <p className="font-hindi text-sm leading-relaxed text-soil-800">
                      {confirmed.hindi_confirmation}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="card p-6">
                <h2 className="text-base font-bold text-soil-900">Booking Rules</h2>
                <ul className="mt-3 space-y-2.5 text-sm text-soil-600">
                  <li>• Prices and slot availability come directly from the FastAPI backend.</li>
                  <li>• Farmer groups (e.g., Kampel Samuh) automatically receive their agreed rate.</li>
                  <li>• Travel time between Indore villages is added before every slot.</li>
                  <li>• Every confirmed booking triggers a simple Hindi message on WhatsApp.</li>
                </ul>
                {selectedFarmer?.is_group && (
                  <div className="mt-4 rounded-xl border border-harvest-200 bg-harvest-50 p-3 text-xs font-medium text-harvest-800">
                    Group Account Selected: {selectedFarmer.agreed_discount_note}
                  </div>
                )}
              </div>
            )}

            <div className="card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-soil-500">
                Service Rate Card (No GST)
              </p>
              <div className="mt-3 space-y-2 text-xs">
                {SERVICES.map((c) => (
                  <div key={c} className="flex items-center justify-between">
                    <span className="font-medium text-soil-800">{SERVICE_META[c].label}</span>
                    <Badge className={SERVICE_META[c].color}>{SERVICE_META[c].rateLabel}</Badge>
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

export default function BookingsPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading booking screen..." />}>
      <BookingsContent />
    </Suspense>
  );
}

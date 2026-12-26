"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Fuel,
  MapPin,
  Play,
  ReceiptIndianRupee,
  RefreshCw,
  WifiOff,
  Wrench,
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
import {
  enqueueOfflineEntry,
  getOfflineQueue,
  removeOfflineEntry,
  type OfflineEntry,
} from "@/lib/offline-queue";
import { cn, formatINR, formatTime, SERVICE_META } from "@/lib/format";
import type { Bill, JobRecord, Resource } from "@/lib/types";

export default function OperatorPage() {
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [startTarget, setStartTarget] = useState<JobRecord | null>(null);
  const [startMeter, setStartMeter] = useState("");
  const [startGps, setStartGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<"idle" | "locating" | "ready" | "error">("idle");
  const [sharingLocId, setSharingLocId] = useState<number | null>(null);

  const [completeTarget, setCompleteTarget] = useState<JobRecord | null>(null);
  const [endMeter, setEndMeter] = useState("");
  const [acresCovered, setAcresCovered] = useState("");
  const [stuckMinutes, setStuckMinutes] = useState("0");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string>("");

  const [confirmTarget, setConfirmTarget] = useState<JobRecord | null>(null);
  const [farmerAgreed, setFarmerAgreed] = useState(false);
  const [createdBill, setCreatedBill] = useState<Bill | null>(null);

  const [dieselOpen, setDieselOpen] = useState(false);
  const [dieselForm, setDieselForm] = useState({ resource_id: 1, booking_id: 0, liters: "", cost_rupees: "", note: "" });

  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [breakdownForm, setBreakdownForm] = useState({
    resource_id: 1,
    booking_id: 0,
    severity: "critical" as "low" | "medium" | "critical",
    issue: "",
  });

  // Offline-first outbox state (weak village network support)
  const [isOffline, setIsOffline] = useState(false);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineEntry[]>([]);
  const [syncing, setSyncing] = useState(false);

  const effectiveOffline = isOffline || simulateOffline;

  const refreshQueue = () => setOfflineQueue(getOfflineQueue());

  const syncOfflineQueue = async () => {
    const queue = getOfflineQueue();
    if (!queue.length || effectiveOffline) return;
    setSyncing(true);
    try {
      for (const item of queue) {
        if (item.kind === "start_job" && item.bookingId) {
          await api.startJob(Number(item.bookingId), item.payload as unknown as { start_meter: number });
        } else if (item.kind === "complete_job" && item.bookingId) {
          await api.completeJob(Number(item.bookingId), item.payload as unknown as {
            end_meter: number;
            acres_covered: number;
            stuck_minutes: number;
          });
        } else if (item.kind === "diesel") {
          await api.logDiesel(item.payload as unknown as { resource_id: number; liters: number });
        } else if (item.kind === "breakdown") {
          await api.reportBreakdown(item.payload as unknown as {
            resource_id: number;
            severity: "low" | "medium" | "critical";
            issue: string;
          });
        }
        removeOfflineEntry(item.id);
      }
      refreshQueue();
      setToast(`${queue.length} offline entr${queue.length > 1 ? "ies" : "y"} synced!`);
      await load();
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    setIsOffline(typeof navigator !== "undefined" ? !navigator.onLine : false);
    refreshQueue();
    const goOffline = () => setIsOffline(true);
    const goOnline = () => {
      setIsOffline(false);
      syncOfflineQueue();
    };
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [jList, rList] = await Promise.all([api.getOperatorJobs(), api.getResources()]);
      setJobs(jList);
      setResources(rList);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load today's jobs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const captureGps = (): Promise<{ lat: number; lng: number }> =>
    new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        reject(new Error("GPS not available on this device"));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          }),
        (err) => reject(new Error(err.message || "Location permission denied")),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
      );
    });

  const handleSharePreStartLocation = async (job: JobRecord) => {
    setSharingLocId(job.booking_id);
    try {
      const coords = await captureGps();
      const res = await api.shareJobLocation(job.booking_id, {
        lat: coords.lat,
        lng: coords.lng,
        stage: "arriving",
      });
      const distText =
        res.distance_km !== null && res.distance_km !== undefined
          ? ` (${res.distance_km} km from ${job.village})`
          : "";
      setToast(`लोकेशन मालिक को भेज दी गई${distText}`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not share location");
    } finally {
      setSharingLocId(null);
    }
  };

  const handleStartJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startTarget) return;
    if (effectiveOffline) {
      enqueueOfflineEntry({
        kind: "start_job",
        bookingId: startTarget.booking_id,
        label: `Start #${startTarget.booking_id} (${startMeter})`,
        payload: { start_meter: Number(startMeter), lat: startGps?.lat, lng: startGps?.lng },
      });
      refreshQueue();
      setStartTarget(null);
      setStartMeter("");
      setStartGps(null);
      setToast("नेटवर्क कमज़ोर — फोन में सेव हुआ, ऑनलाइन होने पर भेजा जाएगा");
      return;
    }
    try {
      let coords = startGps;
      if (!coords) {
        coords = await captureGps().catch(() => null);
      }
      await api.startJob(startTarget.booking_id, {
        start_meter: Number(startMeter),
        lat: coords?.lat,
        lng: coords?.lng,
      });
      setStartTarget(null);
      setStartMeter("");
      setStartGps(null);
      setToast(
        coords
          ? "काम शुरू व GPS लोकेशन दर्ज हो गई (Job started + GPS saved)"
          : "काम शुरू दर्ज हो गया (Job started & meter saved)"
      );
      await load();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not start job");
    }
  };

  const handleCompleteJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    if (effectiveOffline) {
      enqueueOfflineEntry({
        kind: "complete_job",
        bookingId: completeTarget.booking_id,
        label: `Complete #${completeTarget.booking_id} (${acresCovered} ac)`,
        payload: {
          end_meter: Number(endMeter),
          acres_covered: Number(acresCovered),
          stuck_minutes: Number(stuckMinutes) || 0,
        },
      });
      refreshQueue();
      setCompleteTarget(null);
      setEndMeter("");
      setAcresCovered("");
      setStuckMinutes("0");
      setPhotoPreview(null);
      setPhotoName("");
      setToast("नेटवर्क कमज़ोर — काम फोन में सेव हुआ, सिंक बाकी है");
      return;
    }
    await api.completeJob(completeTarget.booking_id, {
      end_meter: Number(endMeter),
      acres_covered: Number(acresCovered),
      stuck_minutes: Number(stuckMinutes) || 0,
      photo_name: photoName,
      photo_preview_url: photoPreview || "field-photo",
    });
    setCompleteTarget(null);
    setEndMeter("");
    setAcresCovered("");
    setStuckMinutes("0");
    setPhotoPreview(null);
    setPhotoName("");
    setToast("काम पूरा हुआ — अब किसान से पुष्टि करवाएं");
    await load();
  };

  const handleConfirmJob = async () => {
    if (!confirmTarget || !farmerAgreed) return;
    const res = await api.confirmJob(confirmTarget.booking_id);
    setCreatedBill(res.bill);
    setConfirmTarget(null);
    setFarmerAgreed(false);
    setToast(`पुष्टि पूरी हुई! बिल #${res.bill.id} तैयार (${formatINR(res.bill.total_paise)})`);
    await load();
  };

  const handleDieselSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      resource_id: Number(dieselForm.resource_id),
      booking_id: dieselForm.booking_id ? Number(dieselForm.booking_id) : undefined,
      liters: Number(dieselForm.liters),
      cost_paise: dieselForm.cost_rupees ? Math.round(Number(dieselForm.cost_rupees) * 100) : undefined,
      note: dieselForm.note,
    };
    if (effectiveOffline) {
      enqueueOfflineEntry({
        kind: "diesel",
        label: `Diesel ${payload.liters}L`,
        payload,
      });
      refreshQueue();
      setDieselOpen(false);
      setDieselForm({ resource_id: 1, booking_id: 0, liters: "", cost_rupees: "", note: "" });
      setToast("डीज़ल एंट्री फोन में सेव हुई (Offline queued)");
      return;
    }
    await api.logDiesel(payload);
    setDieselOpen(false);
    setDieselForm({ resource_id: 1, booking_id: 0, liters: "", cost_rupees: "", note: "" });
    setToast("डीज़ल एंट्री सेव हो गई (Diesel fill logged)");
    await load();
  };

  const handleBreakdownSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.reportBreakdown({
      resource_id: Number(breakdownForm.resource_id),
      booking_id: breakdownForm.booking_id ? Number(breakdownForm.booking_id) : undefined,
      severity: breakdownForm.severity,
      issue: breakdownForm.issue,
    });
    setBreakdownOpen(false);
    setBreakdownForm({ resource_id: 1, booking_id: 0, severity: "critical", issue: "" });
    setToast("खराबी की सूचना मैकेनिक और ऑफिस को भेज दी गई!");
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <AppShell allowedRoles={["operator", "manager"]}>
      <PageHeader
        title="My Field Jobs"
        hindiSubtitle="आज के काम • बड़े बटन — फ़ोन के लिए आसान"
        subtitle="Record start & end hour meter, acres, stuck time, photo, farmer confirmation, diesel & breakdowns."
        action={
          <>
            <button
              type="button"
              onClick={() => setDieselOpen(true)}
              className="btn-secondary min-h-[48px] text-sm"
            >
              <Fuel className="h-4.5 w-4.5 text-harvest-600" />
              <span className="font-hindi">डीज़ल भरें</span> (Diesel)
            </button>
            <button
              type="button"
              onClick={() => setBreakdownOpen(true)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-800"
            >
              <AlertTriangle className="h-4.5 w-4.5" />
              <span className="font-hindi">खराबी बताएं</span>
            </button>
          </>
        }
      />

      {/* Offline-First Queue Bar */}
      <div
        className={cn(
          "mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs",
          effectiveOffline
            ? "border-harvest-300 bg-harvest-50 text-harvest-900"
            : "border-soil-200 bg-white text-soil-700"
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <WifiOff className={cn("h-4 w-4", effectiveOffline ? "text-harvest-700" : "text-soil-400")} />
          <span className="font-semibold">
            {effectiveOffline
              ? "Offline mode — entries save on phone and send later"
              : "Online — weak network entries queue automatically"}
          </span>
          {offlineQueue.length > 0 && (
            <Badge className="border-harvest-300 bg-harvest-100 text-harvest-900">
              {offlineQueue.length} pending sync
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
            <input
              type="checkbox"
              checked={simulateOffline}
              onChange={(e) => setSimulateOffline(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-soil-300 text-harvest-700"
            />
            Simulate weak network
          </label>
          {offlineQueue.length > 0 && !effectiveOffline && (
            <button
              type="button"
              disabled={syncing}
              onClick={syncOfflineQueue}
              className="btn-primary px-3 py-1.5 text-xs"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
              Sync Now
            </button>
          )}
        </div>
      </div>

      {createdBill && (
        <div className="mb-5 rounded-2xl border border-dharti-300 bg-dharti-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 font-hindi text-sm font-bold text-dharti-900">
                <ReceiptIndianRupee className="h-4.5 w-4.5" /> नया बिल बन गया (#{createdBill.id}) — {createdBill.farmer}
              </p>
              <p className="mt-0.5 text-xs text-dharti-800">
                No GST • Amount calculated by backend: <strong>{formatINR(createdBill.total_paise)}</strong>
              </p>
            </div>
            <button type="button" onClick={() => setCreatedBill(null)} className="btn-secondary text-xs">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState label="आज के काम लोड हो रहे हैं..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {jobs.map((job) => (
            <div key={job.booking_id} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-soil-900">{job.farmer_name}</h2>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-medium text-soil-600">
                      <MapPin className="h-4 w-4 text-dharti-700" />
                      <span className="font-hindi">{job.village_hi}</span> ({job.village}) • {job.field_label}
                    </p>
                  </div>
                  <Badge
                    className={cn(
                      "shrink-0",
                      job.status === "completed"
                        ? "border-dharti-200 bg-dharti-100 text-dharti-800"
                        : job.status === "awaiting_confirm"
                        ? "border-harvest-200 bg-harvest-100 text-harvest-800"
                        : job.status === "in_progress"
                        ? "border-sky-200 bg-sky-100 text-sky-800"
                        : "border-soil-200 bg-soil-100 text-soil-700"
                    )}
                  >
                    {job.status === "confirmed"
                      ? "शुरू बाकी"
                      : job.status === "in_progress"
                      ? "काम चालू"
                      : job.status === "awaiting_confirm"
                      ? "पुष्टि बाकी"
                      : "पूरा हुआ"}
                  </Badge>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl bg-soil-50 p-3 text-xs">
                  <div>
                    <p className="text-soil-500 font-hindi">मशीन / सेवा</p>
                    <p className="font-bold text-soil-900">{SERVICE_META[job.service].labelHi}</p>
                  </div>
                  <div>
                    <p className="text-soil-500 font-hindi">समय / एकड़</p>
                    <p className="font-bold text-soil-900">
                      {formatTime(job.scheduled_at)} • {job.area_acres} एकड़
                    </p>
                  </div>
                  <div>
                    <p className="text-soil-500 font-hindi">ट्रैक्टर</p>
                    <p className="font-semibold text-soil-800">{job.tractor_name}</p>
                  </div>
                  <div>
                    <p className="text-soil-500 font-hindi">डीज़ल दर्ज</p>
                    <p className="font-semibold text-soil-800">{job.diesel_liters ?? 0} लीटर</p>
                  </div>
                </div>

                {(job.start_meter !== undefined || job.end_meter !== undefined) && (
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-soil-700">
                    {job.start_meter !== undefined && (
                      <span>
                        <strong className="font-hindi">शुरू मीटर:</strong> {job.start_meter}
                      </span>
                    )}
                    {job.end_meter !== undefined && (
                      <span>
                        <strong className="font-hindi">बंद मीटर:</strong> {job.end_meter}
                      </span>
                    )}
                    {job.acres_covered !== undefined && (
                      <span>
                        <strong className="font-hindi">कुल एकड़:</strong> {job.acres_covered}
                      </span>
                    )}
                    {job.stuck_minutes ? (
                      <span className="font-semibold text-harvest-700">
                        <strong className="font-hindi">फंसे:</strong> {job.stuck_minutes} मिनट
                      </span>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Big touch-friendly action buttons */}
              <div className="mt-5 space-y-2">
                {job.status === "confirmed" && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={sharingLocId === job.booking_id}
                      onClick={() => handleSharePreStartLocation(job)}
                      className="btn-secondary min-h-[48px] w-full text-sm font-semibold"
                    >
                      <MapPin className="h-4 w-4 text-dharti-700" />
                      {sharingLocId === job.booking_id ? (
                        <span>GPS लोकेशन ली जा रही है...</span>
                      ) : (
                        <>
                          <span className="font-hindi">खेत पहुँचने की लोकेशन भेजें</span> (Share Location)
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStartTarget(job);
                        setStartMeter("");
                        setStartGps(null);
                        setGpsStatus("locating");
                        captureGps()
                          .then((c) => {
                            setStartGps(c);
                            setGpsStatus("ready");
                          })
                          .catch(() => setGpsStatus("error"));
                      }}
                      className="btn-primary min-h-[52px] w-full text-base"
                    >
                      <Play className="h-5 w-5" />
                      <span className="font-hindi">काम शुरू करें</span> (Start Job + GPS)
                    </button>
                  </div>
                )}

                {job.status === "in_progress" && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompleteTarget(job);
                      setEndMeter(String((job.start_meter ?? 1000) + 2.5));
                      setAcresCovered(String(job.area_acres));
                      setStuckMinutes("0");
                    }}
                    className="btn-harvest min-h-[52px] w-full text-base"
                  >
                    <Camera className="h-5 w-5" />
                    <span className="font-hindi">काम पूरा करें और फोटो लें</span>
                  </button>
                )}

                {job.status === "awaiting_confirm" && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmTarget(job);
                      setFarmerAgreed(false);
                    }}
                    className="btn-primary min-h-[52px] w-full bg-emerald-700 text-base hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-5 w-5" />
                    <span className="font-hindi">किसान की पुष्टि लें</span> (Confirm & Bill)
                  </button>
                )}

                {job.status === "completed" && (
                  <div className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-dharti-50 text-sm font-bold text-dharti-800">
                    <CheckCircle2 className="h-5 w-5" />
                    <span className="font-hindi">किसान द्वारा पक्का</span>
                    {job.bill_id && <span>• Bill #{job.bill_id}</span>}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 text-xs font-semibold text-dharti-800">
                  <Link href={`/jobs/${job.booking_id}`} className="hover:underline">
                    Full job record →
                  </Link>
                  <Link
                    href={`/confirm/${job.confirm_token || "demo-bk-1001"}`}
                    className="inline-flex items-center gap-1 text-soil-600 hover:text-dharti-800 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Farmer WhatsApp/SMS link
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Start Job Modal */}
      <Modal
        open={Boolean(startTarget)}
        onClose={() => setStartTarget(null)}
        title="काम शुरू करें — Start Job"
        subtitle={startTarget ? `${startTarget.farmer_name} • ${startTarget.tractor_name}` : ""}
      >
        <form onSubmit={handleStartJob} className="space-y-4">
          <div className="rounded-xl border border-soil-200 bg-soil-50 px-3.5 py-2.5 text-xs">
            {gpsStatus === "locating" && (
              <span className="text-soil-600">GPS लोकेशन ली जा रही है... (Capturing GPS)</span>
            )}
            {gpsStatus === "ready" && startGps && (
              <span className="font-semibold text-dharti-800">
                GPS कैप्चर हो गया: {startGps.lat.toFixed(4)}, {startGps.lng.toFixed(4)}
              </span>
            )}
            {gpsStatus === "error" && (
              <span className="text-amber-700">
                GPS अनुमति नहीं मिली — बिना लोकेशन के भी काम शुरू हो सकता है।
              </span>
            )}
          </div>
          <div>
            <label className="label-text font-hindi text-sm normal-case">
              शुरू मीटर रीडिंग (Start Hour Meter)
            </label>
            <input
              required
              type="number"
              step="0.1"
              value={startMeter}
              onChange={(e) => setStartMeter(e.target.value)}
              placeholder="e.g., 1240.5"
              className="input-field min-h-[52px] text-lg font-bold"
            />
          </div>
          <button type="submit" className="btn-primary min-h-[52px] w-full text-base">
            Save & Start Work
          </button>
        </form>
      </Modal>

      {/* Complete Job Modal */}
      <Modal
        open={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title="काम पूरा करें — Complete Job"
        subtitle={completeTarget ? `${completeTarget.farmer_name} • Start meter: ${completeTarget.start_meter ?? "—"}` : ""}
      >
        <form onSubmit={handleCompleteJob} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text font-hindi text-xs normal-case">
                बंद मीटर (End Meter)
              </label>
              <input
                required
                type="number"
                step="0.1"
                value={endMeter}
                onChange={(e) => setEndMeter(e.target.value)}
                className="input-field min-h-[48px] text-base font-bold"
              />
            </div>
            <div>
              <label className="label-text font-hindi text-xs normal-case">
                कुल एकड़ (Acres Done)
              </label>
              <input
                required
                type="number"
                step="0.1"
                value={acresCovered}
                onChange={(e) => setAcresCovered(e.target.value)}
                className="input-field min-h-[48px] text-base font-bold"
              />
            </div>
          </div>

          <div>
            <label className="label-text font-hindi text-xs normal-case">
              फंसने का समय / मिनट (Stuck in wet black soil)
            </label>
            <input
              type="number"
              min="0"
              value={stuckMinutes}
              onChange={(e) => setStuckMinutes(e.target.value)}
              className="input-field min-h-[48px]"
            />
          </div>

          <div>
            <label className="label-text font-hindi text-xs normal-case">
              खेत की फोटो (Photo of Finished Field)
            </label>
            <label className="flex min-h-[88px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-soil-300 bg-soil-50 p-3 text-center transition hover:border-dharti-700">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Field preview"
                  className="h-32 w-full rounded-lg object-cover"
                />
              ) : (
                <>
                  <Camera className="h-6 w-6 text-dharti-800" />
                  <span className="mt-1 font-hindi text-xs font-semibold text-soil-700">
                    फोटो खींचें या चुनें (Tap to upload photo)
                  </span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
          </div>

          <button type="submit" className="btn-harvest min-h-[52px] w-full text-base">
            Save Work & Ask Farmer to Confirm
          </button>
        </form>
      </Modal>

      {/* Farmer Confirmation Modal */}
      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        title="किसान की पुष्टि — Farmer Confirmation"
        subtitle="Show this screen to the farmer before generating the bill."
      >
        {confirmTarget && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-soil-200 bg-soil-50 p-4 text-sm">
              <p className="font-hindi text-base font-bold text-soil-900">
                {confirmTarget.farmer_name} — {confirmTarget.field_label}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <p><strong>शुरू मीटर:</strong> {confirmTarget.start_meter ?? "—"}</p>
                <p><strong>बंद मीटर:</strong> {confirmTarget.end_meter ?? "—"}</p>
                <p><strong>कुल एकड़:</strong> {confirmTarget.acres_covered ?? confirmTarget.area_acres} एकड़</p>
                <p><strong>फंसने का समय:</strong> {confirmTarget.stuck_minutes ?? 0} मिनट</p>
              </div>
              <p className="mt-2 text-[11px] text-soil-500">
                No GST • Final bill is calculated by the backend from these verified readings.
              </p>
            </div>

            <label className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border-2 border-dharti-700 bg-dharti-50 px-4 py-3">
              <input
                type="checkbox"
                checked={farmerAgreed}
                onChange={(e) => setFarmerAgreed(e.target.checked)}
                className="h-6 w-6 rounded border-dharti-700 text-dharti-800"
              />
              <span className="font-hindi text-sm font-bold text-dharti-900">
                मैं किसान हूँ और ऊपर लिखे मीटर व एकड़ से सहमत हूँ। (Farmer confirms)
              </span>
            </label>

            <button
              type="button"
              disabled={!farmerAgreed}
              onClick={handleConfirmJob}
              className="btn-primary min-h-[54px] w-full text-base"
            >
              <CheckCircle2 className="h-5 w-5" />
              Confirm & Generate Bill
            </button>
          </div>
        )}
      </Modal>

      {/* Diesel Entry Modal */}
      <Modal
        open={dieselOpen}
        onClose={() => setDieselOpen(false)}
        title="डीज़ल एंट्री — Log Diesel Fill"
        subtitle="Every diesel fill is linked to the machine and job so nothing goes missing."
      >
        <form onSubmit={handleDieselSubmit} className="space-y-4">
          <div>
            <label className="label-text">Machine</label>
            <select
              value={dieselForm.resource_id}
              onChange={(e) => setDieselForm({ ...dieselForm, resource_id: Number(e.target.value) })}
              className="input-field min-h-[48px]"
            >
              {resources.filter((r) => r.type === "tractor" || r.type === "harvester").map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Linked Job (optional)</label>
            <select
              value={dieselForm.booking_id}
              onChange={(e) => setDieselForm({ ...dieselForm, booking_id: Number(e.target.value) })}
              className="input-field min-h-[48px]"
            >
              <option value={0}>General tank fill</option>
              {jobs.map((j) => (
                <option key={j.booking_id} value={j.booking_id}>
                  #{j.booking_id} — {j.farmer_name} ({j.village})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text font-hindi normal-case">लीटर (Liters)</label>
              <input
                required
                type="number"
                step="0.5"
                value={dieselForm.liters}
                onChange={(e) => setDieselForm({ ...dieselForm, liters: e.target.value })}
                placeholder="e.g., 20"
                className="input-field min-h-[48px]"
              />
            </div>
            <div>
              <label className="label-text font-hindi normal-case">कीमत ₹ (Optional)</label>
              <input
                type="number"
                value={dieselForm.cost_rupees}
                onChange={(e) => setDieselForm({ ...dieselForm, cost_rupees: e.target.value })}
                placeholder="e.g., 1900"
                className="input-field min-h-[48px]"
              />
            </div>
          </div>
          <button type="submit" className="btn-primary min-h-[50px] w-full">
            <Fuel className="h-4.5 w-4.5" /> Save Diesel Entry
          </button>
        </form>
      </Modal>

      {/* Breakdown Report Modal */}
      <Modal
        open={breakdownOpen}
        onClose={() => setBreakdownOpen(false)}
        title="खराबी बताएं — Report Breakdown"
        subtitle="Alerts mechanic immediately and notifies waiting farmers."
      >
        <form onSubmit={handleBreakdownSubmit} className="space-y-4">
          <div>
            <label className="label-text">Machine</label>
            <select
              value={breakdownForm.resource_id}
              onChange={(e) =>
                setBreakdownForm({ ...breakdownForm, resource_id: Number(e.target.value) })
              }
              className="input-field min-h-[48px]"
            >
              {resources.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Severity</label>
            <select
              value={breakdownForm.severity}
              onChange={(e) =>
                setBreakdownForm({
                  ...breakdownForm,
                  severity: e.target.value as "low" | "medium" | "critical",
                })
              }
              className="input-field min-h-[48px]"
            >
              <option value="critical">Critical (Machine stopped mid-field)</option>
              <option value="medium">Medium (Needs check after job)</option>
              <option value="low">Low (Minor issue)</option>
            </select>
          </div>
          <div>
            <label className="label-text font-hindi normal-case">क्या खराब हुआ? (Issue Details)</label>
            <textarea
              required
              rows={3}
              value={breakdownForm.issue}
              onChange={(e) => setBreakdownForm({ ...breakdownForm, issue: e.target.value })}
              placeholder="e.g., बेल्ट टूट गया / Belt snapped mid-field"
              className="input-field"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800"
          >
            <Wrench className="h-4.5 w-4.5" /> Send Urgent Alert to Mechanic
          </button>
        </form>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

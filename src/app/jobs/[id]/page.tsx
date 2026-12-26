"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  MapPin,
  WifiOff,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, ErrorState, LoadingState, PageHeader, Toast } from "@/components/ui";
import { api } from "@/lib/api";
import { enqueueOfflineEntry } from "@/lib/offline-queue";
import { formatTime, SERVICE_META } from "@/lib/format";
import type { JobRecord } from "@/lib/types";

export default function OperatorJobDetailPage() {
  const params = useParams<{ id: string }>();
  const bookingId = Number(params?.id);

  const [job, setJob] = useState<JobRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [startMeter, setStartMeter] = useState("");
  const [endMeter, setEndMeter] = useState("");
  const [acres, setAcres] = useState("");
  const [stuck, setStuck] = useState("0");
  const [liters, setLiters] = useState("");

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const list = await api.getOperatorJobs();
        const found = list.find((j) => j.booking_id === bookingId) ?? list[0];
        if (!found) {
          setError("Job not found");
        } else {
          setJob(found);
          setStartMeter(found.start_meter !== undefined ? String(found.start_meter) : "");
          setEndMeter(found.end_meter !== undefined ? String(found.end_meter) : "");
          setAcres(String(found.acres_covered ?? found.area_acres));
          setStuck(String(found.stuck_minutes ?? 0));
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load job");
      } finally {
        setLoading(false);
      }
    })();
  }, [bookingId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!job) return;
    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
    if (isOffline) {
      enqueueOfflineEntry({
        kind: "complete_job",
        bookingId: job.booking_id,
        label: `Job #${job.booking_id} (${job.farmer_name})`,
        payload: {
          start_meter: Number(startMeter),
          end_meter: Number(endMeter),
          acres_covered: Number(acres),
          stuck_minutes: Number(stuck) || 0,
          liters: Number(liters) || 0,
        },
      });
      setToast("Network weak — entry saved on phone & will sync when online!");
      return;
    }

    if (startMeter && !job.start_meter) {
      await api.startJob(job.booking_id, { start_meter: Number(startMeter) });
    }
    if (endMeter) {
      await api.completeJob(job.booking_id, {
        end_meter: Number(endMeter),
        acres_covered: Number(acres),
        stuck_minutes: Number(stuck) || 0,
      });
    }
    if (Number(liters) > 0) {
      await api.logDiesel({
        resource_id: 1,
        booking_id: job.booking_id,
        liters: Number(liters),
      });
    }
    setToast("Job record saved successfully!");
  };

  return (
    <AppShell allowedRoles={["operator", "manager"]}>
      <div className="mb-4">
        <Link href="/operator" className="inline-flex items-center gap-1.5 text-sm font-semibold text-dharti-800 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Today&apos;s Jobs (आज के काम)
        </Link>
      </div>

      {loading ? (
        <LoadingState label="Loading job record..." />
      ) : error || !job ? (
        <ErrorState message={error || "Job not found"} />
      ) : (
        <>
          <PageHeader
            title={`Job #${job.booking_id} — ${job.farmer_name}`}
            hindiSubtitle={`${job.village_hi} (${job.village}) • ${SERVICE_META[job.service].labelHi}`}
            action={
              <Link
                href="/confirm/demo-bk-1001"
                className="btn-secondary min-h-[44px] text-xs"
              >
                <ExternalLink className="h-4 w-4" /> Farmer SMS Confirm Link
              </Link>
            }
          />

          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleSave} className="card space-y-4 p-6 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="font-hindi text-base font-bold text-soil-900">
                  कार्य विवरण दर्ज करें (Record Job)
                </h2>
                <Badge className="border-dharti-200 bg-dharti-50 text-dharti-800">
                  <WifiOff className="h-3 w-3" /> Offline-safe
                </Badge>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-text font-hindi normal-case">शुरू मीटर (Start Meter)</label>
                  <input
                    required
                    type="number"
                    step="0.1"
                    value={startMeter}
                    onChange={(e) => setStartMeter(e.target.value)}
                    className="input-field min-h-[50px] text-base font-bold"
                  />
                </div>
                <div>
                  <label className="label-text font-hindi normal-case">बंद मीटर (End Meter)</label>
                  <input
                    required
                    type="number"
                    step="0.1"
                    value={endMeter}
                    onChange={(e) => setEndMeter(e.target.value)}
                    className="input-field min-h-[50px] text-base font-bold"
                  />
                </div>
                <div>
                  <label className="label-text font-hindi normal-case">कुल एकड़ (Acres Covered)</label>
                  <input
                    required
                    type="number"
                    step="0.1"
                    value={acres}
                    onChange={(e) => setAcres(e.target.value)}
                    className="input-field min-h-[50px]"
                  />
                </div>
                <div>
                  <label className="label-text font-hindi normal-case">फंसने का समय / मिनट (Stuck Mins)</label>
                  <input
                    type="number"
                    min="0"
                    value={stuck}
                    onChange={(e) => setStuck(e.target.value)}
                    className="input-field min-h-[50px]"
                  />
                </div>
              </div>

              <div>
                <label className="label-text font-hindi normal-case">डीज़ल भरा (Diesel Liters, optional)</label>
                <input
                  type="number"
                  step="0.5"
                  value={liters}
                  onChange={(e) => setLiters(e.target.value)}
                  placeholder="e.g., 15"
                  className="input-field min-h-[50px]"
                />
              </div>

              <button type="submit" className="btn-primary min-h-[54px] w-full text-base">
                <CheckCircle2 className="h-5 w-5" /> Save Job Record (सेव करें)
              </button>
            </form>

            <div className="card space-y-3 p-5 lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-soil-500">Assignment Info</p>
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-soil-900">
                <MapPin className="h-4 w-4 text-dharti-700" /> {job.field_label} ({job.area_acres} ac • {job.crop})
              </p>
              <p className="text-xs text-soil-600">Tractor: <strong>{job.tractor_name}</strong></p>
              <p className="text-xs text-soil-600">Scheduled: <strong>{formatTime(job.scheduled_at)}</strong></p>
              <p className="text-xs text-soil-600">Phone: <strong>{job.farmer_phone}</strong></p>
              <div className="rounded-xl border border-harvest-200 bg-harvest-50 p-3 text-xs text-harvest-900">
                <strong>Offline Note:</strong> If the village network drops, entries are automatically stored on this phone and sent once signal returns.
              </div>
            </div>
          </div>
        </>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

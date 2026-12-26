"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CloudRain,
  ExternalLink,
  MessageSquare,
  Phone,
  PhoneMissed,
  ReceiptIndianRupee,
  Search,
  Tractor,
  UserCheck,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  Toast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import {
  BILL_STATUS_META,
  cn,
  CRM_STAGE_META,
  formatDate,
  formatINR,
  formatTime,
  SERVICE_META,
} from "@/lib/format";
import type { CrmBookingTicket, CrmTicketStage } from "@/lib/types";

const STAGES: Array<{ id: CrmTicketStage | "all"; label: string }> = [
  { id: "all", label: "All Tickets" },
  { id: "registration_initiated", label: "Registration Initiated" },
  { id: "request_in_progress", label: "Request in Progress" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

export default function RequestsPage() {
  const { t } = useLanguage();
  const [tickets, setTickets] = useState<CrmBookingTicket[]>([]);
  const [stage, setStage] = useState<CrmTicketStage | "all">("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [assignTarget, setAssignTarget] = useState<CrmBookingTicket | null>(null);
  const [assignForm, setAssignForm] = useState({
    machine: "Tractor 2 + Seed Drill 3",
    operator: "Mahendra Singh",
    notes: "",
  });

  const [reasonTarget, setReasonTarget] = useState<{
    ticket: CrmBookingTicket;
    kind: "rain_delay" | "cancel";
  } | null>(null);
  const [reasonText, setReasonText] = useState("");

  const load = async (nextStage = stage) => {
    setLoading(true);
    setError(null);
    try {
      setTickets(await api.getCrmTickets(nextStage));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load booking requests");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(stage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.farmer.name.toLowerCase().includes(q) ||
        t.farmer.village.toLowerCase().includes(q) ||
        t.field.crop.toLowerCase().includes(q)
    );
  }, [tickets, query]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget) return;
    await api.assignCrmTicket(assignTarget.id, assignForm);
    setAssignTarget(null);
    setToast(`${assignTarget.id} moved to Request in Progress & assigned!`);
    await load(stage);
  };

  const handleReasonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonTarget || !reasonText.trim()) return;
    await api.updateTicketReason(reasonTarget.ticket.id, {
      kind: reasonTarget.kind,
      reason: reasonText.trim(),
    });
    setToast(
      reasonTarget.kind === "rain_delay"
        ? `Rain delay noted on ${reasonTarget.ticket.id}`
        : `${reasonTarget.ticket.id} cancelled without bill`
    );
    setReasonTarget(null);
    setReasonText("");
    await load(stage);
  };

  return (
    <AppShell allowedRoles={["manager", "staff"]}>
      <PageHeader
        title={t("CRM Requests Queue", "अनुरोध कतार (CRM)")}
        hindiSubtitle={t("Registration → Progress → Completed / Cancelled", "अनुरोध → पुष्टि व आवंटन → कार्य प्रगति → पूर्ण बिल")}
        subtitle={t(
          "Tickets ordered by request time. Rain delays and cancellations require a reason; payment status is tracked separately.",
          "समय के अनुसार टिकट। बारिश की देरी और रद्द करने का कारण लिखना अनिवार्य है।"
        )}
        action={
          <Link href="/bookings" className="btn-primary text-xs">
            {t("+ New Booking", "+ नई बुकिंग")}
          </Link>
        }
      />

      {/* Stage Filter Pills */}
      <div className="mb-4 flex flex-wrap gap-2">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStage(s.id)}
            className={cn(
              "rounded-xl px-3.5 py-2 text-xs font-semibold transition",
              stage === s.id
                ? "bg-dharti-800 text-white"
                : "border border-soil-200 bg-white text-soil-700 hover:bg-soil-50"
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative mb-5">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-soil-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search ticket ID (BK-1001), farmer, village, or crop..."
          className="input-field pl-10"
        />
      </div>

      {loading ? (
        <LoadingState label="Loading CRM ticket queue..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(stage)} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No requests match this stage"
          description="Try switching stage filters or clearing the search box."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((t) => {
            const meta = CRM_STAGE_META[t.status] ?? CRM_STAGE_META.request_in_progress;
            const payMeta = BILL_STATUS_META[t.payment_status] ?? BILL_STATUS_META.unpaid;
            const svcMeta = SERVICE_META[t.service] ?? SERVICE_META.seed_drill;
            const SourceIcon =
              t.source === "whatsapp"
                ? MessageSquare
                : t.source === "missed_call"
                ? PhoneMissed
                : Phone;
            return (
              <div key={t.id} className="card p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-soil-900 px-2.5 py-0.5 text-xs font-bold text-white">
                        {t.id}
                      </span>
                      <Badge className={meta.className}>{meta.label}</Badge>
                      <Badge className={svcMeta.color}>
                        {svcMeta.shortLabel}
                      </Badge>
                      {/* Separate payment status badge */}
                      <Badge className={payMeta.className}>
                        Pay: {payMeta.label}
                      </Badge>
                    </div>

                    <div>
                      <h3 className="text-lg font-bold text-soil-900">
                        {t.farmer.name}{" "}
                        <span className="text-sm font-medium text-soil-500">
                          • {t.farmer.village}
                        </span>
                      </h3>
                      <p className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-soil-600">
                        <span>
                          Field: <strong>{t.field.label || t.field.id}</strong> ({t.field.area_acres} acres • {t.field.crop})
                        </span>
                        <span>Requested: {formatDate(t.requested_date)}</span>
                        <span className="inline-flex items-center gap-1 capitalize text-soil-500">
                          <SourceIcon className="h-3.5 w-3.5" /> {t.source.replace("_", " ")} • {formatTime(t.created_at)}
                        </span>
                      </p>
                    </div>

                    {t.assigned_machine && (
                      <p className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900">
                        <Tractor className="h-3.5 w-3.5" /> {t.assigned_machine} • Op: {t.assigned_operator}
                      </p>
                    )}

                    {t.rain_delay_reason && (
                      <p className="inline-flex items-center gap-1.5 rounded-lg bg-harvest-50 px-2.5 py-1 text-xs font-medium text-harvest-900">
                        <CloudRain className="h-3.5 w-3.5" /> Rain delay: {t.rain_delay_reason}
                      </p>
                    )}

                    {t.cancellation_reason && (
                      <p className="inline-flex items-center gap-1.5 rounded-lg bg-soil-100 px-2.5 py-1 text-xs font-medium text-soil-700">
                        <XCircle className="h-3.5 w-3.5" /> Cancelled: {t.cancellation_reason}
                      </p>
                    )}

                    {t.notes && <p className="text-xs italic text-soil-500">{t.notes}</p>}
                  </div>

                  {/* Stage Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {t.status === "registration_initiated" && (
                      <button
                        type="button"
                        onClick={() => setAssignTarget(t)}
                        className="btn-primary text-xs"
                      >
                        <UserCheck className="h-4 w-4" /> Confirm & Assign
                      </button>
                    )}

                    {t.status === "request_in_progress" && (
                      <>
                        <Link href="/operator" className="btn-primary text-xs">
                          <Tractor className="h-4 w-4" /> Record Job
                        </Link>
                        {t.confirm_token && (
                          <Link
                            href={`/confirm/${t.confirm_token}`}
                            className="btn-secondary text-xs"
                            title="Preview farmer SMS confirmation link"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Farmer Link
                          </Link>
                        )}
                      </>
                    )}

                    {t.status === "completed" && (
                      <Link href="/bills" className="btn-secondary text-xs">
                        <ReceiptIndianRupee className="h-4 w-4" />
                        View Bill {t.bill_amount_paise ? `(${formatINR(t.bill_amount_paise)})` : ""}
                      </Link>
                    )}

                    {(t.status === "registration_initiated" || t.status === "request_in_progress") && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setReasonTarget({ ticket: t, kind: "rain_delay" });
                            setReasonText(t.rain_delay_reason || "");
                          }}
                          className="btn-secondary px-3 py-2 text-xs"
                        >
                          <CloudRain className="h-3.5 w-3.5 text-harvest-700" /> Rain Delay
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReasonTarget({ ticket: t, kind: "cancel" });
                            setReasonText("");
                          }}
                          className="rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm & Assign Modal */}
      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={`Confirm & Assign — ${assignTarget?.id ?? ""}`}
        subtitle="Moves ticket to Request in Progress and creates assignment (POST /assignments)."
      >
        <form onSubmit={handleAssign} className="space-y-4">
          <div>
            <label className="label-text">Machine & Implement</label>
            <select
              value={assignForm.machine}
              onChange={(e) => setAssignForm({ ...assignForm, machine: e.target.value })}
              className="input-field"
            >
              <option>Tractor 2 + Seed Drill 3</option>
              <option>Tractor 3 + Rotavator 2</option>
              <option>Tractor 5 + Seed Drill 4</option>
              <option>Combine Harvester 2</option>
              <option>Tractor 6 + Straw Reaper 1</option>
            </select>
          </div>
          <div>
            <label className="label-text">Operator</label>
            <select
              value={assignForm.operator}
              onChange={(e) => setAssignForm({ ...assignForm, operator: e.target.value })}
              className="input-field"
            >
              <option>Mahendra Singh</option>
              <option>Ramesh Yadav</option>
              <option>Dinesh Mali</option>
              <option>Santosh Bairagi</option>
              <option>Harish Kumar</option>
            </select>
          </div>
          <div>
            <label className="label-text">Notes (optional)</label>
            <input
              value={assignForm.notes}
              onChange={(e) => setAssignForm({ ...assignForm, notes: e.target.value })}
              placeholder="e.g., Confirm 25 min travel from Sanwer"
              className="input-field"
            />
          </div>
          <button type="submit" className="btn-primary w-full">
            Confirm & Move to Request in Progress
          </button>
        </form>
      </Modal>

      {/* Rain Delay / Cancel Modal */}
      <Modal
        open={Boolean(reasonTarget)}
        onClose={() => setReasonTarget(null)}
        title={
          reasonTarget?.kind === "rain_delay"
            ? `Log Rain Delay — ${reasonTarget.ticket.id}`
            : `Cancel Ticket — ${reasonTarget?.ticket.id ?? ""}`
        }
        subtitle={
          reasonTarget?.kind === "cancel"
            ? "Cancelled tickets close automatically without generating a bill."
            : "Document rain delay so the queue stays transparent to farmers."
        }
      >
        <form onSubmit={handleReasonSubmit} className="space-y-4">
          <div>
            <label className="label-text">Mandatory Reason</label>
            <textarea
              required
              rows={3}
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder={
                reasonTarget?.kind === "rain_delay"
                  ? "e.g., 75 mm rain last night; black soil too wet for rotavator."
                  : "e.g., Farmer postponed sowing until next week."
              }
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReasonTarget(null)} className="btn-secondary">
              Back
            </button>
            <button
              type="submit"
              className={
                reasonTarget?.kind === "cancel"
                  ? "rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800"
                  : "btn-harvest"
              }
            >
              {reasonTarget?.kind === "cancel" ? "Cancel Without Bill" : "Save Rain Delay"}
            </button>
          </div>
        </form>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

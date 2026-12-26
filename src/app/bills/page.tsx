"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  MessageSquare,
  Printer,
  ReceiptIndianRupee,
  Wallet,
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
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n";
import {
  BILL_STATUS_META,
  cn,
  formatDate,
  formatINR,
  SERVICE_META,
} from "@/lib/format";
import type { Bill, PaymentMethod } from "@/lib/types";

export default function BillsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [bills, setBills] = useState<Bill[]>([]);
  const [filter, setFilter] = useState<"all" | "unpaid" | "part_paid" | "paid">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [detailBill, setDetailBill] = useState<Bill | null>(null);
  const [payBill, setPayBill] = useState<Bill | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("upi");
  const [payRef, setPayRef] = useState("");

  const canRecordPayment = user?.role === "manager" || user?.role === "staff";

  const load = async (status = filter) => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getBills(status);
      setBills(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load bills");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBill) return;
    const paise = Math.round(Number(payAmountRupees) * 100);
    if (!paise || paise <= 0) return;
    await api.recordPayment({
      bill_id: payBill.id,
      amount_paise: paise,
      method: payMethod,
      reference: payRef || undefined,
    });
    setPayBill(null);
    setPayAmountRupees("");
    setPayRef("");
    setToast(`Payment of ${formatINR(paise)} (${payMethod.toUpperCase()}) recorded!`);
    await load(filter);
  };

  // Aggregate dues by village from returned bills
  const villageDues = Array.from(
    bills.reduce((acc, b) => {
      if (b.due_paise > 0) {
        acc.set(b.village, (acc.get(b.village) ?? 0) + b.due_paise);
      }
      return acc;
    }, new Map<string, number>())
  ).sort((a, b) => b[1] - a[1]);

  return (
    <AppShell allowedRoles={["owner", "manager", "staff"]}>
      <PageHeader
        title={t("Bills & Payments", "बिल और भुगतान (खाता)")}
        subtitle={t(
          "One clear bill per job (No GST on farm machinery hire). Cash or UPI, full or part payments.",
          "हर काम का साफ बिल (कोई GST नहीं)। नकद या UPI, पूरा या आंशिक भुगतान।"
        )}
      />

      {/* Dues by village strip */}
      {villageDues.length > 0 && (
        <div className="mb-5 card p-4">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-soil-500">
            Pending Dues by Village
          </p>
          <div className="flex flex-wrap gap-2">
            {villageDues.map(([village, due]) => (
              <div
                key={village}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-soil-900">{village}</span>
                <span className="font-bold text-red-700">{formatINR(due)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter pills */}
      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: "All Bills" },
            { id: "unpaid", label: "Unpaid" },
            { id: "part_paid", label: "Part Paid" },
            { id: "paid", label: "Paid" },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "rounded-xl px-4 py-2 text-xs font-semibold transition",
              filter === f.id
                ? "bg-dharti-800 text-white"
                : "border border-soil-200 bg-white text-soil-700 hover:bg-soil-50"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading bills..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(filter)} />
      ) : bills.length === 0 ? (
        <EmptyState
          title="No bills match this filter"
          description="Try switching back to All Bills to see settled and pending invoices."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-soil-50 text-xs uppercase tracking-wide text-soil-500">
                <tr>
                  <th className="px-5 py-3">Bill #</th>
                  <th className="px-5 py-3">Farmer & Village</th>
                  <th className="px-5 py-3">Service</th>
                  <th className="px-5 py-3">Total</th>
                  <th className="px-5 py-3">Paid</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-soil-100">
                {bills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-soil-50/60">
                    <td className="px-5 py-3 font-bold text-soil-900">#{bill.id}</td>
                    <td className="px-5 py-3">
                      <p className="font-semibold text-soil-900">{bill.farmer}</p>
                      <p className="text-xs text-soil-500">
                        {bill.village} • {formatDate(bill.date)}
                      </p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge className={(SERVICE_META[bill.service] ?? SERVICE_META.seed_drill).color}>
                        {(SERVICE_META[bill.service] ?? SERVICE_META.seed_drill).shortLabel}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 font-semibold text-soil-900">
                      {formatINR(bill.total_paise)}
                    </td>
                    <td className="px-5 py-3 text-dharti-800">
                      {formatINR(bill.paid_paise)}
                    </td>
                    <td className="px-5 py-3 font-bold text-red-700">
                      {formatINR(bill.due_paise)}
                    </td>
                    <td className="px-5 py-3">
                      <Badge className={BILL_STATUS_META[bill.status].className}>
                        {BILL_STATUS_META[bill.status].label}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailBill(bill)}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          <ReceiptIndianRupee className="h-3.5 w-3.5" /> View
                        </button>
                        {bill.due_paise > 0 && canRecordPayment && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayBill(bill);
                              setPayAmountRupees(String(bill.due_paise / 100));
                              setPayMethod("upi");
                              setPayRef("");
                            }}
                            className="btn-primary px-2.5 py-1.5 text-xs"
                          >
                            <Wallet className="h-3.5 w-3.5" /> Pay
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bill Detail Modal */}
      <Modal
        open={Boolean(detailBill)}
        onClose={() => setDetailBill(null)}
        title={`Invoice #${detailBill?.id ?? ""}`}
        subtitle={detailBill ? `${detailBill.farmer} • ${detailBill.village} • ${formatDate(detailBill.date)}` : ""}
      >
        {detailBill && (
          <div className="space-y-4">
            <div className="rounded-xl border border-soil-200 bg-soil-50 p-4">
              {detailBill.lines.map((line, i) => (
                <div key={i} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-soil-900">{line.text}</p>
                    {line.qty_label && <p className="text-xs text-soil-500">{line.qty_label}</p>}
                  </div>
                  <p className="font-bold text-soil-900">{formatINR(line.amount_paise)}</p>
                </div>
              ))}
              <div className="mt-3 space-y-1 border-t border-soil-200 pt-3 text-sm">
                <div className="flex justify-between text-xs text-soil-500">
                  <span>GST</span>
                  <span>₹0 ({detailBill.gst_note})</span>
                </div>
                <div className="flex justify-between font-bold text-soil-900">
                  <span>Total</span>
                  <span>{formatINR(detailBill.total_paise)}</span>
                </div>
                <div className="flex justify-between text-dharti-800">
                  <span>Paid</span>
                  <span>{formatINR(detailBill.paid_paise)}</span>
                </div>
                <div className="flex justify-between font-bold text-red-700">
                  <span>Balance Due</span>
                  <span>{formatINR(detailBill.due_paise)}</span>
                </div>
              </div>
            </div>

            {detailBill.payments.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-soil-500">
                  Payment History
                </p>
                <div className="space-y-2">
                  {detailBill.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-soil-100 bg-white px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold uppercase text-soil-900">
                          {p.method} {p.reference ? `• ${p.reference}` : ""}
                        </p>
                        <p className="text-soil-500">
                          {formatDate(p.paid_at)} • by {p.recorded_by}
                        </p>
                      </div>
                      <p className="font-bold text-dharti-800">{formatINR(p.amount_paise)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {detailBill.due_paise > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setToast(`Hindi payment reminder sent to ${detailBill.farmer} (${detailBill.farmer_phone})`)
                  }
                  className="btn-secondary text-xs"
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Send Reminder
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-primary text-xs"
              >
                <Printer className="h-3.5 w-3.5" /> Print Bill
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payBill)}
        onClose={() => setPayBill(null)}
        title={`Record Payment — Bill #${payBill?.id ?? ""}`}
        subtitle={
          payBill
            ? `${payBill.farmer} • Balance due: ${formatINR(payBill.due_paise)}`
            : ""
        }
      >
        <form onSubmit={handlePayment} className="space-y-4">
          <div>
            <label className="label-text">Amount Received (₹ — full or partial)</label>
            <input
              required
              type="number"
              min="1"
              max={payBill ? payBill.due_paise / 100 : undefined}
              step="1"
              value={payAmountRupees}
              onChange={(e) => setPayAmountRupees(e.target.value)}
              className="input-field text-lg font-bold"
            />
          </div>
          <div>
            <label className="label-text">Payment Method</label>
            <div className="grid grid-cols-2 gap-2.5">
              {(["upi", "cash"] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMethod(m)}
                  className={cn(
                    "rounded-xl border px-4 py-3 text-sm font-bold uppercase transition",
                    payMethod === m
                      ? "border-dharti-800 bg-dharti-800 text-white"
                      : "border-soil-200 bg-white text-soil-700 hover:bg-soil-50"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          {payMethod === "upi" && (
            <div>
              <label className="label-text">UPI Reference / UTR (Optional)</label>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g., UPI/7201948812"
                className="input-field"
              />
            </div>
          )}
          <button type="submit" className="btn-primary w-full">
            <CheckCircle2 className="h-4.5 w-4.5" /> Save Payment
          </button>
        </form>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

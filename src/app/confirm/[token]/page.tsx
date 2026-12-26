"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Languages,
  QrCode,
  Smartphone,
  Sprout,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, formatINR, SERVICE_META } from "@/lib/format";
import type { FarmerConfirmDetails } from "@/lib/types";
import { ErrorState, LoadingState } from "@/components/ui";

// Public Farmer Confirmation Page opened directly from SMS / WhatsApp link.
// No login required — shows ONLY that single job. Bilingual Hindi + English, large buttons.
export default function FarmerConfirmPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "demo-bk-1001";

  const [lang, setLang] = useState<"hi" | "en">("hi");
  const [job, setJob] = useState<FarmerConfirmDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showDispute, setShowDispute] = useState(false);
  const [disputeNote, setDisputeNote] = useState("मीटर रीडिंग या एकड़ की जांच करें");

  const quickIssueChips =
    lang === "hi"
      ? [
          "मीटर रीडिंग जांचें",
          "खेत का रकबा (एकड़) कम है",
          "मशीन गीली मिट्टी में फंसी थी",
        ]
      : [
          "Check hour meter reading",
          "Area covered (acres) is less",
          "Tractor was stuck in wet soil",
        ];

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await api.getFarmerConfirmByToken(token);
        setJob(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Link not valid");
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const handleAction = async (action: "confirm" | "dispute") => {
    if (!job) return;
    setSubmitting(true);
    try {
      const updated = await api.submitFarmerConfirmByToken(token, {
        action,
        note: action === "dispute" ? disputeNote : undefined,
      });
      setJob(updated);
      setShowDispute(false);
    } finally {
      setSubmitting(false);
    }
  };

  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);

  return (
    <div className="min-h-screen bg-soil-50 px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-md space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between rounded-2xl bg-dharti-900 px-4 py-3.5 text-white shadow-card">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-harvest-500 text-dharti-900">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight">
                {t("Dharti Agri Rentals", "धरती एग्री रेंटल्स")}
              </p>
              <p className="text-[11px] text-dharti-200">
                {t("Farmer Job Confirmation", "किसान कार्य पुष्टि")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLang((p) => (p === "hi" ? "en" : "hi"))}
            className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/25"
          >
            <Languages className="h-3.5 w-3.5" />
            {lang === "hi" ? "EN" : "हिंदी"}
          </button>
        </div>

        {loading ? (
          <LoadingState label={t("Loading job details...", "काम का विवरण लोड हो रहा है...")} />
        ) : error || !job ? (
          <ErrorState message={error || "Invalid link"} />
        ) : (
          <div className="card space-y-5 p-5">
            <div>
              <span className="rounded-full bg-dharti-100 px-2.5 py-0.5 text-xs font-bold text-dharti-800">
                {job.booking_id}
              </span>
              <h1 className="mt-2 font-hindi text-xl font-bold text-soil-900">
                {t(`Hello ${job.farmer_name}`, `नमस्ते ${job.farmer_name}`)}
              </h1>
              <p className="mt-0.5 font-hindi text-sm text-soil-600">
                {t(
                  "Please check your completed field work and confirm below.",
                  "कृपया खेत के काम का विवरण जांचें और नीचे पुष्टि करें।"
                )}
              </p>
            </div>

            {/* Verified Job Summary */}
            <div className="space-y-3 rounded-2xl border border-soil-200 bg-soil-50 p-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-soil-500">{t("Service", "सेवा")}</span>
                <span className="font-hindi font-bold text-soil-900">
                  {lang === "hi" ? SERVICE_META[job.service].labelHi : SERVICE_META[job.service].label}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-soil-500">{t("Field & Village", "खेत व गांव")}</span>
                <span className="text-right font-semibold text-soil-900">
                  {job.field_label} • {job.village}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-soil-500">{t("Machine & Operator", "मशीन व ऑपरेटर")}</span>
                <span className="text-right font-semibold text-soil-900">
                  {job.machine_name} ({job.operator_name})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-soil-500">{t("Date", "तारीख")}</span>
                <span className="font-semibold text-soil-900">{formatDate(job.job_date)}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-soil-200 pt-3 text-center">
                <div className="rounded-xl bg-white p-2">
                  <p className="text-[11px] text-soil-500">{t("Start Meter", "शुरू मीटर")}</p>
                  <p className="font-bold text-soil-900">{job.start_meter}</p>
                </div>
                <div className="rounded-xl bg-white p-2">
                  <p className="text-[11px] text-soil-500">{t("End Meter", "बंद मीटर")}</p>
                  <p className="font-bold text-soil-900">{job.end_meter}</p>
                </div>
                <div className="rounded-xl bg-white p-2">
                  <p className="text-[11px] text-soil-500">{t("Acres Done", "कुल एकड़")}</p>
                  <p className="font-bold text-soil-900">{job.acres_covered}</p>
                </div>
              </div>
              {job.stuck_minutes > 0 && (
                <p className="rounded-lg bg-harvest-100 px-3 py-1.5 text-xs font-medium text-harvest-900">
                  {t(
                    `Stuck time noted: ${job.stuck_minutes} mins`,
                    `गीली मिट्टी में फंसने का समय दर्ज: ${job.stuck_minutes} मिनट`
                  )}
                </p>
              )}
              {job.photo_captured && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-dharti-800">
                  <Camera className="h-4 w-4" />
                  {t("Finished field photo attached by operator", "ऑपरेटर द्वारा खेत की फोटो जोड़ी गई")}
                </p>
              )}
            </div>

            {/* Backend Bill Amount */}
            <div className="rounded-2xl border border-dharti-200 bg-dharti-50 p-4 text-center">
              <p className="font-hindi text-xs font-semibold uppercase tracking-wide text-dharti-800">
                {t("Bill Amount (No GST)", "बिल राशि (कोई GST नहीं)")}
              </p>
              <p className="mt-1 text-3xl font-bold text-dharti-900">
                {formatINR(job.backend_bill_paise)}
              </p>
            </div>

            {job.confirmed ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700" />
                  <p className="mt-2 font-hindi text-lg font-bold text-emerald-900">
                    {t("Confirmed! Thank you.", "पुष्टि हो गई! धन्यवाद।")}
                  </p>
                  <p className="mt-1 font-hindi text-xs text-emerald-800">
                    {t(
                      "Your bill has been finalized. Pay below via UPI or pay cash at the office.",
                      "आपका बिल पक्का हो गया है। नीचे UPI से तुरंत भुगतान करें या ऑफिस में नकद दें।"
                    )}
                  </p>
                </div>

                {job.backend_bill_paise > 0 && (() => {
                  const upiId = process.env.NEXT_PUBLIC_UPI_ID || "dharti.rentals@upi";
                  const rupees = (job.backend_bill_paise / 100).toFixed(2);
                  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
                    "Dharti Agri Rentals"
                  )}&am=${rupees}&cu=INR&tn=${encodeURIComponent(`${job.booking_id} ${job.farmer_name}`)}`;
                  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                    upiUri
                  )}`;
                  return (
                    <div className="rounded-2xl border border-dharti-200 bg-white p-4 text-center shadow-sm">
                      <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-dharti-800">
                        <QrCode className="h-4 w-4" />
                        {t("Pay Now via UPI", "UPI से तुरंत भुगतान करें")}
                      </p>
                      <div className="my-3 flex justify-center">
                        <img
                          src={qrUrl}
                          alt="Dharti UPI QR Code"
                          width={160}
                          height={160}
                          className="rounded-xl border border-soil-200 p-1.5"
                        />
                      </div>
                      <p className="text-[11px] text-soil-500">
                        UPI ID: <span className="font-mono font-semibold text-soil-800">{upiId}</span>
                      </p>
                      <a
                        href={upiUri}
                        className="btn-primary mt-3 flex min-h-[50px] w-full items-center justify-center gap-2 font-hindi text-sm"
                      >
                        <Smartphone className="h-4 w-4" />
                        {t(
                          `Pay ${formatINR(job.backend_bill_paise)} (PhonePe / GPay / Paytm)`,
                          `${formatINR(job.backend_bill_paise)} UPI से भुगतान करें`
                        )}
                      </a>
                      <p className="mt-2 font-hindi text-[11px] text-soil-500">
                        {t(
                          "Cash & partial payments are also accepted at the Dharti office.",
                          "ऑफिस में नकद या किस्तों में भुगतान भी स्वीकार है।"
                        )}
                      </p>
                    </div>
                  );
                })()}
              </div>
            ) : job.dispute_note ? (
              <div className="rounded-2xl border border-harvest-300 bg-harvest-50 p-4 text-center">
                <AlertTriangle className="mx-auto h-8 w-8 text-harvest-700" />
                <p className="mt-2 font-hindi text-base font-bold text-harvest-900">
                  {t("Office notified for review", "ऑफिस को जांच के लिए सूचना भेजी गई")}
                </p>
                <p className="mt-1 text-xs text-harvest-800">{job.dispute_note}</p>
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction("confirm")}
                  className="btn-primary min-h-[58px] w-full font-hindi text-base"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {t("Confirm Work & Bill", "हाँ, काम और बिल सही है")}
                </button>

                {!showDispute ? (
                  <button
                    type="button"
                    onClick={() => setShowDispute(true)}
                    className="btn-secondary min-h-[50px] w-full font-hindi text-sm text-red-700"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    {t("Report an issue with meter / area", "मीटर या एकड़ में कोई आपत्ति है")}
                  </button>
                ) : (
                  <div className="space-y-2.5 rounded-xl border border-red-200 bg-red-50 p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {quickIssueChips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setDisputeNote(chip)}
                          className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 font-hindi text-xs font-semibold text-red-800 hover:bg-red-100"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      value={disputeNote}
                      onChange={(e) => setDisputeNote(e.target.value)}
                      placeholder={t("Write what needs checking...", "लिखें क्या जांच करनी है...")}
                      className="input-field font-hindi"
                    />
                    <button
                      type="button"
                      disabled={submitting || !disputeNote.trim()}
                      onClick={() => handleAction("dispute")}
                      className="min-h-[48px] w-full rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                    >
                      {t("Send to Dharti Office", "ऑफिस को भेजें")}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

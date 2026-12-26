"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  MessageSquare,
  Mic,
  PhoneMissed,
  CheckCircle2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  Badge,
  ErrorState,
  LoadingState,
  PageHeader,
  Toast,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { formatTime, SERVICE_META } from "@/lib/format";
import type { InboxMessage } from "@/lib/types";

export default function InboxPage() {
  const { t } = useLanguage();
  const [items, setItems] = useState<InboxMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.getInbox());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load inbox");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markConverted = async (id: number) => {
    await api.updateInboxStatus(id, "converted");
    setToast("Request marked as handled");
    await load();
  };

  return (
    <AppShell allowedRoles={["manager", "staff"]}>
      <PageHeader
        title={t("Unified Request Inbox", "व्हाट्सएप व मिस्ड-कॉल इनबॉक्स")}
        subtitle={t(
          "WhatsApp voice notes (Groq Whisper + Gemini AI), Hindi texts, and missed calls — zero lost requests.",
          "व्हाट्सएप वॉयस नोट्स, हिंदी संदेश और मिस्ड कॉल — कोई अनुरोध छूटेगा नहीं।"
        )}
      />

      {loading ? (
        <LoadingState label="Loading farmer requests..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="space-y-4">
          {items.map((msg) => {
            const Icon =
              msg.channel === "whatsapp_voice"
                ? Mic
                : msg.channel === "missed_call"
                ? PhoneMissed
                : MessageSquare;
            return (
              <div key={msg.id} className="card p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div
                      className={
                        msg.channel === "missed_call"
                          ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700"
                          : msg.channel === "whatsapp_voice"
                          ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-harvest-100 text-harvest-800"
                          : "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-dharti-100 text-dharti-800"
                      }
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-soil-900">{msg.farmer_name}</h3>
                        <span className="text-xs text-soil-500">
                          {msg.village} • {msg.farmer_phone} • {formatTime(msg.received_at)}
                        </span>
                        {msg.detected_service && (
                          <Badge className={SERVICE_META[msg.detected_service].color}>
                            {SERVICE_META[msg.detected_service].shortLabel}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-2 rounded-xl bg-soil-50 px-3 py-2 font-hindi text-sm font-medium text-soil-900">
                        “{msg.raw_hindi}”
                      </p>
                      <p className="mt-2 text-xs text-soil-600">
                        <strong>AI summary:</strong> {msg.parsed_summary}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {msg.status === "converted" ? (
                      <Badge className="border-dharti-200 bg-dharti-100 text-dharti-800">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Handled
                      </Badge>
                    ) : (
                      <>
                        <Link
                          href={`/bookings?service=${msg.detected_service ?? "seed_drill"}&date=${msg.detected_date ?? "2027-06-20"}`}
                          className="btn-primary text-xs"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" /> Convert to Booking
                        </Link>
                        <button
                          type="button"
                          onClick={() => markConverted(msg.id)}
                          className="btn-secondary text-xs"
                        >
                          Mark Done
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

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

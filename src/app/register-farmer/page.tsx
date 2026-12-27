"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Languages,
  MapPin,
  Phone,
  Sprout,
  UserPlus,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

interface PublicVillage {
  id: number;
  name: string;
  district: string;
  acres_per_bigha: number;
}

interface RegisterSuccess {
  id: number;
  name: string;
  phone: string;
  village: string;
  field_label: string;
  area_acres: number;
  whatsapp_ready: boolean;
}

function getApiBase(): string {
  if (
    typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1" &&
    (API_BASE_URL.includes("localhost") || API_BASE_URL.includes("127.0.0.1"))
  ) {
    return "/api/v1";
  }
  return API_BASE_URL;
}

export default function RegisterFarmerPage() {
  const [lang, setLang] = useState<"hi" | "en">("hi");
  const t = (en: string, hi: string) => (lang === "hi" ? hi : en);

  const [villages, setVillages] = useState<PublicVillage[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [villageId, setVillageId] = useState<number>(0);
  const [fieldLabel, setFieldLabel] = useState("Home field");
  const [area, setArea] = useState("3");
  const [unit, setUnit] = useState<"acre" | "bigha">("acre");
  const [crop, setCrop] = useState("Soybean");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<RegisterSuccess | null>(null);

  useEffect(() => {
    fetch(`${getApiBase()}/public/villages`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: PublicVillage[]) => {
        setVillages(list);
        if (list.length > 0) setVillageId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const selectedVillage = villages.find((v) => v.id === villageId);
  const bighaFactor = selectedVillage?.acres_per_bigha ?? 0.625;
  const numericArea = Number(area) || 0;
  const previewAcres =
    unit === "bigha"
      ? (numericArea * bighaFactor).toFixed(2)
      : numericArea.toFixed(2);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      setError(
        t("Please enter a valid 10-digit mobile number.", "कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।")
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/public/register-farmer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: digits,
          village_id: villageId,
          field_label: fieldLabel.trim() || "Home field",
          area: Number(area),
          unit,
          crop: crop.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.detail || "Registration failed");
      }
      setDone(data as RegisterSuccess);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete registration");
    } finally {
      setSubmitting(false);
    }
  };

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
                {t("Farmer Self-Registration (No Password)", "किसान पंजीकरण (बिना पासवर्ड)")}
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

        {done ? (
          <div className="card space-y-4 border-emerald-300 bg-white p-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" />
            <h1 className="font-hindi text-xl font-bold text-soil-900">
              {t(`Welcome, ${done.name}!`, `स्वागत है, ${done.name} जी!`)}
            </h1>
            <p className="font-hindi text-sm text-soil-600">
              {t(
                "Your profile and field are saved. You can now book tractors directly on WhatsApp using your mobile number.",
                "आपका नाम और खेत सेव हो गया है। अब आप अपने नंबर से सीधे व्हाट्सऐप पर ट्रैक्टर बुक कर सकते हैं।"
              )}
            </p>
            <div className="rounded-xl border border-dharti-200 bg-dharti-50/70 p-4 text-left text-sm space-y-1.5">
              <div className="flex justify-between">
                <span className="text-soil-500">{t("Mobile", "मोबाइल")}</span>
                <span className="font-semibold text-soil-900">+91 {done.phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-soil-500">{t("Village", "गांव")}</span>
                <span className="font-semibold text-soil-900">{done.village}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-soil-500">{t("Saved Field", "खेत")}</span>
                <span className="font-semibold text-soil-900">
                  {done.field_label} ({done.area_acres} {t("acres", "एकड़")})
                </span>
              </div>
            </div>
            <Link href="/login" className="btn-secondary inline-flex w-full justify-center text-sm">
              <ArrowLeft className="h-4 w-4" />
              {t("Back to Home", "होम पर वापस जाएं")}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="card space-y-4 p-5">
            <div>
              <h1 className="font-hindi text-lg font-bold text-soil-900">
                {t("Register Your Farm Once", "अपना खेत एक बार पंजीकृत करें")}
              </h1>
              <p className="mt-0.5 font-hindi text-xs text-soil-600">
                {t(
                  "Save your village and field acres once — then book tractors anytime via WhatsApp in 1 message.",
                  "अपना गांव और खेत का रकबा एक बार सेव करें — फिर कभी भी व्हाट्सऐप पर 1 संदेश में ट्रैक्टर बुक करें।"
                )}
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800">
                {error}
              </div>
            )}

            <div>
              <label className="label-text font-hindi">{t("Farmer Name", "किसान का नाम")}</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("e.g. Rajesh Patidar", "जैसे: राजेश पाटीदार")}
                className="input-field"
              />
            </div>

            <div>
              <label className="label-text font-hindi">
                {t("10-Digit Mobile / WhatsApp Number", "10 अंकों का मोबाइल / व्हाट्सऐप नंबर")}
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-soil-400" />
                <input
                  type="tel"
                  required
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="9876543210"
                  className="input-field pl-9"
                />
              </div>
            </div>

            <div>
              <label className="label-text font-hindi">{t("Village", "गांव चुनें")}</label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-soil-400" />
                <select
                  required
                  value={villageId}
                  onChange={(e) => setVillageId(Number(e.target.value))}
                  className="input-field pl-9"
                >
                  {villages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.district})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-text font-hindi">{t("Field Name", "खेत का नाम")}</label>
                <input
                  type="text"
                  required
                  value={fieldLabel}
                  onChange={(e) => setFieldLabel(e.target.value)}
                  placeholder="Home field"
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text font-hindi">{t("Main Crop", "मुख्य फसल")}</label>
                <input
                  type="text"
                  value={crop}
                  onChange={(e) => setCrop(e.target.value)}
                  placeholder="Soybean / Wheat"
                  className="input-field"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-text font-hindi">{t("Field Area", "खेत का रकबा")}</label>
                <input
                  type="number"
                  required
                  min="0.1"
                  max="500"
                  step="0.1"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text font-hindi">{t("Unit", "इकाई")}</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as "acre" | "bigha")}
                  className="input-field"
                >
                  <option value="acre">{t("Acres", "एकड़ (Acres)")}</option>
                  <option value="bigha">{t("Bigha (Indore)", "बीघा (Bigha)")}</option>
                </select>
              </div>
            </div>

            {unit === "bigha" && numericArea > 0 && (
              <p className="rounded-lg bg-dharti-50 px-3 py-2 text-xs font-semibold text-dharti-800">
                {t(
                  `Auto-converted: ${numericArea} bigha = ${previewAcres} acres (1 bigha = ${bighaFactor} acres)`,
                  `ऑटो रूपांतरण: ${numericArea} बीघा = ${previewAcres} एकड़`
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !villageId}
              className="btn-primary min-h-[52px] w-full font-hindi text-base"
            >
              <UserPlus className="h-5 w-5" />
              {submitting
                ? t("Registering...", "पंजीकरण हो रहा है...")
                : t("Register & Enable WhatsApp Booking", "पंजीकरण करें और व्हाट्सऐप बुकिंग चालू करें")}
            </button>

            <p className="text-center text-xs text-soil-500">
              <Link href="/login" className="font-semibold text-dharti-800 hover:underline">
                ← {t("Staff / Operator Login", "स्टाफ / ऑपरेटर लॉगिन")}
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

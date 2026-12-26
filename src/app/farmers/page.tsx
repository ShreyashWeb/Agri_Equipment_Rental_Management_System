"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  MapPin,
  Phone,
  Plus,
  Search,
  Sprout,
  Users,
  CalendarPlus,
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
import { BOOKING_STATUS_META, formatDate, formatINR, SERVICE_META } from "@/lib/format";
import type { Farmer, Village } from "@/lib/types";

export default function FarmersPage() {
  const { t } = useLanguage();
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [villages, setVillages] = useState<Village[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [addFarmerOpen, setAddFarmerOpen] = useState(false);
  const [newFarmer, setNewFarmer] = useState({
    name: "",
    phone: "",
    village_id: 1,
    is_group: false,
    group_name: "",
  });

  const [fieldTarget, setFieldTarget] = useState<Farmer | null>(null);
  const [newField, setNewField] = useState({
    label: "",
    village_id: 1,
    area_value: "",
    unit: "bigha" as "bigha" | "acre",
    crop: "soybean",
  });

  const load = async (q = query) => {
    setLoading(true);
    setError(null);
    try {
      const [fList, vList] = await Promise.all([api.getFarmers(q), api.getVillages()]);
      setFarmers(fList);
      setVillages(vList);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load farmers");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    load(query);
  };

  const handleCreateFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createFarmer({
        name: newFarmer.name,
        phone: newFarmer.phone,
        village_id: Number(newFarmer.village_id),
        is_group: newFarmer.is_group,
        group_name: newFarmer.is_group ? newFarmer.group_name : undefined,
      });
      setAddFarmerOpen(false);
      setNewFarmer({ name: "", phone: "", village_id: 1, is_group: false, group_name: "" });
      setToast("Farmer saved! Now add their fields in acres or bigha.");
      await load("");
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not save farmer");
    }
  };

  const handleCreateField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fieldTarget) return;
    try {
      const created = await api.createField({
        farmer_id: fieldTarget.id,
        label: newField.label,
        village_id: Number(newField.village_id),
        area_value: Number(newField.area_value),
        unit: newField.unit,
        crop: newField.crop,
      });
      setFieldTarget(null);
      setNewField({ label: "", village_id: 1, area_value: "", unit: "bigha", crop: "soybean" });
      setToast(`Field saved permanently as ${created.area_acres} acres`);
      await load(query);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not save field");
    }
  };

  const selectedVillage = villages.find((v) => v.id === Number(newField.village_id));
  const convertedPreview =
    newField.unit === "bigha" && newField.area_value && selectedVillage
      ? (Number(newField.area_value) * selectedVillage.bigha_to_acre_factor).toFixed(2)
      : null;

  return (
    <AppShell allowedRoles={["manager", "staff"]}>
      <PageHeader
        title={t("Farmers & Saved Fields", "किसान और सेव किए गए खेत")}
        subtitle={t(
          "Each field is converted and saved once in acres so returning farmers never repeat bigha math.",
          "हर खेत एक बार एकड़ में बदलकर सेव होता है ताकि बार-बार बीघा का हिसाब न करना पड़े।"
        )}
        action={
          <button type="button" onClick={() => setAddFarmerOpen(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            {t("Add Farmer", "नया किसान जोड़ें")}
          </button>
        }
      />

      <form onSubmit={handleSearch} className="mb-5 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-soil-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              load(e.target.value);
            }}
            placeholder="Search by farmer name, phone number, or village..."
            className="input-field pl-10"
          />
        </div>
        <button type="submit" className="btn-secondary">
          Search
        </button>
      </form>

      {loading ? (
        <LoadingState label="Loading farmers..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load(query)} />
      ) : farmers.length === 0 ? (
        <EmptyState
          title="No farmers found"
          description="Try another name, phone, or village — or register a new farmer."
          action={
            <button type="button" onClick={() => setAddFarmerOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> Add Farmer
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {farmers.map((farmer) => (
            <div key={farmer.id} className="card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-soil-900">{farmer.name}</h2>
                    {farmer.is_group && (
                      <Badge className="border-harvest-200 bg-harvest-100 text-harvest-800">
                        <Users className="h-3 w-3" /> Farmer Group
                      </Badge>
                    )}
                    {farmer.due_paise ? (
                      <Badge className="border-red-200 bg-red-100 text-red-800">
                        Due {formatINR(farmer.due_paise)}
                      </Badge>
                    ) : (
                      <Badge className="border-dharti-200 bg-dharti-100 text-dharti-800">
                        No Dues
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-soil-600">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3.5 w-3.5 text-soil-400" /> {farmer.phone}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-soil-400" /> {farmer.village}
                    </span>
                  </div>
                  {farmer.agreed_discount_note && (
                    <p className="mt-1.5 text-xs font-medium text-harvest-700">
                      {farmer.agreed_discount_note}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFieldTarget(farmer);
                      setNewField((prev) => ({ ...prev, village_id: farmer.village_id }));
                    }}
                    className="btn-secondary text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Field
                  </button>
                  <Link href={`/bookings?farmer_id=${farmer.id}`} className="btn-primary text-xs">
                    <CalendarPlus className="h-3.5 w-3.5" /> New Booking
                  </Link>
                </div>
              </div>

              {/* Saved fields */}
              <div className="mt-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-soil-500">
                  Saved Fields ({farmer.fields.length})
                </p>
                {farmer.fields.length === 0 ? (
                  <p className="rounded-xl bg-soil-50 px-3 py-2 text-xs text-soil-500">
                    No fields saved yet. Add once in bigha or acres.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {farmer.fields.map((fl) => (
                      <div
                        key={fl.id}
                        className="rounded-xl border border-soil-200/80 bg-soil-50/70 p-3"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-semibold text-soil-900">{fl.label}</p>
                          <Badge className="border-dharti-200 bg-white text-dharti-800 capitalize">
                            <Sprout className="h-3 w-3" /> {fl.crop}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-soil-600">
                          <strong className="text-soil-900">{fl.area_acres} acres</strong>
                          {fl.original_input && fl.original_input !== `${fl.area_acres} acres`
                            ? ` (saved from ${fl.original_input})`
                            : ""}
                        </p>
                        <p className="mt-0.5 text-[11px] text-soil-500">{fl.village}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Booking history */}
              {farmer.history && farmer.history.length > 0 && (
                <div className="mt-4 border-t border-soil-100 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-soil-500">
                    Recent History
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {farmer.history.slice(0, 3).map((h) => (
                      <div
                        key={h.booking_id}
                        className="inline-flex items-center gap-2 rounded-lg border border-soil-200 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-soil-900">
                          {SERVICE_META[h.service].shortLabel}
                        </span>
                        <span className="text-soil-500">{formatDate(h.date)}</span>
                        <span className="font-semibold text-dharti-800">
                          {formatINR(h.amount_paise)}
                        </span>
                        <Badge className={BOOKING_STATUS_META[h.status].className}>
                          {BOOKING_STATUS_META[h.status].label}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add Farmer Modal */}
      <Modal
        open={addFarmerOpen}
        onClose={() => setAddFarmerOpen(false)}
        title="Add New Farmer"
        subtitle="Save farmer details once for WhatsApp confirmations and billing."
      >
        <form onSubmit={handleCreateFarmer} className="space-y-4">
          <div>
            <label className="label-text">Farmer Name</label>
            <input
              required
              value={newFarmer.name}
              onChange={(e) => setNewFarmer({ ...newFarmer, name: e.target.value })}
              placeholder="e.g., Mohanlal Patidar"
              className="input-field"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-text">Mobile Number</label>
              <input
                required
                value={newFarmer.phone}
                onChange={(e) => setNewFarmer({ ...newFarmer, phone: e.target.value })}
                placeholder="98260XXXXX"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Village</label>
              <select
                value={newFarmer.village_id}
                onChange={(e) =>
                  setNewFarmer({ ...newFarmer, village_id: Number(e.target.value) })
                }
                className="input-field"
              >
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.name_hi})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-soil-700">
            <input
              type="checkbox"
              checked={newFarmer.is_group}
              onChange={(e) => setNewFarmer({ ...newFarmer, is_group: e.target.checked })}
              className="h-4 w-4 rounded border-soil-300 text-dharti-800"
            />
            Farmer group / sarpanch bulk account (agreed group rate)
          </label>
          {newFarmer.is_group && (
            <div>
              <label className="label-text">Group Name</label>
              <input
                value={newFarmer.group_name}
                onChange={(e) => setNewFarmer({ ...newFarmer, group_name: e.target.value })}
                placeholder="e.g., Sanwer Sahakari Samuh"
                className="input-field"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddFarmerOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Farmer
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Field Modal */}
      <Modal
        open={Boolean(fieldTarget)}
        onClose={() => setFieldTarget(null)}
        title={`Add Field — ${fieldTarget?.name ?? ""}`}
        subtitle="Backend stores area permanently in acres so disputes never happen."
      >
        <form onSubmit={handleCreateField} className="space-y-4">
          <div>
            <label className="label-text">Field Label</label>
            <input
              required
              value={newField.label}
              onChange={(e) => setNewField({ ...newField, label: e.target.value })}
              placeholder="e.g., Nadi wala khet"
              className="input-field"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-text">Village</label>
              <select
                value={newField.village_id}
                onChange={(e) =>
                  setNewField({ ...newField, village_id: Number(e.target.value) })
                }
                className="input-field"
              >
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.name_hi})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Crop</label>
              <select
                value={newField.crop}
                onChange={(e) => setNewField({ ...newField, crop: e.target.value })}
                className="input-field"
              >
                <option value="soybean">Soybean (Monsoon)</option>
                <option value="wheat">Wheat (Winter)</option>
                <option value="gram">Gram / Chana</option>
                <option value="garlic">Garlic</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-text">Area Value</label>
              <input
                required
                type="number"
                step="0.1"
                min="0.1"
                value={newField.area_value}
                onChange={(e) => setNewField({ ...newField, area_value: e.target.value })}
                placeholder="e.g., 12"
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Unit</label>
              <select
                value={newField.unit}
                onChange={(e) =>
                  setNewField({ ...newField, unit: e.target.value as "bigha" | "acre" })
                }
                className="input-field"
              >
                <option value="bigha">Bigha (converted to acres)</option>
                <option value="acre">Acres</option>
              </select>
            </div>
          </div>
          {convertedPreview && (
            <div className="rounded-xl border border-dharti-200 bg-dharti-50 px-3.5 py-2.5 text-xs font-medium text-dharti-900">
              Preview: <strong>{newField.area_value} bigha</strong> ≈{" "}
              <strong>{convertedPreview} acres</strong> (Indore standard saved by backend).
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFieldTarget(null)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Field
            </button>
          </div>
        </form>
      </Modal>

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

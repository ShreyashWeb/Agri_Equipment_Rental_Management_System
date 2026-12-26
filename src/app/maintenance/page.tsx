"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  Users,
  Wrench,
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
import { formatINR } from "@/lib/format";
import type { MaintenanceAlert, OperatorPayroll, SparePart } from "@/lib/types";

export default function MaintenancePage() {
  const { t } = useLanguage();
  const [alerts, setAlerts] = useState<MaintenanceAlert[]>([]);
  const [spares, setSpares] = useState<SparePart[]>([]);
  const [payroll, setPayroll] = useState<OperatorPayroll[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMaintenanceData();
      setAlerts(res.alerts);
      setSpares(res.spares);
      setPayroll(res.payroll);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load maintenance data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleResolve = async (alert: MaintenanceAlert) => {
    try {
      await api.completeMachineService(
        alert.resource_id,
        alert.service_locked
          ? "Scheduled service completed — lockout cleared"
          : "Breakdown / maintenance resolved"
      );
      setToast(`${alert.resource_name} serviced & unlocked for bookings!`);
      await load();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Could not update service status");
    }
  };

  return (
    <AppShell allowedRoles={["owner", "manager"]}>
      <PageHeader
        title={t("Fleet Maintenance & Operator Pay", "मशीन रखरखाव और ऑपरेटर वेतन")}
        subtitle={t(
          "Service-due alerts by engine hours, active breakdowns, spare parts stock & operator hours.",
          "इंजन घंटे के अनुसार सर्विस अलर्ट, खराबी, स्पेयर पार्ट्स स्टॉक और ऑपरेटर घंटे।"
        )}
      />

      {loading ? (
        <LoadingState label="Loading fleet health..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          {/* Breakdown & Service Alerts */}
          <div className="card p-5">
            <div className="mb-4 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-red-600" />
              <h2 className="text-base font-bold text-soil-900">
                Breakdown & Service-Due Alerts
              </h2>
            </div>
            <div className="space-y-3">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  className={
                    a.resolved
                      ? "rounded-xl border border-soil-200 bg-soil-50 p-4 opacity-70"
                      : a.severity === "critical"
                      ? "rounded-xl border border-red-200 bg-red-50/70 p-4"
                      : a.severity === "warning"
                      ? "rounded-xl border border-harvest-200 bg-harvest-50/70 p-4"
                      : "rounded-xl border border-sky-200 bg-sky-50/60 p-4"
                  }
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-soil-900">{a.resource_name}</p>
                        <Badge
                          className={
                            a.resolved
                              ? "border-dharti-200 bg-dharti-100 text-dharti-800"
                              : a.severity === "critical"
                              ? "border-red-300 bg-red-100 text-red-800"
                              : "border-harvest-300 bg-harvest-100 text-harvest-800"
                          }
                        >
                          {a.resolved ? "Resolved" : a.kind.replace("_", " ")}
                        </Badge>
                        {a.service_locked ? (
                          <Badge className="border-red-300 bg-red-600 text-white">
                            AUTO-LOCKED (No New Bookings)
                          </Badge>
                        ) : null}
                        {a.partner_name ? (
                          <Badge className="border-harvest-200 bg-harvest-50 text-harvest-800">
                            Partner: {a.partner_name}
                          </Badge>
                        ) : null}
                        {a.waiting_farmers ? (
                          <Badge className="border-red-200 bg-white text-red-700">
                            {a.waiting_farmers} farmers waiting
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-soil-800">{a.title}</p>
                      <p className="mt-0.5 text-xs text-soil-600">{a.detail}</p>
                      {a.engine_hours && a.service_due_hours && (
                        <p className="mt-1 text-xs font-medium text-soil-700">
                          Engine hrs: {a.engine_hours} / Due at {a.service_due_hours}
                        </p>
                      )}
                    </div>
                    {!a.resolved && (
                      <button
                        type="button"
                        onClick={() => handleResolve(a)}
                        className="btn-secondary shrink-0 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />{" "}
                        {a.service_locked ? "Log Service & Unlock" : "Log Service / Resolve"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Spare Parts Store */}
            <div className="card p-5">
              <div className="mb-3 flex items-center gap-2">
                <Package className="h-5 w-5 text-dharti-800" />
                <h2 className="text-base font-bold text-soil-900">Spare Parts Stock</h2>
              </div>
              <div className="space-y-2.5">
                {spares.map((s) => {
                  const low = s.in_stock < s.min_stock;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded-xl border border-soil-100 bg-soil-50/70 px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-soil-900">{s.name}</p>
                        <p className="text-xs text-soil-500">
                          {s.machine_fit} • {formatINR(s.unit_cost_paise)}/unit
                        </p>
                      </div>
                      <Badge
                        className={
                          s.in_stock === 0
                            ? "border-red-200 bg-red-100 text-red-800"
                            : low
                            ? "border-harvest-200 bg-harvest-100 text-harvest-800"
                            : "border-dharti-200 bg-dharti-100 text-dharti-800"
                        }
                      >
                        {s.in_stock === 0 ? "Out of stock" : `${s.in_stock} left (min ${s.min_stock})`}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Operator Hours & Pay */}
            <div className="card p-5">
              <div className="mb-3 flex items-center gap-2">
                <Users className="h-5 w-5 text-dharti-800" />
                <h2 className="text-base font-bold text-soil-900">Operator Hours & Pay</h2>
              </div>
              <div className="space-y-2.5">
                {payroll.map((op) => (
                  <div
                    key={op.id}
                    className="flex items-center justify-between rounded-xl border border-soil-100 bg-soil-50/70 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-soil-900">{op.name}</p>
                      <p className="text-xs text-soil-500">
                        {op.hours_this_season} hrs × {formatINR(op.rate_per_hour_paise)}/hr
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-soil-900">
                        {formatINR(op.payable_paise)}
                      </p>
                      <Badge
                        className={
                          op.status === "settled"
                            ? "border-dharti-200 bg-dharti-100 text-dharti-800"
                            : op.status === "part_paid"
                            ? "border-harvest-200 bg-harvest-100 text-harvest-800"
                            : "border-red-200 bg-red-100 text-red-800"
                        }
                      >
                        {op.status.replace("_", " ")}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-soil-200 bg-white p-4 text-xs text-soil-600">
            <Wrench className="mr-1.5 inline h-4 w-4 text-dharti-800" />
            <strong>Harvest Stubble Rule:</strong> After every wheat harvest booking, prompt office staff to schedule a Straw Reaper follow-up so farmers avoid burning stubble and protect their Kisan Samman Nidhi & MSP eligibility.
          </div>
        </div>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </AppShell>
  );
}

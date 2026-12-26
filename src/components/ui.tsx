"use client";

import React from "react";
import { AlertTriangle, Inbox, Loader2, X } from "lucide-react";
import { cn } from "@/lib/format";

export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        className
      )}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
  hindiSubtitle,
}: {
  title: string;
  subtitle?: string;
  hindiSubtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-soil-900 sm:text-3xl">
          {title}
        </h1>
        {hindiSubtitle && (
          <p className="mt-0.5 font-hindi text-sm font-medium text-dharti-800">
            {hindiSubtitle}
          </p>
        )}
        {subtitle && (
          <p className="mt-1 text-sm text-soil-600">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-3 py-16 text-soil-600">
      <Loader2 className="h-7 w-7 animate-spin text-dharti-700" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="card flex flex-col items-center justify-center gap-3 border-red-200 bg-red-50/60 px-6 py-12 text-center">
      <AlertTriangle className="h-7 w-7 text-red-600" />
      <div>
        <p className="text-sm font-semibold text-red-900">Something went wrong</p>
        <p className="mt-1 text-sm text-red-700">{message}</p>
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary mt-1">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-soil-100 text-soil-500">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="mt-2 text-base font-semibold text-soil-900">{title}</h3>
      <p className="max-w-sm text-sm text-soil-600">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-soil-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div
        className={cn(
          "max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-soil-200 bg-white shadow-elevated sm:rounded-2xl",
          maxWidth
        )}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-soil-100 bg-white/95 px-5 py-4 backdrop-blur">
          <div>
            <h2 className="text-lg font-bold text-soil-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-soil-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-soil-500 transition hover:bg-soil-100 hover:text-soil-900"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Toast({
  message,
  tone = "success",
  onClose,
}: {
  message: string | null;
  tone?: "success" | "warning" | "error";
  onClose: () => void;
}) {
  if (!message) return null;
  const styles =
    tone === "error"
      ? "bg-red-800 text-white"
      : tone === "warning"
      ? "bg-harvest-700 text-white"
      : "bg-dharti-800 text-white";
  return (
    <div className="no-print fixed bottom-20 right-4 z-50 sm:bottom-6 sm:right-6">
      <div className={cn("flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-elevated", styles)}>
        <span>{message}</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-0.5 opacity-80 hover:opacity-100"
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

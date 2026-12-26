"use client";

import React from "react";
import { cn } from "@/lib/format";

function WheatLeafMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
    >
      {/* Left leaf */}
      <path
        d="M30 48C20 46 13 38 12 26C22 26 30 33 30 48Z"
        fill="currentColor"
        opacity="0.92"
      />
      {/* Right leaf */}
      <path
        d="M34 48C44 46 51 38 52 26C42 26 34 33 34 48Z"
        fill="currentColor"
        opacity="0.92"
      />
      {/* Center wheat stalk & grains */}
      <path
        d="M32 11C28 16 28 22 32 27C36 22 36 16 32 11Z"
        fill="currentColor"
      />
      <path
        d="M31 28L23 22C23 27 26 32 31 34V28Z"
        fill="currentColor"
      />
      <path
        d="M33 28L41 22C41 27 38 32 33 34V28Z"
        fill="currentColor"
      />
      <path
        d="M31 35L24 30C24 35 27 39 31 41V35Z"
        fill="currentColor"
      />
      <path
        d="M33 35L40 30C40 35 37 39 33 41V35Z"
        fill="currentColor"
      />
      <rect x="30.8" y="25" width="2.4" height="27" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export function SplashLoader({
  label = "Grow Smarter",
  fullScreen = true,
}: {
  label?: string;
  fullScreen?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-between bg-[#fafaf8] px-6 text-center",
        fullScreen ? "fixed inset-0 z-50 py-14" : "card py-14"
      )}
    >
      {/* Top spacer for vertical balance in fullscreen */}
      {fullScreen ? <div className="h-8" /> : null}

      {/* Concentric Green Pulse Emblem */}
      <div className="relative flex flex-col items-center">
        <div className="relative flex h-40 w-40 items-center justify-center">
          {/* Outer ring */}
          <span className="absolute inset-0 animate-ping rounded-full bg-dharti-600/15 [animation-duration:2.4s]" />
          <span className="absolute inset-2 rounded-full bg-dharti-700/15" />
          {/* Middle ring */}
          <span className="absolute inset-6 rounded-full bg-dharti-700/30" />
          {/* Inner solid forest-green circle */}
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-dharti-700 to-dharti-900 text-white shadow-elevated">
            <WheatLeafMark className="h-12 w-12" />
          </div>
        </div>

        {!fullScreen && label && (
          <p className="mt-5 text-sm font-medium text-soil-600">{label}</p>
        )}
      </div>

      {/* Bottom Brand Wordmark (matches reference layout) */}
      <div className={cn("flex flex-col items-center", !fullScreen && "mt-8")}>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-dharti-800 text-white">
            <WheatLeafMark className="h-5 w-5" />
          </div>
          <span className="text-2xl font-extrabold italic tracking-tight">
            <span className="text-harvest-500">Dharti</span>
            <span className="text-dharti-800">Rentals</span>
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2.5 text-[11px] font-medium tracking-wide text-soil-500">
          <span className="h-px w-8 bg-red-300/80" />
          <span>{fullScreen ? label : "Grow Smarter"}</span>
          <span className="h-px w-8 bg-red-300/80" />
        </div>
      </div>
    </div>
  );
}

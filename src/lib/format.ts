import type { ServiceCode, BookingStatus, BillStatus, CrmTicketStage, UserRole } from "./types";

/**
 * Formats integer paise from the backend into INR string.
 * Example: 270000 -> "₹2,700"
 */
export function formatINR(paise: number, showDecimals = false): string {
  const rupees = (paise || 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: showDecimals ? 2 : 0,
    minimumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

/**
 * Formats ISO timestamp (+05:30) into readable time string (e.g. "06:00 AM")
 */
export function formatTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

/**
 * Formats ISO date/timestamp into short Indian date (e.g. "20 Jun 2027")
 */
export function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export const SERVICE_META: Record<
  ServiceCode,
  {
    label: string;
    labelHi: string;
    rateLabel: string;
    shortLabel: string;
    color: string;
  }
> = {
  rotavator: {
    label: "Tractor + Rotavator",
    labelHi: "ट्रैक्टर + रोटावेटर",
    rateLabel: "₹1,000 / hour",
    shortLabel: "Rotavator",
    color: "bg-dharti-100 text-dharti-800 border-dharti-200",
  },
  seed_drill: {
    label: "Seed Drill",
    labelHi: "सीड ड्रिल (बुवाई)",
    rateLabel: "₹900 / acre",
    shortLabel: "Seed Drill",
    color: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  harvester: {
    label: "Combine Harvester",
    labelHi: "कंबाइन हार्वेस्टर",
    rateLabel: "₹2,000 / acre",
    shortLabel: "Harvester",
    color: "bg-harvest-100 text-harvest-800 border-harvest-200",
  },
  small_tool: {
    label: "Small Tools (Sprayer / Pump)",
    labelHi: "छोटे उपकरण (स्प्रेयर / पंप)",
    rateLabel: "₹300 / day + ₹1,000 deposit",
    shortLabel: "Small Tool",
    color: "bg-sky-100 text-sky-800 border-sky-200",
  },
  straw_reaper: {
    label: "Straw Reaper",
    labelHi: "स्ट्रॉ रीपर (भूसा मशीन)",
    rateLabel: "Rate set by office",
    shortLabel: "Straw Reaper",
    color: "bg-orange-100 text-orange-800 border-orange-200",
  },
};

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; labelHi: string; className: string }
> = {
  pending: {
    label: "Pending",
    labelHi: "बाकी",
    className: "bg-harvest-100 text-harvest-800 border-harvest-200",
  },
  confirmed: {
    label: "Confirmed",
    labelHi: "पक्का",
    className: "bg-sky-100 text-sky-800 border-sky-200",
  },
  in_progress: {
    label: "In Progress",
    labelHi: "चालू है",
    className: "bg-dharti-100 text-dharti-800 border-dharti-200",
  },
  completed: {
    label: "Completed",
    labelHi: "पूरा हुआ",
    className: "bg-soil-100 text-soil-700 border-soil-200",
  },
  cancelled: {
    label: "Cancelled",
    labelHi: "रद्द",
    className: "bg-red-100 text-red-800 border-red-200",
  },
};

export const BILL_STATUS_META: Record<
  BillStatus,
  { label: string; className: string }
> = {
  unpaid: {
    label: "Unpaid",
    className: "bg-red-100 text-red-800 border-red-200",
  },
  part_paid: {
    label: "Part Paid",
    className: "bg-harvest-100 text-harvest-800 border-harvest-200",
  },
  paid: {
    label: "Paid",
    className: "bg-dharti-100 text-dharti-800 border-dharti-200",
  },
};

export const CRM_STAGE_META: Record<
  CrmTicketStage,
  { label: string; labelHi: string; actionLabel: string; className: string }
> = {
  registration_initiated: {
    label: "Registration Initiated",
    labelHi: "अनुरोध दर्ज",
    actionLabel: "Confirm & Assign",
    className: "bg-harvest-100 text-harvest-800 border-harvest-200",
  },
  request_in_progress: {
    label: "Request in Progress",
    labelHi: "कार्य प्रगति पर",
    actionLabel: "Record Job",
    className: "bg-sky-100 text-sky-800 border-sky-200",
  },
  completed: {
    label: "Completed",
    labelHi: "पूरा हुआ",
    actionLabel: "View Bill",
    className: "bg-dharti-100 text-dharti-800 border-dharti-200",
  },
  cancelled: {
    label: "Cancelled",
    labelHi: "रद्द (बिना बिल)",
    actionLabel: "Closed",
    className: "bg-soil-100 text-soil-600 border-soil-200",
  },
};

export const ROLE_META: Record<
  UserRole,
  { label: string; desc: string; homePath: string }
> = {
  owner: {
    label: "Owner",
    desc: "Business numbers, machine profitability, dues & bills (view)",
    homePath: "/dashboard",
  },
  manager: {
    label: "Manager",
    desc: "Full operations: dashboard, farmers, bookings, schedule, diesel & bills",
    homePath: "/dashboard",
  },
  staff: {
    label: "Office Staff",
    desc: "Bookings, farmers, schedule, small tools check-out/in & payments",
    homePath: "/bookings",
  },
  operator: {
    label: "Operator",
    desc: "Phone-first field jobs with Hindi labels, meters, photo & diesel log",
    homePath: "/operator",
  },
};

export function cn(...classes: Array<string | false | undefined | null>) {
  return classes.filter(Boolean).join(" ");
}

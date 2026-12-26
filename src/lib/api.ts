// Single API client for Dharti Agri Rentals.
// - Reads NEXT_PUBLIC_API_BASE_URL from .env.local
// - Automatically switches between in-memory mock data and live FastAPI backend
// - Always attaches Firebase ID token as Authorization: Bearer <token> in live mode
// - Emulates backend business rules (pricing, paise, 409 slot_taken, bill generation)
//   inside mock mode ONLY so UI components never calculate prices or availability.

import { getFirebaseAuth } from "./firebase";
import {
  DEMO_USERS,
  INITIAL_ALERTS,
  INITIAL_BILLS,
  INITIAL_CRM_TICKETS,
  INITIAL_FARMERS,
  INITIAL_FARMER_CONFIRMS,
  INITIAL_INBOX,
  INITIAL_JOBS,
  INITIAL_PAYROLL,
  INITIAL_PENDING_USERS,
  INITIAL_RESOURCES,
  INITIAL_SCHEDULE,
  INITIAL_SPARES,
  INITIAL_TOOL_RENTALS,
  VILLAGES,
  buildDashboard,
} from "./mock-data";
import type {
  AvailabilityResponse,
  Bill,
  BookingConflictError,
  BookingResponse,
  BreakdownRequest,
  CompleteJobRequest,
  CreateBookingRequest,
  CreateFarmerRequest,
  CreateFieldRequest,
  CreatePaymentRequest,
  CrmBookingTicket,
  CrmTicketStage,
  DashboardRange,
  DashboardResponse,
  DieselEntryRequest,
  Farmer,
  FarmerConfirmDetails,
  Field,
  InboxMessage,
  JobRecord,
  MaintenanceAlert,
  MeResponse,
  OperatorPayroll,
  PatchBookingRequest,
  PendingUser,
  Resource,
  ScheduleResponse,
  ServiceCode,
  SparePart,
  StartJobRequest,
  ToolCheckInRequest,
  ToolCheckOutRequest,
  ToolRental,
  UserRole,
  Village,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://localhost:8000/api/v1";

export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;
  constructor(status: number, message: string, data?: unknown, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

// ---------- In-memory mock database (cloned once per browser session) ----------
const mockState: {
  farmers: Farmer[];
  crmTickets: CrmBookingTicket[];
  farmerConfirms: Record<string, FarmerConfirmDetails>;
  resources: Resource[];
  schedule: ScheduleResponse;
  jobs: JobRecord[];
  tools: ToolRental[];
  bills: Bill[];
  inbox: InboxMessage[];
  alerts: MaintenanceAlert[];
  spares: SparePart[];
  payroll: OperatorPayroll[];
  pendingUsers: PendingUser[];
  nextId: number;
} = {
  farmers: structuredClone(INITIAL_FARMERS),
  crmTickets: structuredClone(INITIAL_CRM_TICKETS),
  farmerConfirms: structuredClone(INITIAL_FARMER_CONFIRMS),
  resources: structuredClone(INITIAL_RESOURCES),
  schedule: structuredClone(INITIAL_SCHEDULE),
  jobs: structuredClone(INITIAL_JOBS),
  tools: structuredClone(INITIAL_TOOL_RENTALS),
  bills: structuredClone(INITIAL_BILLS),
  inbox: structuredClone(INITIAL_INBOX),
  alerts: structuredClone(INITIAL_ALERTS),
  spares: structuredClone(INITIAL_SPARES),
  payroll: structuredClone(INITIAL_PAYROLL),
  pendingUsers: structuredClone(INITIAL_PENDING_USERS),
  nextId: 600,
};

let tokenGetter: () => Promise<string | null> = async () => null;
let activeMockRole: UserRole = "manager";
let demoSessionActive = false;

export function configureApiAuth(getter: () => Promise<string | null>) {
  tokenGetter = getter;
}

export function setMockRole(role: UserRole, isDemoSession = false) {
  activeMockRole = role;
  demoSessionActive = isDemoSession;
}

function shouldUseMock(): boolean {
  return USE_MOCK || demoSessionActive;
}

async function delay(ms = 180) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const auth = getFirebaseAuth();
  let token: string | null = null;
  if (auth?.currentUser) {
    token = await auth.currentUser.getIdToken();
  } else {
    token = await tokenGetter();
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const effectiveBase =
    typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1" &&
    (API_BASE_URL.includes("localhost") || API_BASE_URL.includes("127.0.0.1"))
      ? "/api/v1"
      : API_BASE_URL;

  const res = await fetch(`${effectiveBase}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail =
      data && typeof data.detail === "object" && data.detail !== null
        ? (data.detail as Record<string, unknown>)
        : null;
    const code =
      (data?.error as string | undefined) ||
      (detail?.error as string | undefined) ||
      (typeof data?.detail === "string" ? data.detail : undefined);
    const msg =
      (data?.message as string | undefined) ||
      (detail?.message as string | undefined) ||
      (typeof data?.detail === "string" ? data.detail : undefined) ||
      code ||
      `Request failed (${res.status})`;

    if (res.status === 401 && typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.replace("/login");
    }

    throw new ApiError(res.status, msg, data, code);
  }

  return data as T;
}

const request = apiFetch;

// ---------- Service rate calculator (emulates FastAPI backend ONLY inside mock) ----------
function mockEstimatePaise(service: ServiceCode, areaAcres: number, hours = 3, isGroup = false): number {
  switch (service) {
    case "rotavator":
      return hours * 100000;
    case "seed_drill":
      return Math.round(areaAcres * (isGroup ? 82000 : 90000));
    case "harvester":
      return Math.round(areaAcres * 200000);
    case "small_tool":
      return 30000;
    case "straw_reaper":
      return Math.round(areaAcres * 70000);
  }
}

export const api = {
  // GET /me
  async getMe(): Promise<MeResponse> {
    if (!shouldUseMock()) return request<MeResponse>("/me");
    await delay(100);
    return DEMO_USERS[activeMockRole];
  },

  // GET /villages
  async getVillages(): Promise<Village[]> {
    if (!shouldUseMock()) return request<Village[]>("/villages");
    await delay(80);
    return VILLAGES;
  },

  // GET /resources
  async getResources(): Promise<Resource[]> {
    if (!shouldUseMock()) return request<Resource[]>("/resources");
    await delay(80);
    return [...mockState.resources];
  },

  // GET /farmers?q=
  async getFarmers(query = ""): Promise<Farmer[]> {
    if (!shouldUseMock()) {
      const qs = query ? `?q=${encodeURIComponent(query)}` : "";
      return request<Farmer[]>(`/farmers${qs}`);
    }
    await delay(120);
    const q = query.trim().toLowerCase();
    if (!q) return [...mockState.farmers];
    return mockState.farmers.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.phone.includes(q) ||
        f.village.toLowerCase().includes(q) ||
        (f.group_name?.toLowerCase().includes(q) ?? false)
    );
  },

  // GET /farmers/{id}
  async getFarmer(id: number): Promise<Farmer> {
    if (!shouldUseMock()) return request<Farmer>(`/farmers/${id}`);
    await delay(100);
    const found = mockState.farmers.find((f) => f.id === id);
    if (!found) throw new ApiError(404, "Farmer not found");
    return found;
  },

  // POST /farmers
  async createFarmer(payload: CreateFarmerRequest): Promise<Farmer> {
    if (!shouldUseMock()) {
      return request<Farmer>("/farmers", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await delay(200);
    const village = VILLAGES.find((v) => v.id === payload.village_id) ?? VILLAGES[0];
    const farmer: Farmer = {
      id: ++mockState.nextId,
      name: payload.name,
      phone: payload.phone,
      village: village.name,
      village_id: village.id,
      is_group: payload.is_group,
      group_name: payload.group_name,
      due_paise: 0,
      fields: [],
      history: [],
    };
    mockState.farmers.unshift(farmer);
    return farmer;
  },

  // POST /fields
  async createField(payload: CreateFieldRequest): Promise<Field> {
    if (!shouldUseMock()) {
      return request<Field>("/fields", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await delay(200);
    const farmer = mockState.farmers.find((f) => f.id === payload.farmer_id);
    if (!farmer) throw new ApiError(404, "Farmer not found");
    const village = VILLAGES.find((v) => v.id === payload.village_id) ?? VILLAGES[0];
    const area_acres =
      payload.unit === "bigha"
        ? Number((payload.area_value * village.bigha_to_acre_factor).toFixed(2))
        : Number(payload.area_value.toFixed(2));
    const field: Field = {
      id: ++mockState.nextId,
      farmer_id: farmer.id,
      label: payload.label,
      village: village.name,
      village_id: village.id,
      area_acres,
      original_input: `${payload.area_value} ${payload.unit}${payload.area_value !== 1 ? "s" : ""}`,
      crop: payload.crop,
    };
    farmer.fields.push(field);
    return field;
  },

  // GET /availability?service=&date=&village_id=&hours=&field_id=&days=&tool_kind=
  async getAvailability(params: {
    service: ServiceCode;
    date: string;
    village_id?: number;
    field_id?: number;
    hours?: number;
    days?: number;
    tool_kind?: "sprayer" | "water_pump";
  }): Promise<AvailabilityResponse> {
    if (!shouldUseMock()) {
      const qs = new URLSearchParams({
        service: params.service,
        date: params.date,
      });
      if (params.village_id !== undefined && Number.isFinite(params.village_id)) {
        qs.set("village_id", String(params.village_id));
      }
      if (params.service === "small_tool") {
        qs.set("days", String(params.days ?? 1));
        qs.set("tool_kind", params.tool_kind ?? "sprayer");
      } else {
        if (params.field_id !== undefined && Number.isFinite(params.field_id)) {
          qs.set("field_id", String(params.field_id));
        }
        if (params.hours !== undefined && Number.isFinite(params.hours)) {
          qs.set("hours", String(params.hours));
        }
      }
      return request<AvailabilityResponse>(`/availability?${qs.toString()}`);
    }
    await delay(220);
    const village = VILLAGES.find((v) => v.id === params.village_id) ?? VILLAGES[0];
    const hours = params.hours ?? 3;
    const baseHours = [6, 9, 12, 15];
    const slots = baseHours.map((startH, idx) => {
      const endH = startH + hours;
      const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
      return {
        start_at: `${params.date}T${pad(startH)}:00:00+05:30`,
        end_at: `${params.date}T${pad(endH)}:00:00+05:30`,
        travel_min: village.travel_min,
        resources_preview:
          params.service === "harvester"
            ? ["Combine Harvester 2", "Harish Kumar"]
            : params.service === "straw_reaper"
            ? ["Tractor 5", "Straw Reaper 1", "Santosh Bairagi"]
            : params.service === "small_tool"
            ? ["Battery Sprayer #09"]
            : [`Tractor ${idx % 2 === 0 ? 2 : 5}`, params.service === "seed_drill" ? "Seed Drill 3" : "Rotavator 2", idx % 2 === 0 ? "Mahendra Singh" : "Santosh Bairagi"],
      };
    });
    return { slots, service: params.service, date: params.date };
  },

  // POST /bookings (handles 409 slot_taken)
  async createBooking(payload: CreateBookingRequest): Promise<BookingResponse> {
    if (!shouldUseMock()) {
      const raw = await request<BookingResponse>("/bookings", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return {
        ...raw,
        hindi_confirmation: raw.hindi_confirmation ?? raw.hindi_message,
      };
    }
    await delay(260);
    if (payload.simulate_conflict) {
      const startDate = new Date(payload.start_at);
      const nextFree = new Date(startDate.getTime() + 5.5 * 60 * 60 * 1000);
      const err: BookingConflictError = {
        error: "slot_taken",
        message: "Tractor 3 is already booked for this time window.",
        next_free: nextFree.toISOString().replace("Z", "+05:30").replace(/\.\d{3}/, ""),
      };
      throw new ApiError(409, err.message, err);
    }

    const farmer = mockState.farmers.find((f) => f.id === payload.farmer_id);
    const field = farmer?.fields.find((fl) => fl.id === payload.field_id);
    if (!farmer || !field) throw new ApiError(400, "Invalid farmer or field");

    const id = ++mockState.nextId;
    const estimate_paise = mockEstimatePaise(payload.service, field.area_acres, payload.hours ?? 3, farmer.is_group);
    const resources =
      payload.service === "harvester"
        ? ["Combine Harvester 2", "Harish Kumar"]
        : payload.service === "small_tool"
        ? ["Battery Sprayer #09"]
        : ["Tractor 2", payload.service === "seed_drill" ? "Seed Drill 3" : "Rotavator 2", "Mahendra Singh"];

    const hindiService =
      payload.service === "seed_drill"
        ? "सीड ड्रिल"
        : payload.service === "rotavator"
        ? "ट्रैक्टर + रोटावेटर"
        : payload.service === "harvester"
        ? "कंबाइन हार्वेस्टर"
        : payload.service === "straw_reaper"
        ? "स्ट्रॉ रीपर"
        : "छोटा उपकरण";

    const booking: BookingResponse = {
      id,
      status: "confirmed",
      estimate_paise,
      resources,
      start_at: payload.start_at,
      farmer_name: farmer.name,
      village: field.village,
      field_label: field.label,
      service: payload.service,
      hindi_confirmation: `नमस्ते ${farmer.name}, आपकी ${hindiService} बुकिंग (#${id}) ${field.label} (${field.area_acres} एकड़, ${field.village}) के लिए पक्की हो गई है। अनुमानित राशि: ₹${(estimate_paise / 100).toLocaleString("en-IN")} (GST नहीं)। — धरती एग्री रेंटल्स`,
    };

    mockState.schedule.queue.push({
      booking_id: id,
      queue_position: mockState.schedule.queue.length + 1,
      farmer_id: farmer.id,
      farmer_name: farmer.name,
      farmer_phone: farmer.phone,
      village: field.village,
      field_label: field.label,
      area_acres: field.area_acres,
      crop: field.crop,
      service: payload.service,
      start_at: payload.start_at,
      end_at: new Date(new Date(payload.start_at).getTime() + (payload.hours ?? 3) * 3600000).toISOString(),
      travel_min: VILLAGES.find((v) => v.id === field.village_id)?.travel_min ?? 25,
      status: "confirmed",
      resources: resources.slice(0, 2),
      operator_id: 6,
      operator_name: resources[resources.length - 1] || "Mahendra Singh",
      estimate_paise,
      is_group: farmer.is_group,
    });

    farmer.history = farmer.history ?? [];
    farmer.history.unshift({
      booking_id: id,
      date: payload.start_at,
      service: payload.service,
      field_label: field.label,
      status: "confirmed",
      amount_paise: estimate_paise,
    });

    return booking;
  },

  // PATCH /bookings/{id}
  async patchBooking(id: number, payload: PatchBookingRequest): Promise<void> {
    if (!shouldUseMock()) {
      await request(`/bookings/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      return;
    }
    await delay(200);
    const idx = mockState.schedule.queue.findIndex((q) => q.booking_id === id);
    if (idx === -1) throw new ApiError(404, "Booking not found");
    const item = mockState.schedule.queue[idx];
    if (payload.status) item.status = payload.status;
    if (payload.priority_reason) item.priority_note = payload.priority_reason;
    if (payload.queue_position !== undefined) {
      const targetIdx = Math.max(0, Math.min(mockState.schedule.queue.length - 1, payload.queue_position - 1));
      mockState.schedule.queue.splice(idx, 1);
      mockState.schedule.queue.splice(targetIdx, 0, item);
      mockState.schedule.queue.forEach((q, i) => {
        q.queue_position = i + 1;
      });
    }
  },

  // GET /schedule?date=
  async getSchedule(date: string): Promise<ScheduleResponse> {
    if (!shouldUseMock()) {
      // Backend returns { date, items, waiting_queue }; normalize to frontend ScheduleResponse
      const raw = await request<{
        date: string;
        queue?: ScheduleResponse["queue"];
        resources?: ScheduleResponse["resources"];
        operators?: ScheduleResponse["operators"];
        items?: {
          booking_id: number;
          farmer_name: string;
          village?: string | null;
          field_label?: string | null;
          area_acres?: number | null;
          service: ServiceCode;
          status: ScheduleResponse["queue"][number]["status"];
          start_at: string;
          end_at: string;
          travel_minutes?: number;
          priority?: number;
          resources?: string[];
          confirm_token?: string | null;
        }[];
        waiting_queue?: {
          booking_id: number;
          farmer_name: string;
          village?: string | null;
          service: ServiceCode;
          status: ScheduleResponse["queue"][number]["status"];
          priority?: number;
          requested_at: string;
        }[];
      }>(`/schedule?date=${encodeURIComponent(date)}`);

      if (Array.isArray(raw.queue) && Array.isArray(raw.resources) && Array.isArray(raw.operators)) {
        return raw as ScheduleResponse;
      }

      const items = raw.items ?? [];
      const waiting = raw.waiting_queue ?? [];
      const queue: ScheduleResponse["queue"] = [
        ...items.map((it, idx) => ({
          booking_id: it.booking_id,
          queue_position: idx + 1,
          farmer_id: 0,
          farmer_name: it.farmer_name,
          farmer_phone: "",
          village: it.village ?? "",
          field_label: it.field_label ?? "—",
          area_acres: it.area_acres ?? 0,
          crop: "—",
          service: it.service,
          start_at: it.start_at,
          end_at: it.end_at,
          travel_min: it.travel_minutes ?? 0,
          status: it.status,
          resources: it.resources ?? [],
          operator_id: 0,
          operator_name: (it.resources ?? []).slice(-1)[0] ?? "Operator",
          estimate_paise: 0,
          confirm_token: it.confirm_token ?? undefined,
        })),
        ...waiting.map((w, idx) => ({
          booking_id: w.booking_id,
          queue_position: items.length + idx + 1,
          farmer_id: 0,
          farmer_name: w.farmer_name,
          farmer_phone: "",
          village: w.village ?? "",
          field_label: "—",
          area_acres: 0,
          crop: "—",
          service: w.service,
          start_at: w.requested_at,
          end_at: w.requested_at,
          travel_min: 0,
          status: w.status,
          resources: [],
          operator_id: 0,
          operator_name: "Unassigned",
          estimate_paise: 0,
        })),
      ];

      // Build simple timeline blocks per assigned resource name
      const resMap = new Map<string, ScheduleResponse["resources"][number]>();
      items.forEach((it) => {
        const startH = new Date(it.start_at).getHours() + new Date(it.start_at).getMinutes() / 60;
        const endH = new Date(it.end_at).getHours() + new Date(it.end_at).getMinutes() / 60;
        for (const rName of it.resources ?? []) {
          if (!resMap.has(rName)) {
            resMap.set(rName, {
              resource_id: resMap.size + 1,
              resource_name: rName,
              resource_type: rName.toLowerCase().includes("harvester")
                ? "harvester"
                : rName.toLowerCase().includes("tractor")
                ? "tractor"
                : rName.toLowerCase().includes("drill")
                ? "seed_drill"
                : rName.toLowerCase().includes("rotavator")
                ? "rotavator"
                : rName.toLowerCase().includes("reaper")
                ? "straw_reaper"
                : "operator",
              status: "busy",
              slots: [],
            });
          }
          resMap.get(rName)!.slots.push({
            start_hour: Math.max(6, startH),
            end_hour: Math.min(20, Math.max(startH + 0.5, endH)),
            label: `${it.farmer_name} (${it.service})`,
            village: it.village ?? undefined,
            kind: "job",
          });
        }
      });

      const opCounts = new Map<string, number>();
      items.forEach((it) => {
        const opName = (it.resources ?? []).slice(-1)[0];
        if (opName) opCounts.set(opName, (opCounts.get(opName) ?? 0) + 1);
      });
      const operators: ScheduleResponse["operators"] = Array.from(opCounts.entries()).map(
        ([name, count], idx) => ({
          id: idx + 1,
          name,
          status: "on_job",
          jobs_today: count,
        })
      );

      return {
        date: raw.date ?? date,
        queue,
        resources: Array.from(resMap.values()),
        operators,
      };
    }
    await delay(160);
    return {
      ...structuredClone(mockState.schedule),
      date,
    };
  },

  // Operator jobs list (derived from GET /schedule for today + tomorrow in IST)
  async getOperatorJobs(): Promise<JobRecord[]> {
    if (!shouldUseMock()) {
      const fmtIst = (d: Date) =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(d);
      const now = new Date();
      const dates = Array.from({ length: 7 }, (_, offset) =>
        fmtIst(new Date(now.getTime() + offset * 86400000))
      );

      const schedules = await Promise.all(dates.map((d) => api.getSchedule(d)));

      const seen = new Set<number>();
      const combined = schedules
        .flatMap((s) => s.queue ?? [])
        .filter((q) => {
          if (seen.has(q.booking_id)) return false;
          seen.add(q.booking_id);
          return true;
        });

      return combined.map((q) => ({
        booking_id: q.booking_id,
        farmer_name: q.farmer_name,
        farmer_phone: q.farmer_phone,
        village: q.village,
        village_hi: VILLAGES.find((v) => v.name === q.village)?.name_hi ?? q.village,
        field_label: q.field_label,
        area_acres: q.area_acres,
        crop: q.crop,
        service: q.service,
        tractor_name: q.resources[0] ?? "Tractor",
        implement_name: q.resources[1],
        operator_name: q.operator_name,
        scheduled_at: q.start_at,
        status: q.status === "in_progress" ? "in_progress" : q.status === "completed" ? "completed" : "confirmed",
        confirm_token: q.confirm_token,
      }));
    }
    await delay(140);
    return structuredClone(mockState.jobs);
  },

  // POST /jobs/{booking_id}/location (operator pre-start or at-start GPS check-in)
  async shareJobLocation(
    bookingId: number,
    payload: { lat: number; lng: number; stage?: "arriving" | "at_start" }
  ): Promise<{
    booking_id: number;
    operator_name: string;
    stage: string;
    lat: number;
    lng: number;
    distance_km?: number | null;
    captured_at: string;
    map_url: string;
  }> {
    if (!shouldUseMock()) {
      return request(`/jobs/${bookingId}/location`, {
        method: "POST",
        body: JSON.stringify({
          lat: payload.lat,
          lng: payload.lng,
          stage: payload.stage ?? "arriving",
        }),
      });
    }
    await delay(150);
    return {
      booking_id: bookingId,
      operator_name: "Operator",
      stage: payload.stage ?? "arriving",
      lat: payload.lat,
      lng: payload.lng,
      distance_km: 0.3,
      captured_at: new Date().toISOString(),
      map_url: `https://www.google.com/maps?q=${payload.lat},${payload.lng}`,
    };
  },

  // POST /jobs/{booking_id}/start
  async startJob(bookingId: number, payload: StartJobRequest): Promise<JobRecord> {
    if (!shouldUseMock()) {
      const res = await request<{ booking_id: number; status: string; meter_start: number }>(
        `/jobs/${bookingId}/start`,
        {
          method: "POST",
          body: JSON.stringify({
            meter_start: payload.start_meter,
            lat: payload.lat,
            lng: payload.lng,
          }),
        }
      );
      return {
        booking_id: res.booking_id,
        farmer_name: "",
        farmer_phone: "",
        village: "",
        village_hi: "",
        field_label: "",
        area_acres: 0,
        crop: "",
        service: "seed_drill",
        tractor_name: "",
        operator_name: "",
        scheduled_at: new Date().toISOString(),
        status: "in_progress",
        start_meter: res.meter_start,
      };
    }
    await delay(200);
    const job = mockState.jobs.find((j) => j.booking_id === bookingId);
    if (!job) throw new ApiError(404, "Job not found");
    job.status = "in_progress";
    job.start_meter = payload.start_meter;
    return structuredClone(job);
  },

  // POST /jobs/{booking_id}/complete
  async completeJob(bookingId: number, payload: CompleteJobRequest): Promise<JobRecord> {
    if (!shouldUseMock()) {
      const res = await request<{
        booking_id: number;
        meter_start: number;
        meter_end: number;
        acres_done?: number | null;
        stuck_minutes: number;
        photo_url?: string | null;
      }>(`/jobs/${bookingId}/complete`, {
        method: "POST",
        body: JSON.stringify({
          meter_end: payload.end_meter,
          acres_done: payload.acres_covered,
          stuck_minutes: payload.stuck_minutes ?? 0,
          photo_url: payload.photo_preview_url || null,
        }),
      });
      return {
        booking_id: res.booking_id,
        farmer_name: "",
        farmer_phone: "",
        village: "",
        village_hi: "",
        field_label: "",
        area_acres: res.acres_done ?? 0,
        crop: "",
        service: "seed_drill",
        tractor_name: "",
        operator_name: "",
        scheduled_at: new Date().toISOString(),
        status: "awaiting_confirm",
        start_meter: res.meter_start,
        end_meter: res.meter_end,
        acres_covered: res.acres_done ?? payload.acres_covered,
        stuck_minutes: res.stuck_minutes,
        photo_url: res.photo_url ?? undefined,
      };
    }
    await delay(220);
    const job = mockState.jobs.find((j) => j.booking_id === bookingId);
    if (!job) throw new ApiError(404, "Job not found");
    job.end_meter = payload.end_meter;
    job.acres_covered = payload.acres_covered;
    job.stuck_minutes = payload.stuck_minutes;
    job.photo_url = payload.photo_preview_url || "field-photo-captured";
    job.status = "awaiting_confirm";
    return structuredClone(job);
  },

  // POST /jobs/{booking_id}/confirm
  async confirmJob(bookingId: number, farmerName = "Farmer"): Promise<{ job: JobRecord; bill: Bill }> {
    if (!shouldUseMock()) {
      const res = await request<{
        booking_id: number;
        status: string;
        confirmed_by_name: string;
        bill_id: number;
        total_paise: number;
      }>(`/jobs/${bookingId}/confirm`, {
        method: "POST",
        body: JSON.stringify({ farmer_name: farmerName }),
      });
      const bill: Bill = {
        id: res.bill_id,
        booking_id: bookingId,
        farmer_id: 0,
        farmer: res.confirmed_by_name,
        farmer_phone: "",
        village: "",
        date: new Date().toISOString().slice(0, 10),
        service: "seed_drill",
        lines: [],
        total_paise: res.total_paise,
        paid_paise: 0,
        due_paise: res.total_paise,
        status: "unpaid",
        payments: [],
        gst_note: "No GST (agricultural machinery hire)",
      };
      return {
        job: {
          booking_id: bookingId,
          farmer_name: res.confirmed_by_name,
          farmer_phone: "",
          village: "",
          village_hi: "",
          field_label: "",
          area_acres: 0,
          crop: "",
          service: "seed_drill",
          tractor_name: "",
          operator_name: "",
          scheduled_at: new Date().toISOString(),
          status: "completed",
          farmer_confirmed: true,
          bill_id: res.bill_id,
        },
        bill,
      };
    }
    await delay(240);
    const job = mockState.jobs.find((j) => j.booking_id === bookingId);
    if (!job) throw new ApiError(404, "Job not found");
    job.farmer_confirmed = true;
    job.status = "completed";

    const hrs =
      job.start_meter !== undefined && job.end_meter !== undefined
        ? Math.max(1, Number((job.end_meter - job.start_meter).toFixed(1)))
        : 3;
    const acres = job.acres_covered ?? job.area_acres;
    const amount_paise = mockEstimatePaise(job.service, acres, Math.round(hrs));
    const billId = ++mockState.nextId;
    job.bill_id = billId;

    const bill: Bill = {
      id: billId,
      booking_id: bookingId,
      farmer_id: mockState.farmers.find((f) => f.name === job.farmer_name)?.id ?? 12,
      farmer: job.farmer_name,
      farmer_phone: job.farmer_phone,
      village: job.village,
      date: new Date().toISOString(),
      service: job.service,
      lines: [
        {
          text:
            job.service === "rotavator"
              ? `Tractor + Rotavator (${job.field_label}) — ${hrs} meter hrs${job.stuck_minutes ? ` (${job.stuck_minutes}m stuck noted)` : ""}`
              : `${job.service === "seed_drill" ? "Seed Drill" : "Harvester"} (${job.field_label}) — ${acres} acres`,
          qty_label: job.service === "rotavator" ? `${hrs} hrs` : `${acres} acres`,
          amount_paise,
        },
      ],
      total_paise: amount_paise,
      paid_paise: 0,
      due_paise: amount_paise,
      status: "unpaid",
      gst_note: "No GST (agricultural machinery hire)",
      payments: [],
    };
    mockState.bills.unshift(bill);
    return { job: structuredClone(job), bill };
  },

  // POST /diesel
  async logDiesel(payload: DieselEntryRequest): Promise<{ ok: boolean }> {
    if (!shouldUseMock()) {
      await request("/diesel", {
        method: "POST",
        body: JSON.stringify({
          resource_id: payload.resource_id,
          booking_id: payload.booking_id ?? null,
          litres: payload.liters,
          amount_paise: payload.cost_paise ?? Math.round(payload.liters * 9500),
        }),
      });
      return { ok: true };
    }
    await delay(180);
    if (payload.booking_id) {
      const job = mockState.jobs.find((j) => j.booking_id === payload.booking_id);
      if (job) job.diesel_liters = (job.diesel_liters ?? 0) + payload.liters;
    }
    return { ok: true };
  },

  // POST /breakdowns
  async reportBreakdown(payload: BreakdownRequest): Promise<MaintenanceAlert> {
    if (!shouldUseMock()) {
      const res = await request<{
        id: number;
        resource_id: number;
        resource_name: string;
        note: string;
        reported_at: string;
        reassigned_count?: number;
        affected_bookings?: { booking_id: number; backup_assigned?: string | null }[];
      }>("/breakdowns", {
        method: "POST",
        body: JSON.stringify({
          resource_id: payload.resource_id,
          booking_id: payload.booking_id ?? null,
          note: payload.issue,
        }),
      });
      const reassigned = res.reassigned_count ?? 0;
      const totalAffected = (res.affected_bookings ?? []).length;
      const detail =
        reassigned > 0
          ? `${reassigned} upcoming job(s) auto-reassigned to backup machines; ${totalAffected} farmer(s) notified.`
          : `${totalAffected} waiting farmer(s) notified.`;
      return {
        id: res.id,
        resource_id: res.resource_id,
        resource_name: res.resource_name,
        kind: "breakdown",
        severity: payload.severity === "critical" ? "critical" : "warning",
        title: res.note,
        detail,
        waiting_farmers: Math.max(0, totalAffected - reassigned),
        reported_at: res.reported_at,
        resolved: false,
      };
    }
    await delay(200);
    const res = mockState.resources.find((r) => r.id === payload.resource_id);
    if (res) res.status = "maintenance";
    const alert: MaintenanceAlert = {
      id: ++mockState.nextId,
      resource_id: payload.resource_id,
      resource_name: res?.name ?? `Machine #${payload.resource_id}`,
      kind: "breakdown",
      severity: payload.severity === "critical" ? "critical" : "warning",
      title: payload.issue,
      detail: `Reported from field${payload.booking_id ? ` during booking #${payload.booking_id}` : ""}. Mechanic notified.`,
      waiting_farmers: 2,
      reported_at: new Date().toISOString(),
      resolved: false,
    };
    mockState.alerts.unshift(alert);
    return alert;
  },

  // Tools rental
  async getToolRentals(): Promise<ToolRental[]> {
    if (!shouldUseMock()) return request<ToolRental[]>("/tools");
    await delay(130);
    return structuredClone(mockState.tools);
  },

  // POST /tools/{booking_id}/out
  async checkOutTool(bookingId: number, payload: ToolCheckOutRequest): Promise<ToolRental> {
    if (!shouldUseMock()) {
      return request<ToolRental>(`/tools/${bookingId}/out`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await delay(200);
    const tool = mockState.tools.find((t) => t.booking_id === bookingId);
    const farmer = mockState.farmers.find((f) => f.id === payload.farmer_id);
    if (!tool || !farmer) throw new ApiError(404, "Tool or farmer not found");
    const now = new Date();
    const due = new Date(now.getTime() + payload.days_expected * 86400000);
    tool.farmer_id = farmer.id;
    tool.farmer_name = farmer.name;
    tool.farmer_phone = farmer.phone;
    tool.village = farmer.village;
    tool.checked_out_at = now.toISOString();
    tool.due_back_at = due.toISOString();
    tool.out_condition = payload.condition;
    tool.deposit_paise = payload.deposit_paise;
    tool.days_out = payload.days_expected;
    tool.late_days = 0;
    tool.status = "checked_out";
    tool.notes = payload.notes;
    return structuredClone(tool);
  },

  // POST /tools/{booking_id}/in
  async checkInTool(bookingId: number, payload: ToolCheckInRequest): Promise<ToolRental> {
    if (!shouldUseMock()) {
      return request<ToolRental>(`/tools/${bookingId}/in`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await delay(220);
    const tool = mockState.tools.find((t) => t.booking_id === bookingId);
    if (!tool) throw new ApiError(404, "Tool rental not found");
    const lateDays = tool.late_days ?? 0;
    const lateFeePaise = lateDays * tool.daily_rate_paise;
    const damagePaise = payload.damage_paise;
    const refundPaise = Math.max(0, tool.deposit_paise - damagePaise - lateFeePaise);
    tool.in_condition = payload.condition;
    tool.checked_in_at = new Date().toISOString();
    tool.late_fee_paise = lateFeePaise;
    tool.damage_deduction_paise = damagePaise;
    tool.refund_paise = refundPaise;
    tool.notes = payload.notes;
    tool.status = "returned";
    return structuredClone(tool);
  },

  // GET /bills?status=
  async getBills(status?: string): Promise<Bill[]> {
    if (!shouldUseMock()) {
      const qs = status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
      const rows = await request<Partial<Bill>[]>(`/bills${qs}`);
      return (rows ?? []).map((b) => ({
        id: b.id ?? 0,
        booking_id: b.booking_id,
        farmer_id: b.farmer_id ?? 0,
        farmer: b.farmer ?? "Farmer",
        farmer_phone: b.farmer_phone ?? "",
        village: b.village ?? "",
        date: b.date ?? new Date().toISOString().slice(0, 10),
        service: b.service ?? "seed_drill",
        lines: b.lines ?? [],
        total_paise: b.total_paise ?? 0,
        paid_paise: b.paid_paise ?? 0,
        due_paise: b.due_paise ?? 0,
        status: b.status ?? "unpaid",
        payments: b.payments ?? [],
        gst_note: b.gst_note ?? "No GST (agricultural machinery hire)",
      }));
    }
    await delay(140);
    if (!status || status === "all") return structuredClone(mockState.bills);
    return structuredClone(mockState.bills.filter((b) => b.status === status));
  },

  // GET /bills/{id}
  async getBill(id: number): Promise<Bill> {
    if (!shouldUseMock()) {
      const raw = await request<
        Omit<Partial<Bill>, "payments"> & {
          payments?: {
            id: number;
            bill_id: number;
            amount_paise: number;
            mode?: string;
            method?: string;
            reference?: string;
            received_at?: string;
            paid_at?: string;
          }[];
        }
      >(`/bills/${id}`);
      return {
        id: raw.id ?? id,
        booking_id: raw.booking_id,
        farmer_id: raw.farmer_id ?? 0,
        farmer: raw.farmer ?? "Farmer",
        farmer_phone: raw.farmer_phone ?? "",
        village: raw.village ?? "",
        date: raw.date ?? new Date().toISOString().slice(0, 10),
        service: raw.service ?? "seed_drill",
        lines: raw.lines ?? [],
        total_paise: raw.total_paise ?? 0,
        paid_paise: raw.paid_paise ?? 0,
        due_paise: raw.due_paise ?? 0,
        status: raw.status ?? "unpaid",
        payments: (raw.payments ?? []).map((p) => ({
          id: p.id,
          bill_id: p.bill_id,
          amount_paise: p.amount_paise,
          method: (p.method ?? p.mode ?? "cash") as Bill["payments"][number]["method"],
          reference: p.reference,
          paid_at: p.paid_at ?? p.received_at ?? new Date().toISOString(),
          recorded_by: "Office",
        })),
        gst_note: raw.gst_note ?? "No GST (agricultural machinery hire)",
      };
    }
    await delay(100);
    const bill = mockState.bills.find((b) => b.id === id);
    if (!bill) throw new ApiError(404, "Bill not found");
    return structuredClone(bill);
  },

  // POST /payments
  async recordPayment(payload: CreatePaymentRequest): Promise<Bill> {
    if (!shouldUseMock()) {
      await request("/payments", {
        method: "POST",
        body: JSON.stringify({
          bill_id: payload.bill_id,
          amount_paise: payload.amount_paise,
          mode: payload.method === "upi" ? "upi" : "cash",
          reference: payload.reference,
        }),
      });
      return api.getBill(payload.bill_id);
    }
    await delay(220);
    const bill = mockState.bills.find((b) => b.id === payload.bill_id);
    if (!bill) throw new ApiError(404, "Bill not found");
    const amt = Math.min(payload.amount_paise, bill.due_paise);
    bill.payments.push({
      id: ++mockState.nextId,
      bill_id: bill.id,
      amount_paise: amt,
      method: payload.method,
      reference: payload.reference,
      paid_at: new Date().toISOString(),
      recorded_by: DEMO_USERS[activeMockRole].name,
    });
    bill.paid_paise += amt;
    bill.due_paise = Math.max(0, bill.total_paise - bill.paid_paise);
    bill.status = bill.due_paise === 0 ? "paid" : bill.paid_paise > 0 ? "part_paid" : "unpaid";
    return structuredClone(bill);
  },

  // GET /dashboard?range=today|week|season
  async getDashboard(range: DashboardRange): Promise<DashboardResponse> {
    if (!shouldUseMock()) {
      const raw = await request<Partial<DashboardResponse> & {
        machines?: Partial<DashboardResponse["machines"][number]>[];
        dues_by_village?: { village_id?: number; village: string; due_paise: number; farmers_count?: number }[];
      }>(`/dashboard?range=${range}`);

      const duesList = (raw.dues_by_village ?? []).map((v) => ({
        village: v.village,
        farmers_count: v.farmers_count ?? 1,
        due_paise: v.due_paise ?? 0,
      }));
      const totalDue = raw.total_due_paise ?? duesList.reduce((acc, v) => acc + v.due_paise, 0);
      const income = raw.income_paise ?? 0;

      return {
        range: raw.range ?? range,
        income_paise: income,
        running_cost_paise: raw.running_cost_paise ?? 0,
        total_due_paise: totalDue,
        collected_paise: raw.collected_paise ?? Math.max(0, income - totalDue),
        active_jobs: raw.active_jobs ?? 0,
        machines: (raw.machines ?? []).map((m, idx) => ({
          id: m.id ?? idx + 1,
          name: m.name ?? `Machine ${idx + 1}`,
          type:
            m.type ??
            ((m.name ?? "").toLowerCase().includes("harvester") ? "harvester" : "tractor"),
          income_paise: m.income_paise ?? 0,
          cost_paise: m.cost_paise ?? 0,
          busy_percent: m.busy_percent ?? 0,
          jobs_count: m.jobs_count ?? (m.income_paise && m.income_paise > 0 ? 1 : 0),
          maintenance_status: m.maintenance_status ?? "healthy",
        })),
        dues_by_village: duesList,
        operator_locations: raw.operator_locations ?? [],
        partner_settlements: raw.partner_settlements ?? [],
        subsidy_claim: raw.subsidy_claim ?? {
          machine: "Combine Harvester 1",
          percent: 40,
          claim_paise: 0,
          status: "pending_verification",
          updated_at: new Date().toISOString().slice(0, 10),
        },
        emi_dues: raw.emi_dues ?? [],
      };
    }
    await delay(180);
    return buildDashboard(range, mockState.bills);
  },

  // GET /inbox
  async getInbox(): Promise<InboxMessage[]> {
    if (!shouldUseMock()) {
      const raw = await request<
        (Partial<InboxMessage> & { kind?: string; phone?: string | null; text?: string | null; created_at?: string })[]
      >("/inbox");
      return (raw ?? []).map((item) => ({
        id: item.id ?? 0,
        channel:
          item.channel ??
          (item.kind === "missed_call" ? "missed_call" : "whatsapp_text"),
        farmer_name: item.farmer_name ?? (item.phone ? `Farmer (${item.phone})` : "Unknown"),
        farmer_phone: item.farmer_phone ?? item.phone ?? "",
        village: item.village ?? "—",
        received_at: item.received_at ?? item.created_at ?? new Date().toISOString(),
        raw_hindi: item.raw_hindi ?? item.text ?? "",
        parsed_summary: item.parsed_summary ?? item.text ?? "",
        status:
          item.status === "converted" || item.status === "dismissed"
            ? item.status
            : (item.status as string) === "done"
            ? "converted"
            : "new",
      }));
    }
    await delay(140);
    return structuredClone(mockState.inbox);
  },

  async updateInboxStatus(id: number, status: InboxMessage["status"]): Promise<void> {
    if (!shouldUseMock()) return;
    const msg = mockState.inbox.find((m) => m.id === id);
    if (msg) msg.status = status;
  },

  // Maintenance & spares & operator payroll (good-to-have)
  async getMaintenanceData(): Promise<{
    alerts: MaintenanceAlert[];
    spares: SparePart[];
    payroll: OperatorPayroll[];
  }> {
    if (!shouldUseMock()) return request("/maintenance");
    await delay(130);
    return {
      alerts: structuredClone(mockState.alerts),
      spares: structuredClone(mockState.spares),
      payroll: structuredClone(mockState.payroll),
    };
  },

  async resolveAlert(id: number): Promise<void> {
    if (!shouldUseMock()) return;
    const alert = mockState.alerts.find((a) => a.id === id);
    if (alert) alert.resolved = true;
  },

  async completeMachineService(
    resourceId: number,
    note = "Scheduled service completed"
  ): Promise<{ resource_name: string; next_service_hours: number }> {
    if (!shouldUseMock()) {
      return request<{ resource_name: string; next_service_hours: number }>(
        `/maintenance/${resourceId}/service-complete`,
        {
          method: "POST",
          body: JSON.stringify({ note, cost_paise: 0, interval_hours: 250 }),
        }
      );
    }
    await delay(150);
    return { resource_name: `Machine #${resourceId}`, next_service_hours: 500 };
  },

  // ---------- CRM Booking Tickets (Frontend Design Doc Section 5 & 7) ----------
  async getCrmTickets(stage?: CrmTicketStage | "all"): Promise<CrmBookingTicket[]> {
    if (!shouldUseMock()) {
      const qs = stage && stage !== "all" ? `?status=${encodeURIComponent(stage)}` : "";
      return request<CrmBookingTicket[]>(`/bookings${qs}`);
    }
    await delay(140);
    const ordered = [...mockState.crmTickets].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    if (!stage || stage === "all") return structuredClone(ordered);
    return structuredClone(ordered.filter((t) => t.status === stage));
  },

  async assignCrmTicket(
    id: string,
    payload: { machine: string; operator: string; notes?: string }
  ): Promise<CrmBookingTicket> {
    if (!shouldUseMock()) {
      return request<CrmBookingTicket>(`/assignments`, {
        method: "POST",
        body: JSON.stringify({ booking_id: id, ...payload }),
      });
    }
    await delay(180);
    const ticket = mockState.crmTickets.find((t) => t.id === id);
    if (!ticket) throw new ApiError(404, "Ticket not found");
    ticket.status = "request_in_progress";
    ticket.assigned_machine = payload.machine;
    ticket.assigned_operator = payload.operator;
    ticket.confirm_token = ticket.confirm_token || `demo-${id.toLowerCase()}`;
    if (payload.notes) ticket.notes = payload.notes;
    return structuredClone(ticket);
  },

  async updateTicketReason(
    id: string,
    payload: { kind: "rain_delay" | "cancel"; reason: string }
  ): Promise<CrmBookingTicket> {
    if (!shouldUseMock()) {
      return request<CrmBookingTicket>(`/bookings/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: payload.kind === "cancel" ? "cancelled" : undefined,
          rain_delay_reason: payload.kind === "rain_delay" ? payload.reason : undefined,
          cancellation_reason: payload.kind === "cancel" ? payload.reason : undefined,
        }),
      });
    }
    await delay(180);
    const ticket = mockState.crmTickets.find((t) => t.id === id);
    if (!ticket) throw new ApiError(404, "Ticket not found");
    if (payload.kind === "rain_delay") {
      ticket.rain_delay_reason = payload.reason;
    } else {
      ticket.status = "cancelled";
      ticket.cancellation_reason = payload.reason;
    }
    return structuredClone(ticket);
  },

  // ---------- Public Farmer SMS/WhatsApp Confirmation Link (/confirm/[token]) ----------
  async getFarmerConfirmByToken(token: string): Promise<FarmerConfirmDetails> {
    if (!shouldUseMock() && !token.startsWith("demo-")) {
      return request<FarmerConfirmDetails>(`/jobs/confirm/${encodeURIComponent(token)}`);
    }
    await delay(160);
    const found =
      mockState.farmerConfirms[token] ??
      Object.values(mockState.farmerConfirms)[0];
    if (!found) throw new ApiError(404, "Confirmation link expired or invalid");
    return structuredClone({ ...found, token });
  },

  async submitFarmerConfirmByToken(
    token: string,
    payload: { action: "confirm" | "dispute"; note?: string }
  ): Promise<FarmerConfirmDetails> {
    if (!shouldUseMock() && !token.startsWith("demo-")) {
      return request<FarmerConfirmDetails>(`/jobs/confirm/${encodeURIComponent(token)}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await delay(220);
    const existing =
      mockState.farmerConfirms[token] ??
      mockState.farmerConfirms["demo-bk-1001"];
    if (!existing) throw new ApiError(404, "Confirmation link not found");
    if (payload.action === "confirm") {
      existing.confirmed = true;
      existing.dispute_note = undefined;
      const ticket = mockState.crmTickets.find((t) => t.id === existing.booking_id);
      if (ticket) {
        ticket.status = "completed";
        ticket.bill_amount_paise = existing.backend_bill_paise;
      }
    } else {
      existing.dispute_note = payload.note || "Farmer requested meter/area check";
    }
    return structuredClone({ ...existing, token });
  },

  // ---------- Pending Users & Signup Approval (Owner) ----------
  async registerPendingUser(payload: {
    name: string;
    phone: string;
    email: string;
    requested_role: Exclude<UserRole, "owner">;
    provider: "email" | "google";
  }): Promise<PendingUser> {
    if (!shouldUseMock()) {
      return request<PendingUser>("/auth/signup", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await delay(180);
    const existing = mockState.pendingUsers.find(
      (u) => u.email.toLowerCase() === payload.email.toLowerCase()
    );
    if (existing) return structuredClone(existing);
    const created: PendingUser = {
      id: `PU-${++mockState.nextId}`,
      name: payload.name,
      phone: payload.phone,
      email: payload.email,
      requested_role: payload.requested_role,
      provider: payload.provider,
      status: "pending",
      created_at: new Date().toISOString(),
    };
    mockState.pendingUsers.unshift(created);
    return structuredClone(created);
  },

  async getPendingUsers(): Promise<PendingUser[]> {
    if (!shouldUseMock()) {
      return request<PendingUser[]>("/admin/pending-users");
    }
    await delay(120);
    return structuredClone(mockState.pendingUsers.filter((u) => u.status === "pending"));
  },

  async approvePendingUser(id: string): Promise<void> {
    if (!shouldUseMock()) {
      await request(`/admin/pending-users/${encodeURIComponent(id)}/approve`, {
        method: "POST",
      });
      return;
    }
    await delay(150);
    const u = mockState.pendingUsers.find((p) => p.id === id);
    if (u) u.status = "approved";
  },

  async rejectPendingUser(id: string): Promise<void> {
    if (!shouldUseMock()) {
      await request(`/admin/pending-users/${encodeURIComponent(id)}/reject`, {
        method: "POST",
      });
      return;
    }
    await delay(150);
    const u = mockState.pendingUsers.find((p) => p.id === id);
    if (u) u.status = "rejected";
  },
};

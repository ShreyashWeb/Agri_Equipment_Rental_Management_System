// Shared TypeScript contract matching Dharti Agri Rentals FastAPI backend (Project Guide).
// Money is ALWAYS stored and transmitted in paise (270000 = Rs 2,700). No GST.
// Timestamps use ISO 8601 with +05:30 offset (e.g. "2027-06-20T06:00:00+05:30").

export type UserRole = "owner" | "manager" | "staff" | "operator";

export type CrmTicketStage =
  | "registration_initiated"
  | "request_in_progress"
  | "completed"
  | "cancelled";

export type PermissionKey =
  | "view_jobs"
  | "view_dues"
  | "view_reports"
  | "view_requests"
  | "manage_bookings"
  | "manage_tools"
  | "view_maintenance"
  | "log_diesel"
  | "report_breakdown";

export type ServiceCode =
  | "rotavator"
  | "seed_drill"
  | "harvester"
  | "small_tool"
  | "straw_reaper";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled";

export type BillStatus = "unpaid" | "part_paid" | "paid";

export type DashboardRange = "today" | "week" | "season";

export type PaymentMethod = "cash" | "upi";

export type ToolCondition = "good" | "minor_wear" | "damaged";

export interface MeResponse {
  id: number | string;
  name: string;
  role: UserRole;
  status?: "active" | "pending" | "rejected";
  permissions: PermissionKey[];
  scope: string;
  email?: string;
  phone?: string;
}

export interface PendingUser {
  id: string;
  name: string;
  phone: string;
  email: string;
  requested_role: Exclude<UserRole, "owner">;
  provider: "email" | "google";
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

export interface CrmBookingTicket {
  id: string; // e.g. "BK-1001"
  farmer: { id: string; name: string; village: string; phone?: string };
  field: { id: string; label?: string; area_acres: number; crop: string };
  service: ServiceCode;
  requested_date: string;
  status: CrmTicketStage;
  payment_status: BillStatus;
  created_at: string;
  source: "call" | "missed_call" | "whatsapp";
  assigned_machine?: string;
  assigned_operator?: string;
  rain_delay_reason?: string;
  cancellation_reason?: string;
  bill_id?: number;
  bill_amount_paise?: number;
  confirm_token?: string;
  notes?: string;
}

export interface FarmerConfirmDetails {
  token: string;
  booking_id: string;
  farmer_name: string;
  village: string;
  field_label: string;
  area_acres: number;
  crop: string;
  service: ServiceCode;
  machine_name: string;
  operator_name: string;
  job_date: string;
  start_meter: number;
  end_meter: number;
  acres_covered: number;
  stuck_minutes: number;
  photo_captured: boolean;
  backend_bill_paise: number;
  confirmed: boolean;
  dispute_note?: string;
}

export interface Village {
  id: number;
  name: string;
  name_hi: string;
  distance_km: number;
  travel_min: number;
  bigha_to_acre_factor: number; // regional Indore factor (e.g. 0.625 acre per bigha)
}

export type ResourceType =
  | "tractor"
  | "seed_drill"
  | "rotavator"
  | "harvester"
  | "straw_reaper"
  | "operator"
  | "small_tool";

export interface Resource {
  id: number;
  name: string;
  type: ResourceType;
  status: "available" | "busy" | "maintenance" | "in_transit";
  engine_hours?: number;
  service_due_hours?: number;
  assigned_village?: string;
  next_free_at?: string;
}

export interface Field {
  id: number;
  farmer_id: number;
  label: string;
  village: string;
  village_id: number;
  area_acres: number;
  original_input?: string;
  crop: "soybean" | "wheat" | string;
}

export interface FarmerHistoryItem {
  booking_id: number;
  date: string;
  service: ServiceCode;
  field_label: string;
  status: BookingStatus;
  amount_paise: number;
}

export interface Farmer {
  id: number;
  name: string;
  phone: string;
  village: string;
  village_id: number;
  is_group?: boolean;
  group_name?: string;
  agreed_discount_note?: string;
  due_paise?: number;
  fields: Field[];
  history?: FarmerHistoryItem[];
}

export interface CreateFarmerRequest {
  name: string;
  phone: string;
  village_id: number;
  is_group?: boolean;
  group_name?: string;
}

export interface CreateFieldRequest {
  farmer_id: number;
  label: string;
  village_id: number;
  area_value: number;
  unit: "acre" | "bigha";
  crop: string;
}

export interface AvailabilitySlot {
  start_at: string;
  end_at: string;
  travel_min?: number;
  resources_preview?: string[];
}

export interface AvailabilityResponse {
  slots: AvailabilitySlot[];
  service: ServiceCode;
  date: string;
}

export interface CreateBookingRequest {
  farmer_id: number;
  field_id: number;
  service: ServiceCode;
  start_at: string;
  hours?: number;
  notes?: string;
  simulate_conflict?: boolean; // dev/demo helper when in mock mode
}

export interface AllocationReason {
  resource_name: string;
  kind: string;
  candidates_considered: number;
  reason: string;
}

export interface BookingResponse {
  id: number;
  status: BookingStatus;
  estimate_paise: number;
  resources: string[];
  allocation_reasons?: AllocationReason[];
  hindi_confirmation?: string;
  hindi_message?: string;
  start_at: string;
  end_at?: string;
  farmer_name?: string;
  village?: string;
  field_label?: string;
  service?: ServiceCode;
}

export interface BookingConflictError {
  error: "slot_taken";
  message: string;
  next_free: string;
}

export interface ScheduleItem {
  booking_id: number;
  queue_position: number;
  farmer_id: number;
  farmer_name: string;
  farmer_phone: string;
  village: string;
  field_label: string;
  area_acres: number;
  crop: string;
  service: ServiceCode;
  start_at: string;
  end_at: string;
  travel_min: number;
  status: BookingStatus;
  resources: string[];
  operator_id: number;
  operator_name: string;
  priority_note?: string;
  estimate_paise: number;
  is_group?: boolean;
  confirm_token?: string;
}

export interface ResourceTimelineBlock {
  resource_id: number;
  resource_name: string;
  resource_type: ResourceType;
  status: "available" | "busy" | "maintenance" | "in_transit";
  slots: {
    start_hour: number; // 6 to 20
    end_hour: number;
    label: string;
    village?: string;
    kind: "job" | "travel" | "maintenance";
  }[];
}

export interface ScheduleResponse {
  date: string;
  queue: ScheduleItem[];
  resources: ResourceTimelineBlock[];
  operators: {
    id: number;
    name: string;
    status: "free" | "on_job" | "on_leave";
    current_village?: string;
    jobs_today: number;
  }[];
}

export interface PatchBookingRequest {
  status?: BookingStatus;
  queue_position?: number;
  priority_reason?: string;
  start_at?: string;
}

export interface JobRecord {
  booking_id: number;
  farmer_name: string;
  farmer_phone: string;
  village: string;
  village_hi: string;
  field_label: string;
  area_acres: number;
  crop: string;
  service: ServiceCode;
  tractor_name: string;
  implement_name?: string;
  operator_name: string;
  scheduled_at: string;
  status: "confirmed" | "in_progress" | "awaiting_confirm" | "completed";
  start_meter?: number;
  end_meter?: number;
  acres_covered?: number;
  stuck_minutes?: number;
  photo_url?: string;
  farmer_confirmed?: boolean;
  bill_id?: number;
  diesel_liters?: number;
  confirm_token?: string;
}

export interface StartJobRequest {
  start_meter: number;
  started_at?: string;
  lat?: number;
  lng?: number;
}

export interface CompleteJobRequest {
  end_meter: number;
  acres_covered: number;
  stuck_minutes: number;
  photo_name?: string;
  photo_preview_url?: string;
  notes?: string;
}

export interface DieselEntryRequest {
  resource_id: number;
  booking_id?: number;
  liters: number;
  cost_paise?: number;
  note?: string;
}

export interface BreakdownRequest {
  resource_id: number;
  booking_id?: number;
  severity: "low" | "medium" | "critical";
  issue: string;
}

export interface ToolRental {
  booking_id: number;
  tool_id: number;
  tool_name: string;
  tool_code: string;
  category: "sprayer" | "water_pump";
  farmer_id: number;
  farmer_name: string;
  farmer_phone: string;
  village: string;
  checked_out_at?: string;
  due_back_at?: string;
  checked_in_at?: string;
  status: "available" | "checked_out" | "late" | "returned";
  deposit_paise: number;
  daily_rate_paise: number;
  days_out?: number;
  late_days?: number;
  out_condition?: ToolCondition;
  in_condition?: ToolCondition;
  late_fee_paise?: number;
  damage_deduction_paise?: number;
  refund_paise?: number;
  notes?: string;
}

export interface ToolCheckOutRequest {
  farmer_id: number;
  condition: ToolCondition;
  days_expected: number;
  deposit_paise: number;
  notes?: string;
}

export interface ToolCheckInRequest {
  condition: ToolCondition;
  damage_paise: number;
  notes?: string;
}

export interface BillLine {
  text: string;
  qty_label?: string;
  amount_paise: number;
}

export interface PaymentRecord {
  id: number;
  bill_id: number;
  amount_paise: number;
  method: PaymentMethod;
  reference?: string;
  paid_at: string;
  recorded_by: string;
}

export interface Bill {
  id: number;
  booking_id?: number;
  farmer_id: number;
  farmer: string;
  farmer_phone: string;
  village: string;
  date: string;
  service: ServiceCode;
  lines: BillLine[];
  total_paise: number;
  paid_paise: number;
  due_paise: number;
  status: BillStatus;
  payments: PaymentRecord[];
  gst_note: string; // Always "No GST (agricultural machinery hire)"
}

export interface CreatePaymentRequest {
  bill_id: number;
  amount_paise: number;
  method: PaymentMethod;
  reference?: string;
}

export interface MachineMetric {
  id: number;
  name: string;
  type: ResourceType;
  income_paise: number;
  cost_paise: number;
  busy_percent: number;
  jobs_count: number;
  work_done_hours?: number;
  work_done_acres?: number;
  work_done_label?: string;
  engine_hours?: number;
  service_due_hours?: number;
  maintenance_status?: "healthy" | "due_soon" | "overdue" | "breakdown";
  maintenance_note?: string;
  diesel_liters?: number;
}

export interface VillageDue {
  village: string;
  farmers_count: number;
  due_paise: number;
}

export interface OperatorLocation {
  operator_id: number;
  operator_name: string;
  booking_id?: number | null;
  farmer_name?: string | null;
  village?: string | null;
  stage: "arriving" | "at_start";
  lat: number;
  lng: number;
  distance_km?: number | null;
  captured_at: string;
  map_url: string;
}

export interface PartnerSettlement {
  partner_name: string;
  lease_mode: "full_service" | "dry_lease" | string;
  tractor_count: number;
  partner_share_pct: number;
  jobs_count: number;
  gross_billed_paise: number;
  gross_collected_paise: number;
  diesel_deducted_paise: number;
  operator_pay_deducted_paise?: number;
  net_split_base_paise: number;
  platform_commission_paise: number;
  partner_payout_paise: number;
  verified_proof_jobs: number;
}

export interface DashboardResponse {
  range: DashboardRange;
  income_paise: number;
  running_cost_paise: number;
  total_due_paise: number;
  collected_paise: number;
  active_jobs: number;
  machines: MachineMetric[];
  dues_by_village: VillageDue[];
  operator_locations?: OperatorLocation[];
  partner_settlements?: PartnerSettlement[];
  subsidy_claim: {
    machine: string;
    percent: number;
    claim_paise: number;
    status: "pending_verification" | "approved" | "disbursed";
    updated_at: string;
  };
  emi_dues: {
    lender: string;
    asset: string;
    due_date: string;
    amount_paise: number;
    status: "upcoming" | "paid";
  }[];
}

export interface InboxMessage {
  id: number;
  channel: "whatsapp_voice" | "whatsapp_text" | "missed_call";
  farmer_name: string;
  farmer_phone: string;
  village: string;
  received_at: string;
  raw_hindi: string;
  parsed_summary: string;
  detected_service?: ServiceCode;
  detected_area?: string;
  detected_crop?: string;
  detected_date?: string;
  status: "new" | "converted" | "dismissed";
}

export interface MaintenanceAlert {
  id: number;
  resource_id: number;
  resource_name: string;
  kind: "service_due" | "breakdown" | "overdue";
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
  engine_hours?: number;
  service_due_hours?: number;
  service_locked?: boolean;
  owner_type?: string;
  partner_name?: string | null;
  waiting_farmers?: number;
  reported_at: string;
  resolved: boolean;
}

export interface SparePart {
  id: number;
  name: string;
  machine_fit: string;
  in_stock: number;
  min_stock: number;
  unit_cost_paise: number;
}

export interface OperatorPayroll {
  id: number;
  name: string;
  hours_this_season: number;
  rate_per_hour_paise: number;
  payable_paise: number;
  paid_paise: number;
  status: "due" | "part_paid" | "settled";
}

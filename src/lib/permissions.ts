import type { UserRole } from "./types";

export type Permission =
  | "view_jobs"
  | "view_dues"
  | "view_reports"
  | "view_requests"
  | "manage_bookings"
  | "manage_tools"
  | "view_maintenance"
  | "log_diesel"
  | "report_breakdown";

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  owner: [
    "view_reports",
    "view_dues",
    "view_maintenance",
  ],
  manager: [
    "view_reports",
    "view_dues",
    "view_jobs",
    "view_requests",
    "manage_bookings",
    "manage_tools",
    "view_maintenance",
    "log_diesel",
    "report_breakdown",
  ],
  staff: [
    "view_requests",
    "view_dues",
    "manage_bookings",
    "manage_tools",
  ],
  operator: [
    "view_jobs",
    "log_diesel",
    "report_breakdown",
  ],
};

export const ROLE_SCOPE_LABEL: Record<UserRole, string> = {
  owner: "Whole fleet (40 villages)",
  manager: "Assigned area & fleet",
  staff: "Office & small tools counter",
  operator: "Own jobs only",
};

export function hasPermission(
  permissions: Permission[] | undefined,
  permission: Permission
): boolean {
  if (!permissions) return false;
  return permissions.includes(permission);
}

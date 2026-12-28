import type { AccessContext } from "../../shared/request.ts";
export type ManagementSection = "roles" | "teams";
export const canManageRoles = (context?: AccessContext) =>
  context?.isAdmin === true &&
  context.isSuperAdmin === true &&
  context.role === "admin" &&
  context.priority === 0;
export const canManageTeams = (context?: AccessContext) =>
  canManageRoles(context) ||
  (context?.isAdmin === true &&
    context.role === "admin" &&
    context.priority === 1 &&
    context.isSuperAdmin !== true);
export type RoleRow = {
  nt: string;
  role: "admin";
  priority: 0 | 1;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
};
export type TeamRow = {
  teamId: string;
  teamName: string;
  members: { nt: string; username: string | null }[];
  readOnly: boolean;
  createdAt: string | null;
  updatedAt: string;
  updatedBy: string | null;
};
export type TeamList = {
  items: TeamRow[];
  total: number;
  page: number;
  pageSize: number;
};
export const validNt = (value: string) =>
  Array.from(value).length >= 1 &&
  Array.from(value).length <= 128 &&
  value.trim() === value &&
  !/[\p{C}]/u.test(value);

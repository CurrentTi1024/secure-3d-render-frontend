import type { AccessContext } from "../../shared/request.ts";
export type ManagementSection = "roles" | "teams";
export const canManageRoles = (context?: AccessContext) =>
  context?.isAdmin === true &&
  context.isSuperAdmin === true &&
  context.role === 0;
export const canManageTeams = (context?: AccessContext) =>
  canManageRoles(context) ||
  (context?.isAdmin === true &&
    context.role === 1 &&
    context.isSuperAdmin !== true);
export type RoleRow = {
  nt: string;
  role: 0 | 1;
  updateNt: string;
  createTime: string;
  updateTime: string;
};
export type TeamRow = {
  id: string;
  teamId: string;
  teamName: string;
  members: { nt: string; username: string | null }[];
  memberNt: string[];
  readOnly: boolean;
  createTime: string | null;
  updateTime: string;
  updateNt: string | null;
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

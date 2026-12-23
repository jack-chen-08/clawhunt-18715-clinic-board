//
// 18715 规则内核 · 公共类型与错误码
// 本目录为纯 TypeScript，不依赖 Prisma / React / Next，可脱离浏览器与数据库单测。
//

export type Period = "AM" | "PM" | "NIGHT";

export const PERIODS: Period[] = ["AM", "PM", "NIGHT"];

export const PERIOD_LABEL: Record<Period, string> = {
  AM: "上午",
  PM: "下午",
  NIGHT: "夜班",
};

export const WEEKDAY_LABEL = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export type ShiftStatus = "DRAFT" | "CONFIRMED" | "VACANT";

export interface ShiftRecord {
  id?: number;
  date: string;
  period: Period;
  roomId: number;
  doctorId: number | null;
  status: ShiftStatus | string;
  version: number;
  source?: string;
}

export interface WaitEntry {
  id: number;
  date: string;
  period: Period;
  doctorId: number;
  level: number;
  createdAt: string;
  status: string;
}

export interface DoctorRef {
  id: number;
  code: string;
  name: string;
  title: string;
  level: number;
}

export interface RoomRef {
  id: number;
  code: string;
  name: string;
}

export type ErrorCode =
  | "VALIDATION"
  | "DOCTOR_CONFLICT"
  | "ROOM_CONFLICT"
  | "CONSECUTIVE_NIGHT"
  | "VERSION_CONFLICT"
  | "NOT_FOUND"
  | "DUPLICATE_WAITLIST"
  | "DUPLICATE_LEAVE";

export class RuleError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message?: string, status?: number) {
    super(message ?? ERROR_MESSAGE[code]);
    this.name = "RuleError";
    this.code = code;
    this.status = status ?? (code === "VALIDATION" ? 400 : 409);
  }
}

export const ERROR_MESSAGE: Record<ErrorCode, string> = {
  VALIDATION: "参数不合法",
  DOCTOR_CONFLICT: "医生时段冲突",
  ROOM_CONFLICT: "诊室占用冲突",
  CONSECUTIVE_NIGHT: "连续夜班限制",
  VERSION_CONFLICT: "排班已被他人修改，请刷新后重试",
  NOT_FOUND: "记录不存在",
  DUPLICATE_WAITLIST: "该医生已在该班次候补队列中",
  DUPLICATE_LEAVE: "该医生该班次已登记请假",
};

export function isPeriod(value: unknown): value is Period {
  return value === "AM" || value === "PM" || value === "NIGHT";
}

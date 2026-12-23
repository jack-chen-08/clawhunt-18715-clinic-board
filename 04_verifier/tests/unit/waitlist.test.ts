import { describe, expect, it } from "vitest";
import {
  occupiedDoctorIds,
  pickNextCandidate,
  sortWaitlist,
  sortWaitlistComparator,
  sortWaitlistStable,
  withPositions,
} from "@app/domain/waitlist";

function entry(id: number, level: number, createdAt: string, status = "WAITING") {
  return { id, date: "2026-12-21", period: "AM" as const, doctorId: id * 10, level, createdAt, status };
}

describe("候补队列排序", () => {
  it("等级高者优先：后登记的 3 级排在先登记的 1 级之前", () => {
    const list = [entry(1, 1, "2026-12-20T08:00:00"), entry(2, 3, "2026-12-21T09:00:00"), entry(3, 2, "2026-12-20T09:00:00")];
    expect(sortWaitlist(list).map((e) => e.level)).toEqual([3, 2, 1]);
  });
  it("同级先到先得：按 createdAt 升序", () => {
    const list = [entry(1, 2, "2026-12-21T10:00:00"), entry(2, 2, "2026-12-20T10:00:00"), entry(3, 2, "2026-12-22T10:00:00")];
    expect(sortWaitlist(list).map((e) => e.id)).toEqual([2, 1, 3]);
  });
  it("同级同秒按 id 升序兜底", () => {
    const list = [entry(9, 1, "2026-12-21T10:00:00"), entry(4, 1, "2026-12-21T10:00:00")];
    expect(sortWaitlist(list).map((e) => e.id)).toEqual([4, 9]);
  });
  it("稳定排序版与显式比较器版结果完全一致（等价实现）", () => {
    const list = [entry(1, 1, "2026-12-20T08:00:00"), entry(2, 3, "2026-12-21T09:00:00"), entry(3, 3, "2026-12-20T09:00:00"), entry(4, 2, "2026-12-19T09:00:00")];
    expect(sortWaitlistStable(list).map((e) => e.id)).toEqual(sortWaitlistComparator(list).map((e) => e.id));
    expect(sortWaitlistStable(list).map((e) => e.id)).toEqual([3, 2, 4, 1]);
  });
  it("不修改入参数组", () => {
    const list = [entry(1, 1, "2026-12-20T08:00:00"), entry(2, 3, "2026-12-21T09:00:00")];
    const snapshot = list.map((e) => e.id);
    sortWaitlist(list);
    expect(list.map((e) => e.id)).toEqual(snapshot);
  });
  it("FILLED 记录不参与补位候选", () => {
    const list = [entry(1, 3, "2026-12-20T08:00:00", "FILLED"), entry(2, 1, "2026-12-21T09:00:00")];
    expect(pickNextCandidate(list, [])?.id).toBe(2);
  });
  it("候选人已被排在该班次时顺延到下一名", () => {
    const list = [entry(1, 3, "2026-12-20T08:00:00"), entry(2, 2, "2026-12-21T09:00:00")];
    expect(pickNextCandidate(list, [10])?.id).toBe(2);
  });
  it("队列里没有等待者时返回 null", () => {
    expect(pickNextCandidate([entry(1, 3, "2026-12-20T08:00:00", "FILLED")], [])).toBeNull();
  });
  it("位次从 1 起连续编号", () => {
    const list = [entry(1, 1, "2026-12-20T08:00:00"), entry(2, 3, "2026-12-21T09:00:00")];
    expect(withPositions(list).map((e) => e.position)).toEqual([1, 2]);
  });
  it("统计已占用医生时跳过空缺与草稿空医生行", () => {
    const shifts = [
      { date: "2026-12-21", period: "AM" as const, roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
      { date: "2026-12-21", period: "AM" as const, roomId: 2, doctorId: null, status: "VACANT", version: 2 },
      { date: "2026-12-21", period: "PM" as const, roomId: 1, doctorId: 2, status: "CONFIRMED", version: 1 },
    ];
    expect(occupiedDoctorIds(shifts, "2026-12-21", "AM")).toEqual([1]);
  });
});

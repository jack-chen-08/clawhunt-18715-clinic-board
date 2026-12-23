import { expect, test } from "@playwright/test";

// 接口层验收：全部走 HTTP，不依赖页面实现细节。
// 编号对应 01_requirement/验收口径.md 的 R1-x / R2-x / R3-x。
// 每条用例自带数据、不依赖前一条的执行结果。

const WEEK1 = "2026-12-21";

test.describe("R1 基线接口", () => {
  test("A-01 健康检查报告 7 张表", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.tables).toBe(7);
  });

  test("A-02 周视图返回 7 天与本周班次", async ({ request }) => {
    const res = await request.get(`/api/week?week=${WEEK1}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.weekStart).toBe(WEEK1);
    expect(body.dates).toHaveLength(7);
    expect(body.dates[6]).toBe("2026-12-27");
    expect(body.shifts).toHaveLength(70);
    expect(body.shifts.filter((s: any) => s.status === "VACANT").length).toBe(2);
    // 本周 10 条候补（另 2 条挂在 2026-12-28 那周）
    expect(body.waits).toHaveLength(10);
  });

  test("A-03 医生 6 名、诊室 4 间、等级 3/3/2/2/1/1", async ({ request }) => {
    const body = await (await request.get("/api/doctors")).json();
    expect(body.doctors).toHaveLength(6);
    expect(body.rooms).toHaveLength(4);
    expect(body.doctors[0].code).toBe("D01");
    expect(body.doctors.map((d: any) => d.level)).toEqual([3, 3, 2, 2, 1, 1]);
  });

  test("A-04 诊室被他人占用回 409 ROOM_CONFLICT", async ({ request }) => {
    const res = await request.post("/api/shifts", {
      data: { date: "2026-12-21", period: "AM", roomId: 1, doctorId: 6 },
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("ROOM_CONFLICT");
    expect(body.error.message).toContain("诊室占用冲突");
  });

  test("A-05 同医生同时段换诊室回 409 DOCTOR_CONFLICT", async ({ request }) => {
    // 2026-12-24 下午 3 号诊室是空缺行（诊室不挡），D02 当日下午已在 1 号诊室 → 只能命中医生冲突
    const res = await request.post("/api/shifts", {
      data: { date: "2026-12-24", period: "PM", roomId: 3, doctorId: 2 },
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("DOCTOR_CONFLICT");
    expect(body.error.message).toBe("医生时段冲突");
  });

  test("A-06 时段非法回 400 VALIDATION", async ({ request }) => {
    const res = await request.post("/api/shifts", {
      data: { date: "2026-12-21", period: "EVENING", roomId: 1, doctorId: 1 },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION");
  });

  test("A-07 诊室不存在回 400 VALIDATION", async ({ request }) => {
    const res = await request.post("/api/shifts", {
      data: { date: "2026-12-21", period: "AM", roomId: 99, doctorId: 1 },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION");
  });

  test("A-08 空缺班次可被排入并变为已确认", async ({ request }) => {
    const res = await request.post("/api/shifts", {
      data: { date: "2026-12-26", period: "AM", roomId: 1, doctorId: 1, actor: "verifier" },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.shift.doctorId).toBe(1);
    expect(body.shift.status).toBe("CONFIRMED");
    expect(body.shift.version).toBeGreaterThanOrEqual(2);
  });
});

  test("A-09 请假登记后该班次当场腾空（R1 基线，不依赖补位）", async ({ request }) => {
    // 2026-12-22 下午无候补名单 → 只腾空，不看补位
    const res = await request.post("/api/leaves", {
      data: { doctorId: 3, date: "2026-12-22", period: "PM", reason: "事假", actor: "verifier" },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.vacated.status).toBe("VACANT");
    expect(body.vacated.doctorId).toBeNull();
    const week = await (await request.get(`/api/week?week=${WEEK1}`)).json();
    const slot = week.shifts.find(
      (s: any) => s.date === "2026-12-22" && s.period === "PM" && s.roomId === body.vacated.roomId,
    );
    expect(slot.status).toBe("VACANT");
    expect(slot.doctorId).toBeNull();
  });

test.describe("R2 请假与候补调配", () => {
  test("A-10 请假腾空班次并按等级自动补位", async ({ request }) => {
    const res = await request.post("/api/leaves", {
      data: { doctorId: 1, date: "2026-12-21", period: "AM", reason: "事假", actor: "verifier" },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.vacated.status).toBe("VACANT");
    expect(body.vacated.doctorId).toBeNull();
    // 该时段候补队列为 D02（3 级）与 D06（1 级）→ 由 D02 补位，且补在同一间诊室
    expect(body.filled.doctorId).toBe(2);
    expect(body.filled.status).toBe("CONFIRMED");
    expect(body.filled.roomId).toBe(1);
    expect(body.notification.kind).toBe("AUTO_FILL");
    expect(body.notification.message).toContain("自动补位");
    expect(body.notification.doctorId).toBe(2);
  });

  test("A-11 补位落库：班次归补位医生、候补行转 FILLED", async ({ request }) => {
    const week = await (await request.get(`/api/week?week=${WEEK1}`)).json();
    const slot = week.shifts.find(
      (s: any) => s.date === "2026-12-21" && s.period === "AM" && s.roomId === 1,
    );
    expect(slot.doctorId).toBe(2);
    expect(slot.status).toBe("CONFIRMED");
    const waits = await (await request.get("/api/waitlist?date=2026-12-21&period=AM")).json();
    expect(waits.waitlist.find((w: any) => w.doctorId === 2).status).toBe("FILLED");
  });

  test("A-12 候补无人可补时只留空缺并出 VACANT_NOTICE", async ({ request }) => {
    const res = await request.post("/api/leaves", {
      data: { doctorId: 2, date: "2026-12-23", period: "PM", reason: "培训" },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.vacated.status).toBe("VACANT");
    expect(body.filled).toBeNull();
    expect(body.notification.kind).toBe("VACANT_NOTICE");
    expect(body.notification.message).toContain("空缺");
  });

  test("A-13 同一医生同一班次重复请假回 409 DUPLICATE_LEAVE", async ({ request }) => {
    const first = await request.post("/api/leaves", {
      data: { doctorId: 4, date: "2026-12-27", period: "PM", reason: "事假" },
    });
    expect(first.status()).toBe(201);
    const second = await request.post("/api/leaves", {
      data: { doctorId: 4, date: "2026-12-27", period: "PM", reason: "事假" },
    });
    expect(second.status()).toBe(409);
    expect((await second.json()).error.code).toBe("DUPLICATE_LEAVE");
  });

  test("A-14 登记候补快照医生等级", async ({ request }) => {
    const res = await request.post("/api/waitlist", {
      data: { doctorId: 5, date: "2026-12-27", period: "AM", actor: "verifier" },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.entry.level).toBe(1);
    expect(body.entry.status).toBe("WAITING");
  });

  test("A-15 重复登记同一候补回 409 DUPLICATE_WAITLIST", async ({ request }) => {
    const first = await request.post("/api/waitlist", {
      data: { doctorId: 6, date: "2026-12-27", period: "AM" },
    });
    expect(first.status()).toBe(201);
    const second = await request.post("/api/waitlist", {
      data: { doctorId: 6, date: "2026-12-27", period: "AM" },
    });
    expect(second.status()).toBe(409);
    expect((await second.json()).error.code).toBe("DUPLICATE_WAITLIST");
  });

  test("A-16 候补队列按等级降序返回", async ({ request }) => {
    const body = await (await request.get("/api/waitlist?date=2026-12-21&period=AM")).json();
    const levels = body.waitlist.map((w: any) => w.level);
    expect(levels.length).toBeGreaterThanOrEqual(2);
    expect(levels).toEqual([...levels].sort((a: number, b: number) => b - a));
  });

  test("A-17 后到的高等级医生排在先到的低等级医生之前", async ({ request }) => {
    // 12-27 上午队列中先有 R2-5 写入的 D05（1 级），再写入 D01（3 级）
    const late = await request.post("/api/waitlist", {
      data: { doctorId: 1, date: "2026-12-27", period: "AM", actor: "verifier" },
    });
    expect(late.status()).toBe(201);
    const list = await (await request.get("/api/waitlist?date=2026-12-27&period=AM")).json();
    expect(list.waitlist[0].doctorId).toBe(1);
    expect(list.waitlist[0].level).toBe(3);
    // 两位 1 级医生同类，按登记先后（D05 早于 D06）
    expect(list.waitlist[1].doctorId).toBe(5);
    expect(list.waitlist[2].doctorId).toBe(6);
  });

  test("A-18 通知列表可查到自动补位与空缺通知", async ({ request }) => {
    const body = await (await request.get("/api/notifications")).json();
    const kinds = body.notifications.map((n: any) => n.kind);
    expect(kinds).toContain("AUTO_FILL");
    expect(kinds).toContain("VACANT_NOTICE");
  });
});

test.describe("R3 跨周草稿、审核、统计与留痕", () => {
  test("A-19 按种子生成下一周草稿（70 条 DRAFT）", async ({ request }) => {
    const res = await request.post("/api/rollover", {
      data: { fromWeekStart: "2026-12-28", seed: 20261222, actor: "verifier" },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.weekStart).toBe("2027-01-04");
    expect(body.created).toBe(70);
    expect(body.skipped).toBe(0);
    expect(body.dates).toEqual([
      "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10",
    ]);
  });

  test("A-20 新一周草稿落库且全为 DRAFT", async ({ request }) => {
    const week = await (await request.get("/api/week?week=2027-01-04")).json();
    expect(week.shifts).toHaveLength(70);
    expect(week.shifts.every((s: any) => s.status === "DRAFT")).toBe(true);
  });

  test("A-21 同一周重复生成只跳过、不覆盖已有草稿", async ({ request }) => {
    const res = await request.post("/api/rollover", {
      data: { fromWeekStart: "2026-12-28", seed: 20261222 },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.created).toBe(0);
    expect(body.skipped).toBe(70);
  });

  test("A-22 生成结果无同一医生连续两个夜班", async ({ request }) => {
    const week = await (await request.get("/api/week?week=2027-01-04")).json();
    const nights = week.shifts.filter((s: any) => s.period === "NIGHT" && s.doctorId !== null);
    expect(nights).toHaveLength(14);
    for (const n of nights) {
      const prev = new Date(n.date + "T00:00:00Z");
      prev.setUTCDate(prev.getUTCDate() - 1);
      const prevDate = prev.toISOString().slice(0, 10);
      const clash = nights.find((o: any) => o.date === prevDate && o.doctorId === n.doctorId);
      expect(clash, `${n.doctorId} 在 ${prevDate} 与 ${n.date} 连上两个夜班`).toBeUndefined();
    }
  });

  test("A-23 审核确认把草稿转已确认并升版本", async ({ request }) => {
    const week = await (await request.get("/api/week?week=2027-01-04")).json();
    const draft = week.shifts.find((s: any) => s.status === "DRAFT");
    const res = await request.post(`/api/shifts/${draft.id}/confirm`, { data: { actor: "verifier" } });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.shift.status).toBe("CONFIRMED");
    expect(body.shift.version).toBe(draft.version + 1);
  });

  test("A-24 非草稿再次审核回 400 VALIDATION", async ({ request }) => {
    const week = await (await request.get("/api/week?week=2027-01-04")).json();
    const confirmed = week.shifts.find((s: any) => s.status === "CONFIRMED");
    const res = await request.post(`/api/shifts/${confirmed.id}/confirm`, { data: {} });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION");
  });

  test("A-25 提交过期 expectedVersion 回 409 VERSION_CONFLICT", async ({ request }) => {
    // 自带数据：先落一条新排班拿到 v1，再以 expectedVersion=0 提交
    const created = await request.post("/api/shifts", {
      data: { date: "2026-12-24", period: "PM", roomId: 3, doctorId: 1, actor: "verifier" },
    });
    expect(created.status()).toBe(200);
    const stale = await request.post("/api/shifts", {
      data: { date: "2026-12-24", period: "PM", roomId: 3, doctorId: 1, expectedVersion: 0 },
    });
    expect(stale.status()).toBe(409);
    const body = await stale.json();
    expect(body.error.code).toBe("VERSION_CONFLICT");
    expect(body.error.message).toContain("刷新");
  });

  test("A-26 每人每周统计 6 行且班次总数闭合", async ({ request }) => {
    const stats = await (await request.get(`/api/stats?week=${WEEK1}`)).json();
    expect(stats.rows).toHaveLength(6);
    expect(stats.totalShifts + stats.vacantShifts).toBe(70);
    expect(stats.rows.reduce((a: number, r: any) => a + r.nights, 0)).toBe(14);
    expect(stats.rows.map((r: any) => r.code)).toEqual(["D01", "D02", "D03", "D04", "D05", "D06"]);
  });

  test("A-27 本周连续夜班人员名单为空", async ({ request }) => {
    const stats = await (await request.get(`/api/stats?week=${WEEK1}`)).json();
    expect(stats.consecutiveNightDoctors).toEqual([]);
  });

  test("A-28 CSV 导出 70 行数据 + 1 行表头", async ({ request }) => {
    const res = await request.get(`/api/export?week=${WEEK1}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    const lines = (await res.text()).trimEnd().split("\n");
    expect(lines).toHaveLength(71);
    expect(lines[0].startsWith("周次,日期,星期,时段,诊室,医生,职称,状态,版本")).toBe(true);
    expect(lines[1]).toContain("周一");
  });

  test("A-29 审计日志记全七类动作且带操作人与时间", async ({ request }) => {
    const body = await (await request.get("/api/audit?limit=300")).json();
    const actions = new Set(body.audit.map((a: any) => a.action));
    for (const a of ["SHIFT_ASSIGN", "SHIFT_VACATE", "LEAVE_CREATE", "WAITLIST_ADD", "ROLLOVER", "SHIFT_CONFIRM"]) {
      expect(actions, `缺审计动作 ${a}`).toContain(a);
    }
    expect(body.audit[0].actor).toBeTruthy();
    expect(body.audit[0].at).toBeTruthy();
  });

  test("A-30 跨月周（含 2027-01-01）照常返回 7 天", async ({ request }) => {
    const week = await (await request.get("/api/week?week=2026-12-28")).json();
    expect(week.weekStart).toBe("2026-12-28");
    expect(week.dates).toContain("2027-01-01");
    expect(week.dates).toHaveLength(7);
  });

  test("A-31 手工把医生排到相邻两夜的夜班被拒 409 CONSECUTIVE_NIGHT", async ({ request }) => {
    // 2026-12-26 夜班为 D05、D06；把 D05 再排到 2026-12-27 夜班 → 连续两个夜班
    const res = await request.post("/api/shifts", {
      data: { date: "2026-12-27", period: "NIGHT", roomId: 3, doctorId: 5, actor: "verifier" },
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("CONSECUTIVE_NIGHT");
    expect(body.error.message).toBe("连续夜班限制");
  });
});

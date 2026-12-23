import { expect, test } from "@playwright/test";

// 界面层验收：真实浏览器、真实点击与键盘，不 mock 接口。
const WEEK1 = "2026-12-21";

function contrast(rgb1: number[], rgb2: number[]): number {
  const lum = (c: number[]) => {
    const s = c.slice(0, 3).map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
  };
  const a = lum(rgb1);
  const b = lum(rgb2);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test.describe("排班界面", () => {
  test("UI-01 首屏 1500ms 内可见且网格 84 格齐全", async ({ page }) => {
    const t0 = Date.now();
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await expect(page.getByTestId("week-title")).toBeVisible();
    const elapsed = Date.now() - t0;
    expect(elapsed, `首屏耗时 ${elapsed}ms`).toBeLessThan(1500);
    await expect(page.getByTestId("week-title")).toContainText(WEEK1);
    const cells = page.locator('[data-testid^="cell-2026"]');
    await expect(cells).toHaveCount(84);
    await expect(page.getByTestId("cell-doctor-2026-12-21-AM-1")).toContainText("张云帆");
  });

  test("UI-02 键盘 Tab/Enter 可打开编辑区并把焦点交给医生下拉", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("cell-2026-12-27-NIGHT-1").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("editor")).toBeVisible();
    await expect(page.getByTestId("doctor-select")).toBeFocused();
  });

  test("UI-03 冲突保存被拦，横幅显示 409 与医生时段冲突", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("cell-2026-12-26-AM-1").click();
    await page.getByTestId("doctor-select").selectOption({ label: "D02 李承泽（主任医师）" });
    await page.getByTestId("save-btn").click();
    const banner = page.getByTestId("banner");
    await expect(banner).toContainText("409");
    await expect(banner).toContainText("医生时段冲突");
    // 冲突后单元格仍是空缺
    await expect(page.getByTestId("cell-doctor-2026-12-26-AM-1")).toHaveText("空缺");
  });

  test("UI-04 选中空缺格排入医生并落库显示已确认", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("cell-2026-12-24-PM-3").click();
    await page.getByTestId("doctor-select").selectOption({ label: "D01 张云帆（主任医师）" });
    await page.getByTestId("save-btn").click();
    await expect(page.getByTestId("banner")).toContainText("已保存排班");
    await expect(page.getByTestId("cell-doctor-2026-12-24-PM-3")).toContainText("张云帆");
    await expect(page.getByTestId("cell-status-2026-12-24-PM-3")).toContainText("已确认");
  });

  test("UI-05 保存接口 300ms 门槛", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    const ms = await page.evaluate(async () => {
      const t0 = performance.now();
      const res = await fetch("/api/shifts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: "2026-12-26",
          period: "AM",
          roomId: 1,
          doctorId: 1,
          actor: "ui-verifier",
        }),
      });
      await res.json();
      return performance.now() - t0;
    });
    expect(ms, `保存接口耗时 ${ms.toFixed(1)}ms`).toBeLessThan(300);
  });

  test("UI-06 候补抽屉按等级排序展示", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("open-waitlist-2026-12-21-AM").click();
    await expect(page.getByTestId("waitlist-drawer")).toBeVisible();
    await expect(page.getByTestId("waitlist-item-0")).toContainText("李承泽");
    await expect(page.getByTestId("waitlist-item-0")).toContainText("等级 3");
    // 同队列下一位是 D06（1 级），等级低者在后
    await expect(page.getByTestId("waitlist-item-1")).toContainText("等级 1");
  });

  test("UI-07 抽屉内登记请假并回显自动补位结果", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("open-waitlist-2026-12-21-AM").click();
    await page.getByTestId("leave-doctor").selectOption("3");
    await page.getByTestId("leave-reason").fill("外派培训");
    await page.getByTestId("leave-submit").click();
    const banner = page.getByTestId("banner");
    await expect(banner).toContainText("请假已登记");
    await expect(banner).toContainText("自动补位");
  });

  test("UI-08 导出链接指向 CSV 接口且内容首行是表头", async ({ page, request }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    const href = await page.getByTestId("export-link").getAttribute("href");
    expect(href).toContain("/api/export?week=2026-12-21");
    const res = await request.get(href as string);
    expect(res.status()).toBe(200);
    expect((await res.text()).split("\n")[0]).toContain("周次");
  });

  test("UI-09 一键生成下一周草稿并跳到新周", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("rollover-btn").click();
    await expect(page.getByTestId("banner")).toContainText("已生成下一周草稿");
    await expect(page.getByTestId("week-title")).toContainText("2026-12-28");
    await expect(page.getByTestId("cell-status-2026-12-28-AM-1")).toContainText("草稿");
  });

  test("UI-10 统计页 6 行且数字列为纯数字", async ({ page }) => {
    await page.goto(`/stats?week=${WEEK1}`, { waitUntil: "load" });
    await expect(page.locator('[data-testid="stats-table"] tbody tr')).toHaveCount(6);
    await expect(page.getByTestId("stat-D01-shifts")).toHaveText(/^\d+$/);
    await expect(page.getByTestId("stat-D02-nights")).toHaveText(/^\d+$/);
  });

  test("UI-11 审计页至少一条记录且含操作人", async ({ page }) => {
    await page.goto("/audit", { waitUntil: "load" });
    const rows = page.locator('[data-testid="audit-table"] tbody tr');
    expect(await rows.count()).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId("audit-table")).toContainText("SHIFT_ASSIGN");
  });

  test("UI-12 主按钮与标题文字对比度达到 4.5", async ({ page }) => {
    await page.goto(`/schedule?week=${WEEK1}`, { waitUntil: "load" });
    await page.getByTestId("cell-2026-12-27-NIGHT-2").click();
    await expect(page.getByTestId("editor")).toBeVisible();
    const result = await page.evaluate(() => {
      const parse = (s: string) => (s.match(/\d+/g) ?? []).slice(0, 3).map(Number);
      const btn = document.querySelector('[data-testid="save-btn"]') as HTMLElement | null;
      const title = document.querySelector('[data-testid="week-title"]') as HTMLElement | null;
      const pick = (el: HTMLElement | null) => {
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { fg: parse(cs.color), bg: parse(cs.backgroundColor) };
      };
      return { btn: pick(btn), title: pick(title) };
    });
    expect(result.title).not.toBeNull();
    expect(result.btn).not.toBeNull();
    // 标题为深色字压在白底卡片上
    expect(contrast(result.title!.fg, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    // 主按钮为白字压深蓝底，按实测计算值判定
    expect(contrast(result.btn!.fg, result.btn!.bg)).toBeGreaterThanOrEqual(4.5);
  });
});

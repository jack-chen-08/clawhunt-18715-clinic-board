import { chromium } from "@playwright/test";
const base = process.env.BASE || "http://127.0.0.1:3102";
const WEEK = "2026-12-21";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
const first = [];
for (let i = 0; i < 5; i += 1) {
  const t0 = Date.now();
  await p.goto(`${base}/schedule?week=${WEEK}`, { waitUntil: "load" });
  await p.getByTestId("week-title").waitFor({ state: "visible" });
  first.push(Date.now() - t0);
}
const save = [];
for (let i = 0; i < 5; i += 1) {
  const r = await p.evaluate(async (i) => {
    const body = { date: "2026-12-26", period: "AM", roomId: 1, doctorId: 1, actor: "perf-probe" };
    const t0 = performance.now();
    const res = await fetch("/api/shifts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const ms = Math.round(performance.now() - t0);
    return { ms, status: res.status };
  }, i);
  save.push(r);
}
const cells = await p.locator('[data-testid^="cell-2026"]').count();
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
console.log(JSON.stringify({
  base, node: process.version,
  firstScreenMs: first, firstScreenMedian: med(first), firstScreenMax: Math.max(...first),
  saveMs: save, saveMedian: med(save.map((s) => s.ms)),
  saveStatuses: save.map((s) => s.status),
  cells,
}, null, 2));
await b.close();

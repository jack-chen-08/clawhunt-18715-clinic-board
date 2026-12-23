import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const base = "http://127.0.0.1:3100";
const out = process.env.SHOT_DIR;
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 950 }, deviceScaleFactor: 1 });
await p.goto(base + "/schedule", { waitUntil: "networkidle" });
await p.screenshot({ path: out + "/01_schedule.png", fullPage: true });
// 打开编辑区（点一个格子）
const cell = p.locator('[data-testid^="cell-doctor-"]').first();
await cell.click();
await p.waitForTimeout(400);
await p.screenshot({ path: out + "/02_schedule_editor.png", fullPage: true });
const cancel = p.locator('[data-testid="editor-cancel"]');
if (await cancel.count()) await cancel.first().click();
// 候补抽屉
const opener = p.locator('[data-testid^="open-waitlist-"]').first();
if (await opener.count()) { await opener.click(); await p.waitForTimeout(500); await p.screenshot({ path: out + "/03_waitlist_drawer.png", fullPage: true }); }
await p.goto(base + "/stats", { waitUntil: "networkidle" });
await p.screenshot({ path: out + "/04_stats.png", fullPage: true });
await p.goto(base + "/audit", { waitUntil: "networkidle" });
await p.screenshot({ path: out + "/05_audit.png", fullPage: true });
await b.close();
console.log("SHOTS_DONE");

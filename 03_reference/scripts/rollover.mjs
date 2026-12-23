#!/usr/bin/env node
//
// 18715 跨周草稿生成触发器：调用 POST /api/rollover（crontab 每周一 00:00 执行）
// 用法：node scripts/rollover.mjs [--from 2026-12-28] [--seed 20261222] [--base http://127.0.0.1:3100]
//
const argv = process.argv.slice(2);
function argOf(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i > -1 && argv[i + 1] ? argv[i + 1] : fallback;
}

const base = argOf("base", process.env.ROLLOVER_BASE || "http://127.0.0.1:3100");
const payload = {
  fromWeekStart: argOf("from", null),
  seed: Number(argOf("seed", "20261222")),
  actor: "cron-rollover",
};

const res = await fetch(`${base}/api/rollover`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(payload),
});
const text = await res.text();
if (!res.ok) {
  console.error(`rollover 失败（HTTP ${res.status}）：${text}`);
  process.exit(1);
}
console.log(text);

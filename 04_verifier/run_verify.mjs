#!/usr/bin/env node
//
// 统一验证入口：单元测试（vitest）+ 接口与界面测试（playwright）。
//   node run_verify.mjs --target ../03_reference --port 3100
// 输出每个阶段的 failed/passed 与总计，并落一份 JSON 摘要到 /tmp。
//
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const targetArg = arg("target", "../03_reference");
const target = path.resolve(__dirname, targetArg);
const port = Number(arg("port", "3100"));
const label = arg("label", path.basename(target));
const base = `http://127.0.0.1:${port}`;
const skipBuild = argv.includes("--no-build");
const tag = `${label}-${port}`;

const unitJson = `/tmp/verify_unit_${tag}.json`;
const apiJson = `/tmp/verify_api_${tag}.json`;
const e2eJson = `/tmp/verify_e2e_${tag}.json`;

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function seed() {
  const code = sh("node", ["scripts/seed.mjs", "--seed", "20261222"], { cwd: target });
  if (code !== 0) throw new Error("种子导入失败");
}

async function waitForHealth(ms = 90_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return true;
    } catch {
      /* 还没起来 */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function tallyVitest(file) {
  const data = readJson(file);
  if (!data) return { failed: 0, passed: 0, skipped: 0, missing: true };
  let failed = data.numFailedTests ?? 0;
  // 导入失败的文件计 1 条失败（该文件内断言无法执行）
  for (const tr of data.testResults ?? []) {
    if (tr.status === "failed" && (tr.assertionResults ?? []).length === 0) failed += 1;
  }
  return { failed, passed: data.numPassedTests ?? 0, skipped: data.numPendingTests ?? 0 };
}

function tallyPlaywright(file) {
  const data = readJson(file);
  if (!data) return { failed: 0, passed: 0, skipped: 0, missing: true };
  const s = data.stats ?? {};
  return { failed: s.unexpected ?? 0, passed: s.expected ?? 0, skipped: s.skipped ?? 0 };
}

const summary = { target: targetArg, port, label, phases: {} };

// ⓿ 先腾空端口：上一轮遗留的 next start 会占着旧构建（静态 chunk 会回 400），
//    测试就会悄悄跑到旧服务器上，这里必须先清干净。
spawnSync("bash", ["-lc", `pkill -f 'next-server' >/dev/null 2>&1; fuser -k ${port}/tcp >/dev/null 2>&1 || true`], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));

// ① 构建
if (!skipBuild) {
  console.log(`\n[verify] 构建 ${targetArg}`);
  const code = sh("npm", ["run", "build"], { cwd: target });
  if (code !== 0) {
    console.error("[verify] 构建失败，终止");
    process.exit(2);
  }
}

// ② 数据库迁移 + 种子
console.log(`\n[verify] 迁移与种子`);
if (sh("npx", ["prisma", "migrate", "deploy"], { cwd: target }) !== 0) process.exit(2);
seed();

// ③ 起服务
const server = spawn("npx", ["next", "start", "-p", String(port)], {
  cwd: target,
  env: { ...process.env, PORT: String(port) },
  stdio: "ignore",
  detached: false,
});
const healthy = await waitForHealth();
if (!healthy || server.exitCode !== null) {
  console.error(`[verify] 服务未就绪（exitCode=${server.exitCode}）`);
  console.error("[verify] 服务未在 90s 内就绪");
  server.kill("SIGKILL");
  process.exit(2);
}
console.log(`[verify] 服务就绪 ${base}`);

// ④ 单元测试（纯规则，不依赖服务）
console.log(`\n[verify] 单元测试`);
sh("npx", ["vitest", "run", "--reporter=json", `--outputFile=${unitJson}`], {
  cwd: __dirname,
  env: { ...process.env, VERIFY_TARGET: path.relative(__dirname, target) },
});
summary.phases.unit = tallyVitest(unitJson);

// ⑤ 接口测试
console.log(`\n[verify] 接口测试`);
seed();
sh("npx", ["playwright", "test", "tests/api"], {
  cwd: __dirname,
  env: { ...process.env, BASE_URL: base, PW_JSON: apiJson },
});
summary.phases.api = tallyPlaywright(apiJson);

// ⑥ 界面测试
console.log(`\n[verify] 界面测试`);
seed();
sh("npx", ["playwright", "test", "tests/e2e"], {
  cwd: __dirname,
  env: { ...process.env, BASE_URL: base, PW_JSON: e2eJson },
});
summary.phases.e2e = tallyPlaywright(e2eJson);

server.kill("SIGKILL");

const total = Object.values(summary.phases).reduce(
  (acc, p) => ({
    failed: acc.failed + p.failed,
    passed: acc.passed + p.passed,
    skipped: acc.skipped + p.skipped,
  }),
  { failed: 0, passed: 0, skipped: 0 },
);
summary.total = total;

const lines = Object.entries(summary.phases).map(
  ([k, p]) => `[verify] ${k.padEnd(5)} failed=${p.failed} passed=${p.passed} skipped=${p.skipped}`,
);
console.log(`\n${lines.join("\n")}`);
console.log(`[verify] summary: ${total.failed} failed, ${total.passed} passed (${total.skipped} skipped)`);
fs.writeFileSync(`/tmp/verify_summary_${tag}.json`, JSON.stringify(summary, null, 2));
process.exit(total.failed === 0 ? 0 : 1);

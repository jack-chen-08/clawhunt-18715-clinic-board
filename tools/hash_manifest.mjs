#!/usr/bin/env node
/**
 * hash_manifest.mjs — 生成 / 校验交付包全量指纹（MANIFEST.sha256）。
 *
 * 用法：
 *   node tools/hash_manifest.mjs           生成（写 MANIFEST.sha256）
 *   node tools/hash_manifest.mjs --check   校验现有 MANIFEST.sha256
 *
 * 排除项：node_modules、.next、test-results、playwright-report、prisma/dev.db、.env、
 *         以及 MANIFEST.sha256 自身。其余文件逐字节 sha256，路径用 / 分隔并相对包根。
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve, relative, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = resolve(root, "MANIFEST.sha256");
const SKIP_DIRS = new Set(["node_modules", ".next", "test-results", "playwright-report", ".git", "__pycache__"]);
const SKIP_FILES = new Set([".env", "dev.db", "dev.db-journal", "MANIFEST.sha256", ".DS_Store"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(name)) continue;
      walk(full, out);
    } else if (st.isFile()) {
      if (SKIP_FILES.has(name)) continue;
      out.push(full);
    }
  }
  return out;
}

const files = walk(root).sort();
const lines = files.map((f) => {
  const h = createHash("sha256").update(readFileSync(f)).digest("hex");
  return `${h}  ${relative(root, f).split("\\").join("/")}`;
});

if (process.argv.includes("--check")) {
  if (!existsSync(manifestPath)) {
    console.log("MANIFEST_MISSING 请先运行 node tools/hash_manifest.mjs 生成");
    process.exit(1);
  }
  const want = readFileSync(manifestPath, "utf8").trim().split(/\r?\n/);
  const have = lines;
  const wantSet = new Map(want.map((l) => [l.slice(66), l.slice(0, 64)]));
  const haveSet = new Map(have.map((l) => [l.slice(66), l.slice(0, 64)]));
  const problems = [];
  for (const [p, h] of haveSet) if (!wantSet.has(p)) problems.push(`新增未登记：${p}`);
  for (const [p, h] of wantSet) if (!haveSet.has(p)) problems.push(`清单有但文件缺失：${p}`);
  for (const [p, h] of haveSet) if (wantSet.has(p) && wantSet.get(p) !== h) problems.push(`内容已变：${p}`);
  if (problems.length === 0) {
    console.log(`MANIFEST_OK ${have.length} 个文件逐字节一致`);
    process.exit(0);
  }
  console.log(`MANIFEST_FAIL 共 ${problems.length} 处：`);
  for (const p of problems) console.log(" - " + p);
  process.exit(1);
}

writeFileSync(manifestPath, lines.join("\n") + "\n", "utf8");
console.log(`MANIFEST_WRITTEN ${lines.length} 个文件 -> MANIFEST.sha256`);

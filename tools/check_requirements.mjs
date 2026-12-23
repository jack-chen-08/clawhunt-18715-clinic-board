#!/usr/bin/env node
/**
 * check_requirements.mjs — 断言「需求编号 ↔ 验收口径 ↔ 验收用例」三层映射无空项、无悬空引用。
 *
 * 用法：node tools/check_requirements.mjs   （在交付根目录或任意目录均可）
 * 退出码：0 = 全部闭合；1 = 有空项或悬空引用（逐条打印）。
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const reqPath = resolve(root, "01_requirement/需求说明.md");
const accPath = resolve(root, "01_requirement/验收口径.md");
const apiSpec = resolve(root, "04_verifier/tests/api/api.spec.ts");
const uiSpec = resolve(root, "04_verifier/tests/e2e/ui.spec.ts");
const unitDir = resolve(root, "04_verifier/tests/unit");

const problems = [];
const must = (p) => {
  if (!existsSync(p)) problems.push(`缺少文件：${p.slice(root.length + 1)}`);
  return existsSync(p) ? readFileSync(p, "utf8") : "";
};

const req = must(reqPath);
const acc = must(accPath);
const api = must(apiSpec);
const ui = must(uiSpec);

// 1. 需求说明里出现的全部编号（R1-1 … R3-6）
const reqIds = [...new Set(req.match(/R[1-3]-\d+/g) ?? [])].sort();

// 2. 验收口径表格里的行：| 编号 | 需求要点 | 验收方式 | 期望结果 |
const rows = new Map();
for (const line of acc.split(/\r?\n/)) {
  const m = line.match(/^\|\s*(R[1-3]-\d+)\s*\|(.*)\|(.*)\|(.*)\|\s*$/);
  if (!m) continue;
  rows.set(m[1], { point: m[2].trim(), method: m[3].trim(), expect: m[4].trim() });
}

for (const id of reqIds) {
  const row = rows.get(id);
  if (!row) {
    problems.push(`需求编号 ${id} 在验收口径.md 中没有对应行`);
    continue;
  }
  if (!row.point) problems.push(`${id} 的需求要点为空`);
  if (!row.method || row.method === "—" || row.method === "-") problems.push(`${id} 的验收方式为空`);
  if (!row.expect) problems.push(`${id} 的期望结果为空`);
}

// 3. 悬空引用：验收口径里提到的 A-xx / UI-xx 必须真的在 spec 里存在
for (const id of rows.keys()) {
  if (!reqIds.includes(id)) problems.push(`验收口径.md 多出需求说明里没有的编号 ${id}`);
  const { method } = rows.get(id);
  for (const a of method.match(/A-\d+/g) ?? []) {
    if (!api.includes(`"${a} `) && !api.includes(`${a} `)) problems.push(`${id} 引用的接口用例 ${a} 在 api.spec.ts 中不存在`);
  }
  for (const u of method.match(/UI-\d+/g) ?? []) {
    if (!ui.includes(`${u} `)) problems.push(`${id} 引用的界面用例 ${u} 在 ui.spec.ts 中不存在`);
  }
  for (const f of method.match(/tests\/unit\/[a-z]+\.test\.ts/g) ?? []) {
    if (!existsSync(resolve(unitDir, f.split("/").pop()))) problems.push(`${id} 引用的单元测试文件 ${f} 不存在`);
  }
}

// 4. 反向：验收用例编号应当被至少一个需求编号引用（防止有断言无人认领）
const referencedA = new Set();
const referencedUI = new Set();
for (const { method } of rows.values()) {
  for (const a of method.match(/A-\d+/g) ?? []) referencedA.add(a);
  for (const u of method.match(/UI-\d+/g) ?? []) referencedUI.add(u);
}
const allA = [...new Set(api.match(/A-\d+/g) ?? [])];
const allUI = [...new Set(ui.match(/UI-\d+/g) ?? [])];
for (const a of allA) if (!referencedA.has(a)) problems.push(`接口用例 ${a} 未被任何需求编号引用`);
for (const u of allUI) if (!referencedUI.has(u)) problems.push(`界面用例 ${u} 未被任何需求编号引用`);

// 5. 计数汇报
console.log(`需求编号：${reqIds.length} 条（${reqIds[0]} … ${reqIds[reqIds.length - 1]}）`);
console.log(`验收口径行：${rows.size} 行`);
console.log(`用例覆盖：接口 A-${allA.length} 条、界面 UI-${allUI.length} 条、单测文件 ${existsSync(unitDir) ? "存在" : "缺失"}`);
if (problems.length === 0) {
  console.log("REQUIREMENTS_MAP_OK 全部闭合，无空项、无悬空引用");
  process.exit(0);
}
console.log(`REQUIREMENTS_MAP_FAIL 共 ${problems.length} 处：`);
for (const p of problems) console.log(" - " + p);
process.exit(1);

# 社区诊所排班与候补看板 · 交付包（Next.js 14 全栈）

固定种子 `20261222`；单库单进程，无需外部服务。技术栈：Next.js 14 App Router + TypeScript 5 + Prisma 5（SQLite）+ Tailwind 3 + Vitest 2 + Playwright 1.66。

## 目录树

```
交付_18715/
├── README.md                        本文件
├── MANIFEST.sha256                  全量文件指纹（不含 node_modules / .next / dev.db / .env）
├── 01_requirement/
│   ├── 需求说明.md                  R1/R2/R3 委托方口吻正文（R1-1 … R3-6）
│   └── 验收口径.md                  编号 → verifier 用例编号对照表
├── 02_input/
│   ├── data/                        种子数据 CSV × 5 + meta.json（sha256 基准）
│   ├── docs/
│   │   ├── 字段字典.md              7 张表逐字段口径
│   │   ├── 规格表.md                页面/键盘/状态流转/接口/错误码/性能口径
│   │   └── design/                  参考截图（/schedule、/stats、/audit、候补抽屉）
│   └── scripts/gen_seed.py          固定种子生成器（重跑两次逐字节一致）
├── 02_starter/                      可跑初始工程（R1 基线 + 6 条既有单测，R2/R3 留 TODO）
│   ├── app/ components/ src/        Next.js 页面、组件、domain 规则内核与 lib
│   ├── prisma/                      schema、migration、seed-data CSV
│   ├── scripts/seed.mjs             CSV → SQLite 入库
│   └── tests/domain.test.ts         6 条既有单测
├── 03_reference/                    参考解（R1/R2/R3 全量）
│   ├── src/domain/                  conflict / csv / rollover / waitlist / week / types 纯 TS 内核
│   ├── src/lib/repo.ts              仓储层（事务、审计、候补补位、跨周）
│   ├── app/api/**/route.ts          12 个路由文件 14 个方法
│   ├── app/{schedule,stats,audit}   三个页面
│   ├── components/ScheduleBoard.tsx 排班看板 + 候补抽屉 + 编辑区
│   └── scripts/seed.mjs rollover.mjs
├── 04_verifier/
│   ├── run_verify.mjs               一键验收（build → migrate+seed → start → vitest → api → e2e）
│   ├── tests/unit/                  5 文件 45 条单元测试
│   ├── tests/api/api.spec.ts        31 条接口用例（A-01 … A-31）
│   ├── tests/e2e/ui.spec.ts         12 条界面用例（UI-01 … UI-12）
│   ├── 反例说明.md                  每条规则的反例（删规则必挂）
│   ├── 等价实现说明.md              可达同一验收结论的多种实现
│   └── scripts/                     参考截图脚本、性能探测脚本
├── 05_license/
│   ├── 授权说明.md                  第三方依赖许可清单与自查口径
│   ├── licenses/                    逐个依赖的 LICENSE 原文（11 份）
│   └── verify_log.txt               干净目录复现日志（参考解 88/0、starter 34 挂）+ 性能数字 + 负例留数
├── docs/
│   └── 交付回执_18715_20261223.md    本次交付范围、实测汇总、已修项、已知局限
└── tools/
    ├── check_requirements.mjs       断言需求编号 ↔ 验收用例映射无空项
    └── hash_manifest.mjs            MANIFEST.sha256 生成/校验
```

## 三步复现

```bash
# 1. 起参考解（干净目录）
cd 03_reference && npm ci && npx prisma migrate deploy && npm run seed && npm run dev   # http://127.0.0.1:3000

# 2. 跑全套验收（自带 build / 迁移 / 种子 / 起服务 / 单测 / 接口 / 界面）
cd 04_verifier && npm ci && npx playwright install chromium
node run_verify.mjs --target ../03_reference

# 3. 对照 starter（应只过 R1 基线）
node run_verify.mjs --target ../02_starter --port 3101
```

验收环境：Node 20 LTS 及以上 + npm 10；本包实测 node v22.22.3 / npm 10.9.8（见 `05_license/verify_log.txt`）。

## 口径约定

- 错误响应统一 `{ "error": { "code": "...", "message": "..." } }`，错误码见 `02_input/docs/规格表.md` 第 5 节。
- 种子固定 `20261222`；重跑两次 `dataSha256` 必须等于 `a475cc20e69db22e16f21086ca2ac6ad830186b00fe65f3ed0ded96981fc4d7c`。
- 数据全虚拟：医生姓名、诊室名均为示例，无真实客户与患者信息；正文与代码不含外链与内部代号。
- 状态机：`Shift.status ∈ {DRAFT, CONFIRMED, VACANT}`；`WaitlistEntry.status ∈ {WAITING, FILLED}`。

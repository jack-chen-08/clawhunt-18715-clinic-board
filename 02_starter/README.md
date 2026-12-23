# 社区诊所排班与候补看板 · 参考解（03_reference）

Next.js 14（App Router）＋ TypeScript 5 ＋ Prisma 5（SQLite）＋ Tailwind CSS 3 ＋ Vitest。

## 三步启动

```bash
npm ci
npx prisma migrate deploy && npm run seed
npm run dev
```

启动后打开 `http://127.0.0.1:3000/schedule`；`curl http://127.0.0.1:3000/api/health` 返回 `{"status":"ok",...}`。

## 端口与数据库

- 默认端口 3000，可用 `PORT=3100 npm run dev` 覆盖。
- 数据库文件 `prisma/dev.db`，连接串由 `.env` 的 `DATABASE_URL` 注入；换 PostgreSQL 时把 `prisma/schema.prisma` 的 `provider` 改为 `postgresql` 并替换连接串即可，业务代码不读方言。

## 功能对照

| 需求 | 落点 |
|---|---|
| R1 周排班与冲突拦截 | `src/domain/conflict.ts`、`app/api/shifts/route.ts` |
| R1 周视图 | `app/api/week/route.ts`、`components/ScheduleBoard.tsx` |
| R2 候补队列与自动补位 | `src/domain/waitlist.ts`、`app/api/waitlist/route.ts`、`app/api/leaves/route.ts` |
| R2 跨周草稿生成 | `src/domain/rollover.ts`、`app/api/rollover/route.ts`、`scripts/rollover.mjs` |
| R2 每人每周统计 | `app/api/stats/route.ts`、`app/stats/page.tsx` |
| R3 审计日志 | `src/lib/repo.ts`（`audit()`）、`app/api/audit/route.ts`、`app/audit/page.tsx` |
| R3 CSV 导出 | `src/domain/csv.ts`、`app/api/export/route.ts` |
| R3 乐观锁 409 | `saveShift()` 的 `expectedVersion` 分支 |

## 既有单测

```bash
npm test        # tests/domain.test.ts，6 条 R1 回归用例
```

# 参考截图（设计基准）

由 `04_verifier/scripts/capture_design_shots.mjs` 在参考解（种子 `20261222`、`/schedule?week=2026-12-21`）上真机截取，视口 1440×950，chromium headless。

| 文件 | 截取页面 / 状态 | 说明 |
|---|---|---|
| `01_schedule.png` | `/schedule?week=2026-12-21` 首屏 | 周切换（上一周 / 当前周 → 周起始 2026-12-21 / 下一周）、生成下一周草稿、导出本周 CSV；7 个日期卡片 × AM/PM/NIGHT × 4 诊室 = 84 格；已确认 / 草稿 / 空缺三态 |
| `02_schedule_editor.png` | 点击格子后的编辑区 | 编辑区（doctor-select 下拉 + 保存按钮），冲突时横幅显示 `409` 与「医生时段冲突」 |
| `03_waitlist_drawer.png` | 打开某班次的候补抽屉 | 标题格式「YYYY-MM-DD 时段 · 候补队列与请假」；候补顺序按等级降序、同级按到达时间；下方为请假登记（医生下拉 + 事由 + 提交请假） |
| `04_stats.png` | `/stats?week=2026-12-21` | 6 行（每医生一行），列为 工号 / 姓名 / 职称 / 班次 / 夜班（数字列为纯数字）；表上方一行汇总「合计已排班次 N 个，空缺 M 个；连续夜班人员：无」 |
| `05_audit.png` | `/audit` | 审计流水，含操作人、动作、实体、时间 |

复现截图：

```bash
cd 03_reference && npx prisma migrate deploy && npm run seed && npm run build && npx next start -p 3100 &
cd 04_verifier && npm ci && SHOT_DIR=../02_input/docs/design node scripts/capture_design_shots.mjs
```

配色口径：主色 `#1d4ed8`（与白底对比度 ≥ 4.5）、正文 `#0f172a`、错误横幅 `#b91c1c` 红底白字；不依赖颜色单独传达状态（状态另有文字 已确认 / 草稿 / 空缺）。

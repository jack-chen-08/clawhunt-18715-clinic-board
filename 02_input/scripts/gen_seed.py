#!/usr/bin/env python3
"""18715《社区诊所排班与候补看板》固定种子数据生成器。

用法:
    python3 02_input/scripts/gen_seed.py --seed 20261222 --out 02_input/data

输出（确定性，同一 seed 逐字节一致）:
    doctors.csv   6 名医生（虚拟姓名）
    rooms.csv     4 间诊室
    shifts.csv    2 周既有排班（2026-12-21 / 2026-12-28 两个周一所在周）
    waits.csv     12 条候补记录
    leaves.csv    1 条既有请假
    meta.json     规模摘要与校验和
"""
import argparse
import csv
import hashlib
import json
import os
import random

# 医生（虚拟姓名）：等级 1=住院医师 2=主治医师 3=主任医师
DOCTORS = [
    ("D01", "张云帆", "主任医师", 3),
    ("D02", "李承泽", "主任医师", 3),
    ("D03", "王砚秋", "主治医师", 2),
    ("D04", "赵承安", "主治医师", 2),
    ("D05", "孙予宁", "住院医师", 1),
    ("D06", "周知行", "住院医师", 1),
]
ROOMS = [("R1", "1号诊室"), ("R2", "2号诊室"), ("R3", "3号诊室"), ("R4", "4号诊室")]
PERIODS = ["AM", "PM", "NIGHT"]
WEEK_STARTS = ["2026-12-21", "2026-12-28"]

# 每日排班模板（医生下标按天平移，同一医生同一天不排同一时段；夜班按 2 天步进轮转，避免连续夜班）
AM_BASE = [0, 2, 3, 4]
PM_BASE = [4, 5, 0, 1]
NIGHT_BASE = [0, 1]


def add_days(week_start: str, offset: int) -> str:
    y, m, d = (int(x) for x in week_start.split("-"))
    import datetime
    dt = datetime.date(y, m, d) + datetime.timedelta(days=offset)
    return dt.isoformat()


def fmt_day(date_str: str) -> str:
    y, m, d = (int(x) for x in date_str.split("-"))
    import datetime
    dt = datetime.date(y, m, d)
    return f"2026-{m:02d}-{d:02d} 周{'一二三四五六日'[dt.weekday()]}"


def build_shifts(rng: random.Random):
    """两周排班：每日 AM 4 人 / PM 4 人 / NIGHT 2 人，共 10 个班次；第二周为 DRAFT。"""
    rows = []
    assigned = set()
    for w, wk in enumerate(WEEK_STARTS):
        for d in range(7):
            date = add_days(wk, d)
            am = [(AM_BASE[k] + d) % 6 for k in range(len(AM_BASE))]
            pm = [(PM_BASE[k] + d) % 6 for k in range(len(PM_BASE))]
            # 夜班按连续自然日轮转（跨周不重叠），保证既有排班不出现连续两个夜班
            night = [(NIGHT_BASE[k] + 2 * (w * 7 + d)) % 6 for k in range(len(NIGHT_BASE))]
            for period, docs in (("AM", am), ("PM", pm), ("NIGHT", night)):
                for i, doc_idx in enumerate(docs):
                    code = DOCTORS[doc_idx][0]
                    assigned.add((date, period, code))
                    rows.append({
                        "date": date,
                        "period": period,
                        "room_code": ROOMS[i][0],
                        "doctor_code": code,
                        "status": "CONFIRMED" if w == 0 else "DRAFT",
                        "version": 1,
                        "source": "SEED",
                    })

    def vacate(date, period, room_code=None, doctor_code=None):
        """把指定班次原位改为 VACANT（医生置空），保持 (date, period, room) 唯一。"""
        for r in rows:
            if r["date"] != date or r["period"] != period:
                continue
            if room_code and r["room_code"] == room_code:
                r["doctor_code"] = ""
                r["status"] = "VACANT"
                return r["room_code"]
            if doctor_code and r["doctor_code"] == doctor_code:
                r["doctor_code"] = ""
                r["status"] = "VACANT"
                return r["room_code"]
        raise SystemExit(f"vacate 目标不存在: {date} {period} {room_code or doctor_code}")

    # 既有空缺：2026-12-24 PM 3 号诊室（原排班取消）
    vacate("2026-12-24", "PM", room_code="R3")
    # 既有请假：D06 周知行 2026-12-26 AM 事假，原班次已腾空（见 leaves.csv L001）
    vacate("2026-12-26", "AM", doctor_code="D06")
    return rows, assigned


def build_waits(assigned):
    """12 条候补：给 6 个班次各挂 2 人；班次内等级高者在前，同级按工号先到先得。"""
    taken = {}
    for (date, period, code) in assigned:
        taken.setdefault((date, period), set()).add(code)

    slots = [
        ("2026-12-21", "AM", 2),
        ("2026-12-21", "PM", 2),
        ("2026-12-22", "NIGHT", 2),
        ("2026-12-24", "PM", 2),
        ("2026-12-25", "AM", 2),
        ("2026-12-28", "AM", 2),
    ]
    waits = []
    seq = 0
    for (date, period, count) in slots:
        free = [d for d in DOCTORS if d[0] not in taken.get((date, period), set())]
        free.sort(key=lambda d: (-d[3], d[0]))
        if (date, period) == ("2026-12-21", "AM"):
            # 周一上午候补首位固定为 李承泽（自检清单样例行）
            free.sort(key=lambda d: (0 if d[0] == "D02" else 1, -d[3], d[0]))
        for d in free[:count]:
            seq += 1
            waits.append({
                "id": f"W{seq:03d}",
                "date": date,
                "period": period,
                "doctor_code": d[0],
                "doctor_level": d[3],
                "created_at": f"{date}T08:{seq:02d}:00+08:00",
                "status": "WAITING",
            })
    return waits


def write_csv(path, rows, fields):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow(r)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=20261222)
    ap.add_argument("--out", default="02_input/data")
    args = ap.parse_args()
    rng = random.Random(args.seed)
    out = args.out
    os.makedirs(out, exist_ok=True)

    doctors = [{"code": c, "name": n, "title": t, "level": lv} for (c, n, t, lv) in DOCTORS]
    rooms = [{"code": c, "name": n} for (c, n) in ROOMS]
    shifts, assigned = build_shifts(rng)
    # 既有请假
    leaves = [{
        "id": "L001",
        "doctor_code": "D06",
        "date": "2026-12-26",
        "period": "AM",
        "reason": "事假",
        "created_at": "2026-12-25T18:30:00+08:00",
    }]
    waits = build_waits(assigned)

    write_csv(os.path.join(out, "doctors.csv"), doctors, ["code", "name", "title", "level"])
    write_csv(os.path.join(out, "rooms.csv"), rooms, ["code", "name"])
    write_csv(os.path.join(out, "shifts.csv"), shifts,
              ["date", "period", "room_code", "doctor_code", "status", "version", "source"])
    write_csv(os.path.join(out, "waits.csv"), waits,
              ["id", "date", "period", "doctor_code", "doctor_level", "created_at", "status"])
    write_csv(os.path.join(out, "leaves.csv"), leaves,
              ["id", "doctor_code", "date", "period", "reason", "created_at"])

    digest = hashlib.sha256()
    for name in ["doctors.csv", "rooms.csv", "shifts.csv", "waits.csv", "leaves.csv"]:
        with open(os.path.join(out, name), "rb") as f:
            digest.update(f.read())
    meta = {
        "seed": args.seed,
        "doctors": len(doctors),
        "rooms": len(rooms),
        "shifts": len(shifts),
        "waitlist": len(waits),
        "leaves": len(leaves),
        "weeks": WEEK_STARTS,
        "sha256": digest.hexdigest(),
    }
    with open(os.path.join(out, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2, sort_keys=True)
        f.write("\n")
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()

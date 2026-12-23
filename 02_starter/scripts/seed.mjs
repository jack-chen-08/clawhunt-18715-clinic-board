#!/usr/bin/env node
//
// 18715 种子脚本：从 prisma/seed-data/*.csv（源自 02_input/data，sha256 一致）导入 7 张表
// 用法：node scripts/seed.mjs [--seed 20261222] [--dir prisma/seed-data]
//
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function parseCsv(text) {
  const lines = text.replace(/\r\n/g, "\n").trim().split("\n");
  const header = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const cells = line.split(",");
    const row = {};
    header.forEach((h, i) => {
      row[h] = cells[i] === undefined ? "" : cells[i];
    });
    return row;
  });
}

async function main() {
  const seed = argOf("seed", "20261222");
  const dir = path.resolve(process.cwd(), argOf("dir", "prisma/seed-data"));
  const read = (name) => parseCsv(fs.readFileSync(path.join(dir, name), "utf8"));

  const doctorsCsv = read("doctors.csv");
  const roomsCsv = read("rooms.csv");
  const shiftsCsv = read("shifts.csv");
  const waitsCsv = read("waits.csv");
  const leavesCsv = read("leaves.csv");

  const digest = crypto.createHash("sha256");
  for (const name of ["doctors.csv", "rooms.csv", "shifts.csv", "waits.csv", "leaves.csv"]) {
    digest.update(fs.readFileSync(path.join(dir, name)));
  }
  const sha256 = digest.digest("hex");

  await prisma.notification.deleteMany();
  await prisma.waitlistEntry.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.shift.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.room.deleteMany();

  // 自增序列归零，保证重复导入后主键与首次一致（doctors 1..6 / rooms 1..4 / shifts 1..140）
  await prisma.$executeRawUnsafe("DELETE FROM sqlite_sequence");

  const docId = new Map();
  let seq = 0;
  for (const row of doctorsCsv) {
    seq += 1;
    const doc = await prisma.doctor.create({
      data: {
        id: seq,
        code: row.code,
        name: row.name,
        title: row.title,
        level: Number(row.level),
      },
    });
    docId.set(row.code, doc.id);
  }
  const roomId = new Map();
  seq = 0;
  for (const row of roomsCsv) {
    seq += 1;
    const room = await prisma.room.create({ data: { id: seq, code: row.code, name: row.name } });
    roomId.set(row.code, room.id);
  }

  for (const row of shiftsCsv) {
    await prisma.shift.create({
      data: {
        date: row.date,
        period: row.period,
        roomId: roomId.get(row.room_code),
        doctorId: row.doctor_code ? docId.get(row.doctor_code) : null,
        status: row.status,
        version: Number(row.version),
        source: row.source,
      },
    });
  }
  for (const row of waitsCsv) {
    await prisma.waitlistEntry.create({
      data: {
        date: row.date,
        period: row.period,
        doctorId: docId.get(row.doctor_code),
        level: Number(row.doctor_level),
        status: row.status,
        createdAt: new Date(row.created_at),
      },
    });
  }
  for (const row of leavesCsv) {
    await prisma.leave.create({
      data: {
        doctorId: docId.get(row.doctor_code),
        date: row.date,
        period: row.period,
        reason: row.reason,
        createdAt: new Date(row.created_at),
      },
    });
  }

  const summary = {
    seed: Number(seed),
    doctors: await prisma.doctor.count(),
    rooms: await prisma.room.count(),
    shifts: await prisma.shift.count(),
    drafted: await prisma.shift.count({ where: { status: "DRAFT" } }),
    vacant: await prisma.shift.count({ where: { status: "VACANT" } }),
    waitlist: await prisma.waitlistEntry.count(),
    leaves: await prisma.leave.count(),
    dataSha256: sha256,
  };
  console.log(JSON.stringify(summary));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

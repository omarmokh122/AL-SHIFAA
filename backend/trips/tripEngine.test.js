// Run: cd backend && npm test   (node --test, no extra dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";

import {
    buildStartRow,
    closeTripRow,
    findOpenForCar,
    parseKm,
    padTrip,
    tripFromRow,
    dayName,
    TRIP_OPEN,
    TRIP_DONE,
    TRIP_COLUMNS,
} from "./tripEngine.js";

const PHOTO = "https://drive.google.com/file/d/abc123/view";
const start = (over = {}) => ({
    branch: "بعلبك", date: "2026-12-17", shift: "الفترة الثالثة", carNumber: "3",
    carName: "سيارة إسعاف 2019", driver: "مسعف تجريبي", missionType: "حالة إسعافية",
    team: ["مسعف ٢", "مسعف ٣"], startKm: "152340", ...over,
});
const t0 = new Date("2026-12-17T13:00:00Z");

test("start: valid body → open row with server time, weekday and team", () => {
    const { errors, row } = buildStartRow(start(), t0);
    assert.deepEqual(errors, []);
    assert.equal(row.length, TRIP_COLUMNS);
    const t = tripFromRow(row);
    assert.match(t.id, /^T\d+$/);
    assert.equal(t.day, "الخميس");
    assert.equal(t.startAt, t0.toISOString());
    assert.equal(t.startKm, 152340);
    assert.equal(t.team, "مسعف ٢، مسعف ٣");
    assert.equal(t.status, TRIP_OPEN);
    assert.equal(t.recordedBy, "مسعف تجريبي", "falls back to the driver");
});

test("start: client cannot set its own start time", () => {
    const { row } = buildStartRow(start({ startAt: "2020-01-01T00:00:00Z" }), t0);
    assert.equal(tripFromRow(row).startAt, t0.toISOString());
});

test("start: rejects unknown branch, bad date, missing fields, bad km, foreign photo link", () => {
    assert.ok(buildStartRow(start({ branch: "بيروت" })).errors.includes("الفرع غير صحيح"));
    assert.ok(buildStartRow(start({ date: "17/12/2026" })).errors.includes("التاريخ غير صحيح"));
    assert.ok(buildStartRow(start({ driver: "  " })).errors.includes("اسم السائق مطلوب"));
    assert.ok(buildStartRow(start({ carNumber: "" })).errors.includes("السيارة مطلوبة"));
    assert.ok(buildStartRow(start({ startKm: "-5" })).errors.includes("قراءة العداد غير صحيحة"));
    assert.ok(buildStartRow(start({ startKm: "" })).errors.includes("قراءة العداد غير صحيحة"));
    assert.ok(buildStartRow(start({ startPhoto: "https://evil.example/x.jpg" })).errors.includes("رابط الصورة غير صحيح"));
});

test("start: long free text is clipped and team is capped", () => {
    const { row } = buildStartRow(start({ notes: "x".repeat(2000), team: Array.from({ length: 30 }, (_, i) => `m${i}`) }), t0);
    assert.equal(row[20].length, 500);
    assert.equal(row[10].split("، ").length, 12);
});

test("parseKm accepts commas/decimals and rejects junk", () => {
    assert.equal(parseKm("152,340"), 152340);
    assert.equal(parseKm("12.34"), 12.3);
    assert.equal(parseKm("abc"), null);
    assert.equal(parseKm(""), null);
    assert.equal(parseKm(undefined), null);
});

test("dayName is timezone-independent", () => {
    assert.equal(dayName("2026-12-13"), "الأحد");
    assert.equal(dayName("2026-12-19"), "السبت");
});

test("findOpenForCar only matches an open trip of the same car and branch", () => {
    const open = buildStartRow(start(), t0).row;
    const otherBranch = buildStartRow(start({ branch: "البقاع الأوسط" }), t0).row;
    const closed = closeTripRow(buildStartRow(start({ carNumber: "5" }), t0).row, { endKm: 152400, endPhoto: PHOTO }, t0).row;
    const rows = [otherBranch, closed, open];
    assert.equal(findOpenForCar(rows, "بعلبك", "3"), open);
    assert.equal(findOpenForCar(rows, "بعلبك", "5"), null);
    assert.equal(findOpenForCar(rows, "بعلبك", "9"), null);
});

test("end: computes duration (server time) and distance, appends notes", () => {
    const row = buildStartRow(start({ notes: "نقل" }), t0).row;
    const t1 = new Date(t0.getTime() + 95 * 60000 + 20000); // 95m20s
    const { row: out, error } = closeTripRow(row, { endKm: "152387.5", endPhoto: PHOTO, notes: "تم" }, t1);
    assert.equal(error, undefined);
    const t = tripFromRow(out);
    assert.equal(t.status, TRIP_DONE);
    assert.equal(t.durationMin, 95);
    assert.equal(t.distanceKm, 47.5);
    assert.equal(t.endAt, t1.toISOString());
    assert.equal(t.notes, "نقل — تم");
    assert.equal(row[19], TRIP_OPEN, "input row is not mutated");
});

test("end: rejects lower odometer, absurd distance, missing photo, closed or missing trip", () => {
    const row = buildStartRow(start(), t0).row;
    assert.equal(closeTripRow(row, { endKm: 152300, endPhoto: PHOTO }).status, 400);
    assert.equal(closeTripRow(row, { endKm: 160000, endPhoto: PHOTO }).status, 400);
    assert.equal(closeTripRow(row, { endKm: 152400 }).error, "صورة عداد العودة مطلوبة");
    assert.equal(closeTripRow(row, { endKm: "x", endPhoto: PHOTO }).status, 400);
    assert.equal(closeTripRow(undefined, { endKm: 152400, endPhoto: PHOTO }).status, 404);
    const closed = closeTripRow(row, { endKm: 152400, endPhoto: PHOTO }).row;
    assert.equal(closeTripRow(closed, { endKm: 152500, endPhoto: PHOTO }).status, 409);
});

test("padTrip fills short sheet rows (trailing empty cells are dropped by Sheets)", () => {
    const short = ["T1", "بعلبك"];
    assert.equal(padTrip(short).length, TRIP_COLUMNS);
    assert.equal(tripFromRow(padTrip(short)).status, "");
});

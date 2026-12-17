// Vehicle missions (trip form) — pure logic, no I/O, so it can be unit-tested.
// Row layout in the "Trips" sheet (22 columns, A..V):
// [TripId, Branch, Date, Day, Shift, MissionType, CaseRef, CarNumber, CarName,
//  Driver, Team, StartAt, StartKm, StartPhoto, EndAt, EndKm, EndPhoto,
//  DurationMin, DistanceKm, Status, Notes, RecordedBy]
import crypto from "crypto";

export const TRIP_BRANCHES = ["البقاع الأوسط", "بعلبك"];
export const TRIP_OPEN = "جارية";
export const TRIP_DONE = "منتهية";
export const TRIP_COLUMNS = 22;
export const MAX_TRIP_KM = 2000; // sanity cap for one mission
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

const clip = (v, n = 200) => String(v ?? "").trim().slice(0, n);
export const isDriveLink = (v) => /^https:\/\/(drive|docs)\.google\.com\//.test(String(v || ""));
export function parseKm(v) {
    const n = Number(String(v ?? "").replace(/,/g, "").trim());
    if (String(v ?? "").trim() === "") return null;
    return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 10) / 10 : null;
}
export const padTrip = (row) => Array.from({ length: TRIP_COLUMNS }, (_, i) => row[i] ?? "");
export const dayName = (date) => DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

export const tripFromRow = (r) => ({
    id: r[0], branch: r[1], date: r[2], day: r[3], shift: r[4], missionType: r[5], caseRef: r[6],
    carNumber: r[7], carName: r[8], driver: r[9], team: r[10], startAt: r[11], startKm: r[12],
    startPhoto: r[13], endAt: r[14], endKm: r[15], endPhoto: r[16], durationMin: r[17],
    distanceKm: r[18], status: r[19], notes: r[20], recordedBy: r[21],
});

/** Validate a start request → { errors: string[] } or { row } (row has server time + id). */
export function buildStartRow(body, now = new Date()) {
    const b = body || {};
    const branch = clip(b.branch, 60);
    const date = clip(b.date, 10);
    const startKm = parseKm(b.startKm);
    const errors = [];
    if (!TRIP_BRANCHES.includes(branch)) errors.push("الفرع غير صحيح");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) errors.push("التاريخ غير صحيح");
    if (!clip(b.shift)) errors.push("الدوام مطلوب");
    if (!clip(b.carNumber, 40)) errors.push("السيارة مطلوبة");
    if (!clip(b.driver)) errors.push("اسم السائق مطلوب");
    if (!clip(b.missionType)) errors.push("نوع المهمة مطلوب");
    if (startKm === null) errors.push("قراءة العداد غير صحيحة");
    if (b.startPhoto && !isDriveLink(b.startPhoto)) errors.push("رابط الصورة غير صحيح");
    if (errors.length) return { errors };

    const team = (Array.isArray(b.team) ? b.team : []).map((t) => clip(t, 80)).filter(Boolean).slice(0, 12);
    return {
        errors: [],
        row: [
            `T${now.getTime()}${crypto.randomInt(100, 999)}`,
            branch, date, dayName(date), clip(b.shift), clip(b.missionType), clip(b.caseRef),
            clip(b.carNumber, 40), clip(b.carName), clip(b.driver), team.join("، "),
            now.toISOString(), startKm, b.startPhoto || "",
            "", "", "", "", "",
            TRIP_OPEN, clip(b.notes, 500), clip(b.recordedBy) || clip(b.driver),
        ],
    };
}

/** The open trip already using this vehicle in this branch, if any. */
export const findOpenForCar = (rows, branch, carNumber) =>
    rows.find((r) => r[1] === branch && r[7] === clip(carNumber, 40) && r[19] === TRIP_OPEN) || null;

/** Close an open row → { status, error } or { row } with duration + distance computed. */
export function closeTripRow(row, body, now = new Date()) {
    const b = body || {};
    const endKm = parseKm(b.endKm);
    if (endKm === null) return { status: 400, error: "قراءة العداد غير صحيحة" };
    if (!isDriveLink(b.endPhoto)) return { status: 400, error: "صورة عداد العودة مطلوبة" };
    if (!row) return { status: 404, error: "المهمة غير موجودة" };
    if (row[19] !== TRIP_OPEN) return { status: 409, error: "هذه المهمة أُغلقت مسبقاً" };

    const startKm = Number(row[12]) || 0;
    const distance = Math.round((endKm - startKm) * 10) / 10;
    if (distance < 0) return { status: 400, error: `قراءة العودة أقل من قراءة الانطلاق (${startKm} كم)` };
    if (distance > MAX_TRIP_KM) return { status: 400, error: `المسافة ${distance} كم غير منطقية — تحقق من القراءة` };

    const out = padTrip(row).slice();
    out[14] = now.toISOString();
    out[15] = endKm;
    out[16] = b.endPhoto;
    out[17] = Math.max(0, Math.round((now - new Date(row[11])) / 60000));
    out[18] = distance;
    out[19] = TRIP_DONE;
    const extra = clip(b.notes, 500);
    if (extra) out[20] = out[20] ? `${out[20]} — ${extra}` : extra;
    return { row: out };
}

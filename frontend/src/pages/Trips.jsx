import { useEffect, useMemo, useState } from "react";
import { Car, Route, Timer, Fuel, Activity, SlidersHorizontal, Trash2, ExternalLink, Image as ImageIcon } from "lucide-react";
import api from "../api";
import { PageHeader, StatCard, Card, EmptyState } from "../components/ui";
import FormLinks from "../components/FormLinks";
import { logAction } from "../utils/logger";
import { formatElapsed, formatMinutes } from "../utils/trips";

/**
 * Vehicle missions (from the public /trip-form): time per mission, km per vehicle,
 * and an estimated fuel cost = km × consumption (L/100 km) × price ($/L).
 * Consumption and price are estimates kept in localStorage until real fuel invoices are linked.
 */

const BRANCHES = ["البقاع الأوسط", "بعلبك"];
const FUEL_KEY = "shifaa_fuel_settings";
const DEFAULT_FUEL = { lPer100: 16, pricePerL: 0.85 };
const money = (n) => `$${(Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function Trips() {
    const user = JSON.parse(localStorage.getItem("user") || "{}");
    const isSuper = user.role === "super";

    const [trips, setTrips] = useState([]);
    const [loading, setLoading] = useState(true);
    const [branch, setBranch] = useState(isSuper ? "" : user.branch || "");
    const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
    const [car, setCar] = useState("");
    const [fuel, setFuel] = useState(() => {
        try { return { ...DEFAULT_FUEL, ...JSON.parse(localStorage.getItem(FUEL_KEY) || "{}") }; } catch { return DEFAULT_FUEL; }
    });
    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        api.get("/trips")
            .then((res) => setTrips(res.data.data || []))
            .catch(() => alert("تعذر تحميل المهمات"))
            .finally(() => setLoading(false));
        const t = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(t);
    }, []);
    useEffect(() => { localStorage.setItem(FUEL_KEY, JSON.stringify(fuel)); }, [fuel]);

    const scoped = useMemo(() => trips.filter((t) =>
        (!branch || t.branch === branch) && (!month || String(t.date).startsWith(month))
    ), [trips, branch, month]);
    const cars = [...new Set(scoped.map((t) => t.carNumber))].sort();
    const visible = scoped.filter((t) => !car || t.carNumber === car).sort((a, b) => String(b.startAt).localeCompare(String(a.startAt)));
    const finished = visible.filter((t) => t.status === "منتهية");
    const open = visible.filter((t) => t.status === "جارية");

    const totalKm = finished.reduce((s, t) => s + (Number(t.distanceKm) || 0), 0);
    const totalMin = finished.reduce((s, t) => s + (Number(t.durationMin) || 0), 0);
    const fuelCost = (km) => (km * (Number(fuel.lPer100) || 0) / 100) * (Number(fuel.pricePerL) || 0);

    const perCar = useMemo(() => {
        const m = {};
        for (const t of scoped.filter((x) => x.status === "منتهية")) {
            const k = `${t.branch}|${t.carNumber}`;
            m[k] ||= { branch: t.branch, carNumber: t.carNumber, carName: t.carName, trips: 0, km: 0, min: 0, lastKm: 0 };
            m[k].trips += 1;
            m[k].km += Number(t.distanceKm) || 0;
            m[k].min += Number(t.durationMin) || 0;
            m[k].lastKm = Math.max(m[k].lastKm, Number(t.endKm) || 0);
        }
        return Object.values(m).sort((a, b) => b.km - a.km);
    }, [scoped]);

    async function remove(t) {
        if (!window.confirm(`حذف مهمة السيارة ${t.carNumber} بتاريخ ${t.date}؟`)) return;
        try {
            await api.delete(`/trips/${encodeURIComponent(t.id)}`);
            setTrips((all) => all.filter((x) => x.id !== t.id));
            logAction("حذف مهمة سيارة", `${t.branch} • ${t.carNumber} • ${t.date} • ${t.missionType}`);
        } catch {
            alert("تعذر حذف المهمة");
        }
    }

    return (
        <div dir="rtl">
            <PageHeader
                icon={Car}
                title="المهمات والسيارات"
                description="كل خروج لسيارة إسعاف: مدة المهمة، الكيلومترات المقطوعة، وصورة العداد — لحساب كلفة البنزين بدقة."
            />

            <FormLinks
                path="/trip-form"
                title="رابط نموذج المهمات (QR)"
                hint="اطبع الرابط كرمز QR داخل كل سيارة أو في المركز. يضغط الفريق «ابدأ المهمة» عند الانطلاق، ثم «إنهاء» عند العودة مع صورة العداد."
            />

            <div className="toolbar" role="group" aria-label="تصفية المهمات">
                <span className="toolbar__label"><SlidersHorizontal size={15} aria-hidden="true" /> تصفية</span>
                <input type="month" className="input input--sm" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="الشهر" />
                {isSuper && (
                    <select className="select select--sm" value={branch} onChange={(e) => { setBranch(e.target.value); setCar(""); }} aria-label="الفرع">
                        <option value="">كل الفروع</option>
                        {BRANCHES.map((b) => <option key={b}>{b}</option>)}
                    </select>
                )}
                <select className="select select--sm" value={car} onChange={(e) => setCar(e.target.value)} aria-label="السيارة">
                    <option value="">كل السيارات</option>
                    {cars.map((c) => <option key={c} value={c}>سيارة {c}</option>)}
                </select>
                <span className="toolbar__spacer" />
                <span className="toolbar__label"><Fuel size={15} aria-hidden="true" /> تقدير البنزين</span>
                <label className="toolbar__label" style={{ margin: 0 }}>
                    لتر/100كم
                    <input type="number" min="0" step="0.5" className="input input--sm" style={{ width: 72 }} value={fuel.lPer100} onChange={(e) => setFuel({ ...fuel, lPer100: e.target.value })} />
                </label>
                <label className="toolbar__label" style={{ margin: 0 }}>
                    $/لتر
                    <input type="number" min="0" step="0.01" className="input input--sm" style={{ width: 72 }} value={fuel.pricePerL} onChange={(e) => setFuel({ ...fuel, pricePerL: e.target.value })} />
                </label>
            </div>

            <div className="stat-grid">
                <StatCard icon={Activity} label="مهمات منتهية" value={finished.length} hint={open.length ? `${open.length} جارية الآن` : "لا مهمات جارية"} tone="brand" />
                <StatCard icon={Route} label="الكيلومترات" value={`${Math.round(totalKm).toLocaleString("en-US")} كم`} hint={finished.length ? `متوسط ${Math.round(totalKm / finished.length)} كم للمهمة` : ""} tone="info" />
                <StatCard icon={Timer} label="وقت المهمات" value={formatMinutes(totalMin)} hint={finished.length ? `متوسط ${formatMinutes(Math.round(totalMin / finished.length))}` : ""} tone="success" />
                <StatCard icon={Fuel} label="كلفة البنزين التقديرية" value={money(fuelCost(totalKm))} hint={`${Math.round(totalKm * (Number(fuel.lPer100) || 0) / 100)} لتر تقريباً`} tone="warning" />
            </div>

            {open.length > 0 && (
                <Card title={`مهمات جارية (${open.length})`} subtitle="لم يُسجَّل إنهاؤها بعد" style={{ marginBottom: 16 }}>
                    <div className="table-scroll">
                        <table>
                            <thead><tr><th>الفرع</th><th>السيارة</th><th>المهمة</th><th>السائق</th><th>الانطلاق</th><th>المدة حتى الآن</th><th></th></tr></thead>
                            <tbody>
                                {open.map((t) => (
                                    <tr key={t.id}>
                                        <td>{t.branch}</td>
                                        <td><strong>{t.carNumber}</strong></td>
                                        <td>{t.missionType}</td>
                                        <td>{t.driver}</td>
                                        <td dir="ltr">{fmtDateTime(t.startAt)}</td>
                                        <td dir="ltr"><span className="badge badge--warning">{formatElapsed(now - new Date(t.startAt).getTime()).slice(0, 5)}</span></td>
                                        <td><button className="btn btn-ghost btn-sm" onClick={() => remove(t)} aria-label="حذف"><Trash2 size={15} /></button></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            <Card title="حسب السيارة" subtitle="مجموع الشهر المحدد — أساس احتساب البنزين" style={{ marginBottom: 16 }}>
                {perCar.length ? (
                    <div className="table-scroll">
                        <table>
                            <thead><tr><th>الفرع</th><th>السيارة</th><th>عدد المهمات</th><th>الكيلومترات</th><th>الوقت</th><th>آخر عداد</th><th>بنزين تقديري</th></tr></thead>
                            <tbody>
                                {perCar.map((c) => (
                                    <tr key={`${c.branch}|${c.carNumber}`}>
                                        <td>{c.branch}</td>
                                        <td><strong>{c.carNumber}</strong>{c.carName ? <span className="muted"> — {c.carName}</span> : ""}</td>
                                        <td>{c.trips}</td>
                                        <td>{Math.round(c.km).toLocaleString("en-US")} كم</td>
                                        <td>{formatMinutes(c.min)}</td>
                                        <td dir="ltr">{c.lastKm.toLocaleString("en-US")}</td>
                                        <td><strong>{money(fuelCost(c.km))}</strong></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <EmptyState icon={Car}>{loading ? "جاري التحميل…" : "لا توجد مهمات منتهية في هذه الفترة"}</EmptyState>}
            </Card>

            <Card title={`سجل المهمات (${finished.length})`}>
                {finished.length ? (
                    <div className="table-scroll">
                        <table>
                            <thead>
                                <tr><th>التاريخ</th><th>الدوام</th><th>الفرع</th><th>السيارة</th><th>المهمة</th><th>السائق والفريق</th><th>الانطلاق ← العودة</th><th>المدة</th><th>العداد</th><th>المسافة</th><th>الصور</th><th></th></tr>
                            </thead>
                            <tbody>
                                {finished.map((t) => (
                                    <tr key={t.id}>
                                        <td>{t.date}<div className="muted" style={{ fontSize: 12 }}>{t.day}</div></td>
                                        <td>{t.shift}</td>
                                        <td>{t.branch}</td>
                                        <td><strong>{t.carNumber}</strong></td>
                                        <td>{t.missionType}{t.caseRef ? <div className="muted" style={{ fontSize: 12 }}>{t.caseRef}</div> : null}</td>
                                        <td>{t.driver}{t.team ? <div className="muted" style={{ fontSize: 12 }}>{t.team}</div> : null}</td>
                                        <td dir="ltr" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(t.startAt)} → {fmtDateTime(t.endAt).slice(-5)}</td>
                                        <td><span className="badge badge--info">{formatMinutes(t.durationMin)}</span></td>
                                        <td dir="ltr" style={{ whiteSpace: "nowrap" }}>{t.startKm} → {t.endKm}</td>
                                        <td><strong>{t.distanceKm} كم</strong></td>
                                        <td style={{ whiteSpace: "nowrap" }}>
                                            {t.startPhoto && <a className="btn btn-ghost btn-sm" href={t.startPhoto} target="_blank" rel="noreferrer" title="عداد الانطلاق"><ImageIcon size={14} /> 1</a>}
                                            {t.endPhoto && <a className="btn btn-ghost btn-sm" href={t.endPhoto} target="_blank" rel="noreferrer" title="عداد العودة"><ExternalLink size={14} /> عداد</a>}
                                        </td>
                                        <td><button className="btn btn-ghost btn-sm" onClick={() => remove(t)} aria-label="حذف"><Trash2 size={15} /></button></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <EmptyState icon={Route}>{loading ? "جاري التحميل…" : "لا توجد مهمات في هذه الفترة"}</EmptyState>}
            </Card>
        </div>
    );
}

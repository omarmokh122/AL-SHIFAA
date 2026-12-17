import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Ambulance, Play, Square, Camera, CircleCheck, Plus, LoaderCircle, TriangleAlert, Timer, Gauge, ImageUp } from "lucide-react";
import api from "../api";
import PublicFormShell from "../components/PublicFormShell";
import { compressAndResizeImage } from "../utils/image";
import { formatElapsed, formatMinutes } from "../utils/trips";

/**
 * Public form (QR / shared link) — vehicle mission log.
 * URL: /trip-form?branch=بعلبك
 * Start: shift, vehicle (branch ambulances from Assets), driver + team, mission type, odometer.
 * End:   the same form lists open missions; enter the return odometer + photo.
 * The server stamps start/end times and computes duration + distance (POST /trips/start, /trips/:id/end).
 */

const BRANCHES = ["البقاع الأوسط", "بعلبك"];
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MISSION_TYPES = ["حالة إسعافية", "نقل مريض", "تغطية نشاط / حدث", "تزويد وقود / صيانة", "أخرى"];
const DEFAULT_SHIFTS = [
    { id: 1, label: "الفترة الأولى", start: "10:00", end: "12:30" },
    { id: 2, label: "الفترة الثانية", start: "12:30", end: "15:00" },
    { id: 3, label: "الفترة الثالثة", start: "15:00", end: "18:00" },
    { id: 4, label: "الفترة الرابعة", start: "18:00", end: "06:00" },
];
const MY_TRIPS_KEY = "shifaa_my_trips"; // trips started from this phone

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const toMin = (hhmm) => { const [h, m] = String(hhmm || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
function currentShift(shifts, now = new Date()) {
    const t = now.getHours() * 60 + now.getMinutes();
    return shifts.find((s) => {
        const a = toMin(s.start), b = toMin(s.end);
        return a <= b ? t >= a && t < b : t >= a || t < b; // overnight shift
    })?.label || "";
}
const myTrips = () => { try { return JSON.parse(localStorage.getItem(MY_TRIPS_KEY) || "[]"); } catch { return []; } };
const rememberTrip = (id) => localStorage.setItem(MY_TRIPS_KEY, JSON.stringify([...new Set([id, ...myTrips()])].slice(0, 20)));

/** Compress a camera photo and upload it to Drive through POST /upload → share link */
async function uploadPhoto(file) {
    const dataUrl = await compressAndResizeImage(file, 1280, 1280);
    const blob = await (await fetch(dataUrl)).blob();
    const fd = new FormData();
    fd.append("file", blob, `odometer-${Date.now()}.jpg`);
    const res = await api.post("/upload", fd);
    if (!res.data?.link) throw new Error("upload failed");
    return res.data.link;
}

const emptyStart = () => ({ date: localDate(), shift: "", carNumber: "", missionType: MISSION_TYPES[0], caseRef: "", driver: "", team: [], startKm: "", notes: "" });

export default function TripForm() {
    const [params] = useSearchParams();
    const branchParam = BRANCHES.includes(params.get("branch")) ? params.get("branch") : "";
    const [branch, setBranch] = useState(branchParam);

    const [trips, setTrips] = useState([]); // all trips of the branch
    const [cars, setCars] = useState([]); // [{ number, name }]
    const [medics, setMedics] = useState([]); // names in this branch
    const [shifts, setShifts] = useState(DEFAULT_SHIFTS);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [now, setNow] = useState(Date.now());

    const [form, setForm] = useState(emptyStart);
    const [recordedBy, setRecordedBy] = useState("");
    const [startPhoto, setStartPhoto] = useState(null);
    const [website, setWebsite] = useState(""); // honeypot
    const [attempted, setAttempted] = useState(false);
    const [busy, setBusy] = useState(false);
    const [serverError, setServerError] = useState("");

    const [ending, setEnding] = useState(null); // trip being closed
    const [endKm, setEndKm] = useState("");
    const [endPhoto, setEndPhoto] = useState(null);
    const [endNotes, setEndNotes] = useState("");
    const [endAttempted, setEndAttempted] = useState(false);
    const [done, setDone] = useState(null); // closed trip summary

    // Live timer for open missions
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);

    async function load(b = branch) {
        if (!b) return;
        setLoading(true);
        try {
            const [tr, assets, team, sched] = await Promise.all([
                api.get(`/trips?branch=${encodeURIComponent(b)}`),
                api.get("/assets"),
                api.get("/medical-team"),
                api.get(`/schedules?branch=${encodeURIComponent(b)}`).catch(() => null),
            ]);
            setTrips(tr.data.data || []);
            const seen = new Set();
            setCars((assets.data.data || [])
                .filter((a) => a[1] === b && a[2] === "سيارة إسعاف" && String(a[8] || "").trim())
                .map((a) => ({ number: String(a[8]).trim(), name: [a[4], a[9]].filter(Boolean).join(" ") }))
                .filter((c) => (seen.has(c.number) ? false : seen.add(c.number))));
            setMedics((team.data.data || []).filter((m) => m[1] && String(m[2] || "").trim() === b).map((m) => m[1]));
            const sh = sched?.data?.shifts?.length ? sched.data.shifts : DEFAULT_SHIFTS;
            setShifts(sh);
            setForm((f) => ({ ...f, shift: f.shift || currentShift(sh) }));
            setLoadError(false);
        } catch {
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the branch changes
    useEffect(() => { load(branch); }, [branch]);

    const openTrips = useMemo(() => {
        const mine = myTrips();
        return trips.filter((t) => t.status === "جارية").sort((a, b) => (mine.includes(b.id) - mine.includes(a.id)) || String(b.startAt).localeCompare(String(a.startAt)));
    }, [trips]);
    const busyCars = new Set(openTrips.map((t) => t.carNumber));
    const lastKm = (car) => {
        const done = trips.filter((t) => t.carNumber === car && t.status === "منتهية" && t.endKm !== "").map((t) => Number(t.endKm));
        return done.length ? Math.max(...done) : null;
    };

    const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
    const toggleTeam = (name) => setForm({ ...form, team: form.team.includes(name) ? form.team.filter((n) => n !== name) : [...form.team, name] });

    function startErrors() {
        const e = {};
        if (!branch) e.branch = "اختر الفرع";
        if (!form.date) e.date = "اختر التاريخ";
        if (!form.shift) e.shift = "اختر الدوام";
        if (!form.carNumber.trim()) e.car = "اختر السيارة";
        else if (busyCars.has(form.carNumber.trim())) e.car = "هذه السيارة في مهمة جارية — أنهِها أولاً";
        if (!form.driver.trim()) e.driver = "اختر السائق";
        const km = Number(form.startKm);
        if (form.startKm === "" || !Number.isFinite(km) || km < 0) e.km = "اكتب قراءة العداد";
        return e;
    }
    const errors = attempted ? startErrors() : {};
    const kmHint = form.carNumber ? lastKm(form.carNumber.trim()) : null;
    const kmWarn = kmHint !== null && form.startKm !== "" && Number(form.startKm) < kmHint;

    async function start(ev) {
        ev.preventDefault();
        if (website) return;
        setAttempted(true);
        setServerError("");
        if (Object.keys(startErrors()).length) return;
        setBusy(true);
        try {
            const photo = startPhoto ? await uploadPhoto(startPhoto) : "";
            const car = cars.find((c) => c.number === form.carNumber.trim());
            const res = await api.post("/trips/start", {
                branch,
                ...form,
                carNumber: form.carNumber.trim(),
                carName: car?.name || "",
                team: form.team,
                startPhoto: photo,
                recordedBy: recordedBy.trim() || form.driver,
            });
            rememberTrip(res.data.trip.id);
            setTrips((t) => [res.data.trip, ...t]);
            setForm({ ...emptyStart(), shift: form.shift });
            setStartPhoto(null);
            setAttempted(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err) {
            setServerError(err.response?.data?.error || "تعذر بدء المهمة. تحقق من الإنترنت وحاول مرة أخرى.");
            if (err.response?.status === 409) load();
        } finally {
            setBusy(false);
        }
    }

    const endKmNum = Number(endKm);
    const endErrors = (() => {
        if (!endAttempted || !ending) return {};
        const e = {};
        if (endKm === "" || !Number.isFinite(endKmNum)) e.km = "اكتب قراءة العداد عند العودة";
        else if (endKmNum < Number(ending.startKm)) e.km = `يجب أن تكون ${ending.startKm} كم أو أكثر`;
        if (!endPhoto) e.photo = "صوّر عداد السيارة";
        return e;
    })();

    async function finish(ev) {
        ev.preventDefault();
        setEndAttempted(true);
        setServerError("");
        if (endKm === "" || !Number.isFinite(endKmNum) || endKmNum < Number(ending.startKm) || !endPhoto) return;
        setBusy(true);
        try {
            const link = await uploadPhoto(endPhoto);
            const res = await api.post(`/trips/${encodeURIComponent(ending.id)}/end`, { endKm, endPhoto: link, notes: endNotes });
            setDone(res.data.trip);
            setTrips((t) => t.map((x) => (x.id === res.data.trip.id ? res.data.trip : x)));
            setEnding(null);
        } catch (err) {
            setServerError(err.response?.data?.error || "تعذر إنهاء المهمة. تحقق من الإنترنت وحاول مرة أخرى.");
            if (err.response?.status === 409) { setEnding(null); load(); }
        } finally {
            setBusy(false);
        }
    }

    function openEnd(trip) {
        setEnding(trip);
        setEndKm("");
        setEndPhoto(null);
        setEndNotes("");
        setEndAttempted(false);
        setServerError("");
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    /* ===== Closed: summary ===== */
    if (done) {
        return (
            <PublicFormShell icon={Ambulance} title="سجل المهمات" branch={branch}>
                <div className="card success-panel">
                    <span className="success-panel__icon"><CircleCheck size={30} /></span>
                    <h3 style={{ margin: "0 0 4px" }}>تم إنهاء المهمة وحفظها</h3>
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>شكراً لكم، سلامتكم أولاً.</p>
                    <div className="summary-list">
                        <div><span>السيارة</span><strong>{done.carNumber}{done.carName ? ` — ${done.carName}` : ""}</strong></div>
                        <div><span>نوع المهمة</span><strong>{done.missionType}</strong></div>
                        <div><span>مدة المهمة</span><strong>{formatMinutes(done.durationMin)}</strong></div>
                        <div><span>المسافة المقطوعة</span><strong>{done.distanceKm} كم</strong></div>
                        <div><span>العداد</span><strong dir="ltr">{done.startKm} → {done.endKm}</strong></div>
                    </div>
                    <button className="btn btn-primary" style={{ width: "100%" }} onClick={() => setDone(null)}>
                        <Plus size={18} /> العودة إلى المهمات
                    </button>
                </div>
            </PublicFormShell>
        );
    }

    /* ===== Closing a mission ===== */
    if (ending) {
        const elapsed = now - new Date(ending.startAt).getTime();
        return (
            <PublicFormShell icon={Ambulance} title="إنهاء المهمة" subtitle="أدخل قراءة العداد وصوّره عند العودة إلى المركز." branch={branch}>
                <div className="card trip-live">
                    <div className="trip-live__label"><Timer size={16} /> مدة المهمة حتى الآن</div>
                    <div className="trip-live__clock" dir="ltr">{formatElapsed(elapsed)}</div>
                    <div className="trip-live__meta">
                        {ending.carNumber}{ending.carName ? ` — ${ending.carName}` : ""} • {ending.missionType} • السائق: {ending.driver}
                    </div>
                </div>
                <form className="card form-stack" onSubmit={finish} noValidate>
                    <div className="field">
                        <label className="field__label" htmlFor="endKm">قراءة العداد عند العودة (كم)<span className="req">*</span></label>
                        <input id="endKm" className="input" type="number" inputMode="decimal" min={ending.startKm} dir="ltr" style={{ textAlign: "right" }} value={endKm} onChange={(e) => setEndKm(e.target.value)} placeholder={`أكثر من ${ending.startKm}`} />
                        <span className="field__hint">قراءة الانطلاق: {ending.startKm} كم{endKm !== "" && endKmNum >= Number(ending.startKm) ? ` — المسافة: ${Math.round((endKmNum - Number(ending.startKm)) * 10) / 10} كم` : ""}</span>
                        {endErrors.km && <span className="field__error">{endErrors.km}</span>}
                    </div>
                    <PhotoField id="endPhoto" label="صورة عداد السيارة" required file={endPhoto} onChange={setEndPhoto} error={endErrors.photo} />
                    <div className="field">
                        <label className="field__label" htmlFor="endNotes">ملاحظات</label>
                        <textarea id="endNotes" className="textarea" rows={2} value={endNotes} onChange={(e) => setEndNotes(e.target.value)} placeholder="اختياري: أي ملاحظة عن المهمة أو السيارة" />
                    </div>
                    {serverError && <div className="field__error"><TriangleAlert size={14} /> {serverError}</div>}
                    <button type="submit" className="btn btn-danger" style={{ height: 48 }} disabled={busy}>
                        {busy ? <><LoaderCircle size={18} className="spin" /> جاري الحفظ…</> : <><Square size={18} /> إنهاء المهمة</>}
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => setEnding(null)} disabled={busy}>رجوع</button>
                </form>
            </PublicFormShell>
        );
    }

    /* ===== Main: open missions + start a new one ===== */
    const mine = myTrips();
    return (
        <PublicFormShell
            icon={Ambulance}
            title="سجل المهمات"
            subtitle="اضغط «ابدأ المهمة» عند الانطلاق، وعد إلى الرابط نفسه عند الرجوع لإنهائها مع صورة العداد."
            branch={branchParam}
        >
            {!branchParam && (
                <div className="card field" style={{ marginBottom: 12 }}>
                    <label className="field__label" htmlFor="branch">الفرع<span className="req">*</span></label>
                    <select id="branch" className="select" value={branch} onChange={(e) => setBranch(e.target.value)}>
                        <option value="">اختر الفرع</option>
                        {BRANCHES.map((b) => <option key={b}>{b}</option>)}
                    </select>
                </div>
            )}

            {loadError && (
                <div className="card field__error" style={{ marginBottom: 12 }}>
                    <TriangleAlert size={14} /> تعذر تحميل البيانات. <button className="btn btn-ghost btn-sm" onClick={() => load()}>إعادة المحاولة</button>
                </div>
            )}

            {openTrips.length > 0 && (
                <section className="card" style={{ marginBottom: 12 }}>
                    <h3 className="card__title" style={{ marginBottom: 10 }}>مهمات جارية ({openTrips.length})</h3>
                    <div className="trip-open-list">
                        {openTrips.map((t) => (
                            <div key={t.id} className={`trip-open${mine.includes(t.id) ? " is-mine" : ""}`}>
                                <div style={{ minWidth: 0 }}>
                                    <div className="trip-open__car"><Ambulance size={16} /> {t.carNumber}{t.carName ? ` — ${t.carName}` : ""}</div>
                                    <div className="trip-open__meta">{t.missionType} • {t.driver} • {t.shift}</div>
                                </div>
                                <div className="trip-open__clock" dir="ltr">{formatElapsed(now - new Date(t.startAt).getTime())}</div>
                                <button type="button" className="btn btn-danger btn-sm" onClick={() => openEnd(t)}>
                                    <Square size={14} /> إنهاء
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <form className="card form-stack" onSubmit={start} noValidate>
                <h3 className="card__title" style={{ margin: 0 }}>بدء مهمة جديدة</h3>
                <div className="hp-field" aria-hidden="true">
                    <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
                </div>

                <div className="form-row-2">
                    <div className="field">
                        <label className="field__label" htmlFor="date">التاريخ<span className="req">*</span></label>
                        <input id="date" className="input" type="date" value={form.date} onChange={set("date")} />
                        <span className="field__hint">اليوم: {form.date ? DAYS[new Date(`${form.date}T12:00:00`).getDay()] : "—"}</span>
                        {errors.date && <span className="field__error">{errors.date}</span>}
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor="shift">الدوام<span className="req">*</span></label>
                        <select id="shift" className="select" value={form.shift} onChange={set("shift")}>
                            <option value="">اختر الدوام</option>
                            {shifts.map((s) => <option key={s.id} value={s.label}>{s.label} ({s.start}–{s.end})</option>)}
                        </select>
                        {errors.shift && <span className="field__error">{errors.shift}</span>}
                    </div>
                </div>

                <div className="field">
                    <span className="field__label">السيارة<span className="req">*</span></span>
                    {cars.length > 0 ? (
                        <div className="choice-grid" role="radiogroup" aria-label="السيارة">
                            {cars.map((c) => {
                                const out = busyCars.has(c.number);
                                return (
                                    <button type="button" key={c.number} role="radio" aria-checked={form.carNumber === c.number} disabled={out}
                                        className={`choice${form.carNumber === c.number ? " is-on" : ""}`}
                                        onClick={() => setForm({ ...form, carNumber: c.number })}>
                                        <Ambulance size={20} aria-hidden="true" />
                                        رقم {c.number}
                                        <span className="choice__meta">{out ? "في مهمة الآن" : c.name || "سيارة إسعاف"}</span>
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <>
                            <input className="input" value={form.carNumber} onChange={set("carNumber")} placeholder="رقم السيارة" />
                            <span className="field__hint">{loading ? "جاري تحميل السيارات…" : "لا توجد سيارات مسجّلة في أصول هذا الفرع — اكتب رقم السيارة."}</span>
                        </>
                    )}
                    {errors.car && <span className="field__error">{errors.car}</span>}
                </div>

                <div className="form-row-2">
                    <div className="field">
                        <label className="field__label" htmlFor="mission">نوع المهمة<span className="req">*</span></label>
                        <select id="mission" className="select" value={form.missionType} onChange={set("missionType")}>
                            {MISSION_TYPES.map((m) => <option key={m}>{m}</option>)}
                        </select>
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor="caseRef">الحالة / الوجهة</label>
                        <input id="caseRef" className="input" value={form.caseRef} onChange={set("caseRef")} placeholder="مثال: نقل إلى مستشفى زحلة" />
                    </div>
                </div>

                <div className="field">
                    <label className="field__label" htmlFor="driver">السائق<span className="req">*</span></label>
                    {medics.length > 0 ? (
                        <select id="driver" className="select" value={form.driver} onChange={set("driver")}>
                            <option value="">اختر السائق</option>
                            {medics.map((m) => <option key={m}>{m}</option>)}
                        </select>
                    ) : (
                        <input id="driver" className="input" value={form.driver} onChange={set("driver")} placeholder="الاسم" />
                    )}
                    {errors.driver && <span className="field__error">{errors.driver}</span>}
                </div>

                {medics.length > 0 && (
                    <div className="field">
                        <span className="field__label">الفريق المرافق</span>
                        <div className="chip-picker">
                            {medics.filter((m) => m !== form.driver).map((m) => (
                                <button type="button" key={m} className={`chip-pick${form.team.includes(m) ? " is-on" : ""}`} aria-pressed={form.team.includes(m)} onClick={() => toggleTeam(m)}>{m}</button>
                            ))}
                        </div>
                    </div>
                )}

                <div className="field">
                    <label className="field__label" htmlFor="startKm"><Gauge size={14} /> قراءة العداد عند الانطلاق (كم)<span className="req">*</span></label>
                    <input id="startKm" className="input" type="number" inputMode="decimal" min="0" dir="ltr" style={{ textAlign: "right" }} value={form.startKm} onChange={set("startKm")} placeholder={kmHint !== null ? String(kmHint) : "مثال: 152340"} />
                    {kmHint !== null && <span className="field__hint">آخر قراءة مسجّلة لهذه السيارة: {kmHint} كم</span>}
                    {kmWarn && <span className="field__error"><TriangleAlert size={14} /> القراءة أقل من آخر قراءة مسجّلة — تأكد منها.</span>}
                    {errors.km && <span className="field__error">{errors.km}</span>}
                </div>
                <PhotoField id="startPhoto" label="صورة العداد عند الانطلاق (اختياري)" file={startPhoto} onChange={setStartPhoto} />

                <div className="form-row-2">
                    <div className="field">
                        <label className="field__label" htmlFor="by">اسم من يسجّل</label>
                        <input id="by" className="input" value={recordedBy} onChange={(e) => setRecordedBy(e.target.value)} placeholder="اختياري — السائق افتراضياً" />
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor="notes">ملاحظات</label>
                        <input id="notes" className="input" value={form.notes} onChange={set("notes")} placeholder="اختياري" />
                    </div>
                </div>

                {serverError && <div className="field__error"><TriangleAlert size={14} /> {serverError}</div>}
                <button type="submit" className="btn btn-primary" style={{ height: 48 }} disabled={busy || !branch}>
                    {busy ? <><LoaderCircle size={18} className="spin" /> جاري البدء…</> : <><Play size={18} /> ابدأ المهمة</>}
                </button>
            </form>
        </PublicFormShell>
    );
}

/** Camera / gallery picker with a small preview */
function PhotoField({ id, label, required, file, onChange, error }) {
    const preview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
    return (
        <div className="field">
            <span className="field__label">{label}{required && <span className="req">*</span>}</span>
            <label htmlFor={id} className="photo-drop">
                {preview ? <img src={preview} alt="" /> : <Camera size={26} aria-hidden="true" />}
                <span>{file ? <><ImageUp size={14} /> تغيير الصورة</> : "اضغط لتصوير العداد"}</span>
            </label>
            <input id={id} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => onChange(e.target.files?.[0] || null)} />
            {error && <span className="field__error">{error}</span>}
        </div>
    );
}

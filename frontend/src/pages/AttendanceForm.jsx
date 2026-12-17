import { useEffect, useState } from "react";
import api from "../api";
import { useSearchParams } from "react-router-dom";
import { UserCheck, CircleCheck, CircleX, Repeat, Plus, X, LoaderCircle, Send, TriangleAlert } from "lucide-react";
import PublicFormShell from "../components/PublicFormShell";

/**
 * PUBLIC attendance form — accessed via direct link.
 * URL params: ?branch=البقاع الأوسط
 * No login required.
 */

const DAYS_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"];

function formatTime(t) {
    if (!t) return "";
    const [h, m] = t.split(":");
    const hour = parseInt(h);
    const ampm = hour >= 12 ? "PM" : "AM";
    const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return `${h12}:${m} ${ampm}`;
}

function getWeekKey(dateStr) {
    const d = new Date(dateStr);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.setDate(diff));
    return monday.toISOString().split("T")[0];
}

function getDayIndex(dateStr) {
    const d = new Date(dateStr);
    const day = d.getDay();
    // Monday=0 ... Sunday=6
    return day === 0 ? 6 : day - 1;
}

export default function AttendanceForm() {
    const [searchParams] = useSearchParams();
    const branchParam = searchParams.get("branch") || "";

    const [team, setTeam] = useState([]);
    const [date, setDate] = useState(() => {
        const d = new Date(); // local date — toISOString() is UTC and shows yesterday after midnight in Lebanon
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    const [shift, setShift] = useState("");
    const [recordedBy, setRecordedBy] = useState("");
    const [attendance, setAttendance] = useState({});
    const [submitted, setSubmitted] = useState(false);
    const [loading, setLoading] = useState(false);

    // Schedule & supervisor data from backend
    const [fullSchedule, setFullSchedule] = useState({});
    const [fullSupervisors, setFullSupervisors] = useState({});
    const [scheduledMedics, setScheduledMedics] = useState([]);
    // Medics who covered this shift without being scheduled for it ("آخر")
    const [extras, setExtras] = useState([]);
    const [showOther, setShowOther] = useState(false);
    const [otherName, setOtherName] = useState("");
    const [otherPick, setOtherPick] = useState(""); // medic id from the list, or "__new__" to type a name
    const [supervisorsList, setSupervisorsList] = useState([]);

    const [shifts, setShifts] = useState(() => {
        return JSON.parse(localStorage.getItem("shifaa_shifts_config") || "null") || [
            { id: 1, label: "الفترة الأولى", start: "10:00", end: "12:30" },
            { id: 2, label: "الفترة الثانية", start: "12:30", end: "15:00" },
            { id: 3, label: "الفترة الثالثة", start: "15:00", end: "18:00" },
            { id: 4, label: "الفترة الرابعة", start: "18:00", end: "06:00" },
        ];
    });

    // Load team
    useEffect(() => {
        api.get("/medical-team")
            .then((res) => setTeam(res.data.data || []))
            .catch(() => {});
    }, []);

    // Load base schedule ONCE when component mounts or branch changes
    useEffect(() => {
        if (!branchParam) return;
        api.get(`/schedules?branch=${encodeURIComponent(branchParam)}`)
            .then(res => {
                if (res.data.success) {
                    setFullSchedule(res.data.schedule || {});
                    setFullSupervisors(res.data.supervisors || {});
                    if (res.data.shifts && res.data.shifts.length > 0) {
                        setShifts(res.data.shifts);
                    }
                }
            })
            .catch(err => {
                console.error("Error loading schedule:", err);
            });
    }, [branchParam]);

    const weekKey = getWeekKey(date);
    const dayIdx = getDayIndex(date);

    // Filter available shifts dynamically based on the schedule for the selected date
    const availableShifts = shifts.filter(s => {
        const key = `${dayIdx}-${s.id}`;
        const hasMedics = fullSchedule[key] && fullSchedule[key].length > 0;
        const hasSupervisor = !!fullSupervisors[key];
        return hasMedics || hasSupervisor;
    });

    // When date or shift changes, populate the medics list from the locally cached full schedule
    useEffect(() => {
        if (!date || !shift) {
            setScheduledMedics([]);
            setSupervisorsList([]);
            return;
        }

        const selectedShift = shifts.find((s) => s.label === shift);
        if (!selectedShift) {
            setScheduledMedics([]);
            setSupervisorsList([]);
            return;
        }

        const key = `${dayIdx}-${selectedShift.id}`;
        const medicsInSlot = fullSchedule[key] || [];
        setScheduledMedics(medicsInSlot);

        // Build list of supervisors for this day across all shifts
        const supers = [];
        shifts.forEach((s) => {
            const supKey = `${dayIdx}-${s.id}`;
            if (fullSupervisors[supKey]) {
                supers.push(fullSupervisors[supKey]);
            }
        });
        setSupervisorsList([...new Set(supers)]);

        // Default all scheduled medics to "حاضر"
        const defaultAtt = {};
        medicsInSlot.forEach((name) => { defaultAtt[name] = "حاضر"; });
        setAttendance(defaultAtt);
        setExtras([]);
        setShowOther(false);
        setOtherName("");
        setOtherPick("");

    }, [date, shift, fullSchedule, fullSupervisors, dayIdx, weekKey, shifts]);

    function toggleAttendance(name) {
        setAttendance({
            ...attendance,
            [name]: attendance[name] === "حاضر" ? "غائب" : "حاضر",
        });
    }

    // Other medics to choose from: same branch as this attendance link only
    // (Central Bekaa link → Central Bekaa medics, Baalbek link → Baalbek medics),
    // excluding anyone already on this shift
    const sameBranch = (m) => !branchParam || String(m[2] || "").trim() === branchParam.trim();
    const otherMedics = team
        .filter((m) => m[1] && sameBranch(m) && !scheduledMedics.includes(m[1]) && !extras.includes(m[1]))
        .sort((a, b) => String(a[1]).localeCompare(String(b[1]), "ar"));
    const otherBranches = [...new Set(otherMedics.map((m) => m[2] || "بدون فرع"))];

    function addOther() {
        const picked = otherPick && otherPick !== "__new__" ? team.find((m) => String(m[0]) === otherPick)?.[1] : otherName;
        const name = String(picked || "").trim().replace(/\s+/g, " ");
        if (!name) return;
        if (scheduledMedics.includes(name) || extras.includes(name)) {
            alert("هذا المسعف موجود في القائمة");
            return;
        }
        setExtras([...extras, name]);
        setOtherName("");
        setOtherPick("");
        setShowOther(false);
    }

    async function handleSubmit() {
        if (!shift) { alert("يرجى اختيار الفترة"); return; }
        if (!recordedBy.trim()) { alert("يرجى اختيار مسؤول الدوام"); return; }
        if (scheduledMedics.length === 0 && extras.length === 0) { alert("لا يوجد مسعفين مجدولين لهذه الفترة"); return; }

        setLoading(true);
        try {
            const base = { date, branch: branchParam || "", shift, recordedBy: recordedBy.trim() };
            const records = [
                ...scheduledMedics.map((name) => ({ ...base, medicName: name, status: attendance[name] || "غائب" })),
                // Covered someone else's shift → counted as present under their own name
                ...extras.map((name) => ({ ...base, medicName: name, status: "حاضر" })),
            ];

            await api.post("/attendance", { records });
            setSubmitted(true);
        } catch (err) {
            alert("خطأ أثناء تسجيل الحضور: " + (err.response?.data?.error || err.message));
        } finally {
            setLoading(false);
        }
    }

    if (submitted) {
        return (
            <PublicFormShell icon={UserCheck} title="تسجيل حضور المسعفين" branch={branchParam}>
                <div className="card success-panel">
                    <span className="success-panel__icon"><CircleCheck size={30} /></span>
                    <h3 style={{ margin: "0 0 4px" }}>تم تسجيل الحضور بنجاح</h3>
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>شكراً لك، {recordedBy}.</p>
                    <div className="summary-list">
                        <div><span>الفرع</span><strong>{branchParam}</strong></div>
                        <div><span>الفترة</span><strong>{shift}</strong></div>
                        <div><span>التاريخ</span><strong dir="ltr">{date}</strong></div>
                    </div>
                    <button className="btn btn-primary" style={{ width: "100%" }} onClick={() => { setSubmitted(false); }}>
                        <Plus size={18} /> تسجيل حضور جديد
                    </button>
                </div>
            </PublicFormShell>
        );
    }

    const nothingToSave = scheduledMedics.length === 0 && extras.length === 0;
    const presentCount = scheduledMedics.filter((n) => attendance[n] === "حاضر").length + extras.length;

    return (
        <PublicFormShell
            icon={UserCheck}
            title="تسجيل حضور المسعفين"
            subtitle="اختر الفترة، ثم اضغط على اسم كل مسعف حاضر."
            branch={branchParam || "غير محدد"}
        >
            <div className="card form-stack">
                <div className="form-row-2">
                    <div className="field">
                        <label className="field__label" htmlFor="att-date">التاريخ</label>
                        <input id="att-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
                        <span className="field__hint">اليوم: {DAYS_AR[getDayIndex(date)] || "—"}</span>
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor="att-shift">الفترة</label>
                        <select id="att-shift" className="select" value={shift} onChange={(e) => setShift(e.target.value)}>
                            <option value="">اختر الفترة</option>
                            {availableShifts.map((s) => (
                                <option key={s.id} value={s.label}>
                                    {s.label} ({formatTime(s.start)} - {formatTime(s.end)})
                                </option>
                            ))}
                        </select>
                        {availableShifts.length === 0 && <span className="field__hint">لا يوجد فترات مجدولة في هذا اليوم</span>}
                    </div>
                </div>

                <div className="field">
                    <label className="field__label" htmlFor="att-sup">مسؤول الدوام</label>
                    {supervisorsList.length > 0 ? (
                        <select id="att-sup" className="select" value={recordedBy} onChange={(e) => setRecordedBy(e.target.value)}>
                            <option value="">اختر مسؤول الدوام</option>
                            {supervisorsList.map((s, i) => (
                                <option key={i} value={s}>{s}</option>
                            ))}
                        </select>
                    ) : (
                        <input id="att-sup" type="text" className="input" value={recordedBy} onChange={(e) => setRecordedBy(e.target.value)} placeholder="أدخل اسم مسؤول الدوام" />
                    )}
                    {supervisorsList.length === 0 && shift && (
                        <span className="field__error" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <TriangleAlert size={14} /> لم يتم تعيين مسؤول دوام لهذا اليوم في جدول الدوامات
                        </span>
                    )}
                </div>
            </div>

            <section className="card" style={{ marginTop: 12 }}>
                <div className="att-head">
                    <h3 className="card__title" style={{ margin: 0 }}>المسعفون المجدولون ({scheduledMedics.length})</h3>
                    {shift && !nothingToSave && <span className="badge badge--success">حاضر: {presentCount}</span>}
                </div>

                {!shift ? (
                    <div className="att-empty">اختر الفترة أولاً لعرض المسعفين المجدولين</div>
                ) : scheduledMedics.length === 0 ? (
                    <div className="att-empty">لا يوجد مسعفين مجدولين لهذه الفترة في هذا اليوم</div>
                ) : (
                    <div className="att-list">
                        {scheduledMedics.map((name, i) => {
                            const isPresent = attendance[name] === "حاضر";
                            return (
                                <button
                                    type="button"
                                    key={i}
                                    onClick={() => toggleAttendance(name)}
                                    aria-pressed={isPresent}
                                    className={`att-row ${isPresent ? "is-present" : "is-absent"}`}
                                >
                                    {isPresent ? <CircleCheck size={22} aria-hidden="true" /> : <CircleX size={22} aria-hidden="true" />}
                                    <span className="att-row__name">{name}</span>
                                    <span className="att-row__status">{isPresent ? "حاضر" : "غائب"}</span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Substitutes: a medic who covered this shift without being scheduled */}
                {shift && (
                    <div style={{ marginTop: 10 }}>
                        {extras.length > 0 && (
                            <div className="att-list">
                                {extras.map((name) => (
                                    <div key={name} className="att-row is-sub">
                                        <Repeat size={20} aria-hidden="true" />
                                        <span className="att-row__name">
                                            {name}
                                            <small>بديل — داوم بغير دوامه</small>
                                        </span>
                                        <span className="att-row__status">حاضر</span>
                                        <button type="button" className="att-row__remove" onClick={() => setExtras(extras.filter((n) => n !== name))} aria-label={`إزالة ${name}`}>
                                            <X size={16} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {showOther ? (
                            <div className="att-other">
                                <label className="field__label" htmlFor="att-other">اختر المسعف الذي داوم بدلاً من غيره</label>
                                <select id="att-other" className="select" value={otherPick} onChange={(e) => { setOtherPick(e.target.value); setOtherName(""); }} autoFocus>
                                    <option value="">— اختر من المسعفين —</option>
                                    {otherBranches.map((b) => (
                                        <optgroup key={b} label={b}>
                                            {otherMedics.filter((m) => (m[2] || "بدون فرع") === b).map((m) => (
                                                <option key={m[0]} value={String(m[0])}>{m[1]}</option>
                                            ))}
                                        </optgroup>
                                    ))}
                                    <option value="__new__">اسم غير موجود في القائمة…</option>
                                </select>
                                {otherPick === "__new__" && (
                                    <input
                                        className="input"
                                        value={otherName}
                                        onChange={(e) => setOtherName(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === "Enter") addOther(); }}
                                        placeholder="اكتب الاسم الثلاثي"
                                        autoFocus
                                    />
                                )}
                                <div style={{ display: "flex", gap: 8 }}>
                                    <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={addOther} disabled={!(otherPick && (otherPick !== "__new__" || otherName.trim()))}>
                                        <Plus size={15} /> إضافة
                                    </button>
                                    <button type="button" className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={() => { setShowOther(false); setOtherName(""); setOtherPick(""); }}>إلغاء</button>
                                </div>
                            </div>
                        ) : (
                            <button type="button" className="att-add" onClick={() => setShowOther(true)}>
                                <Plus size={16} /> آخر (مسعف داوم بغير دوامه)
                            </button>
                        )}
                    </div>
                )}
            </section>

            <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", height: 48, marginTop: 12 }}
                onClick={handleSubmit}
                disabled={loading || nothingToSave}
            >
                {loading ? <><LoaderCircle size={18} className="spin" /> جاري التسجيل…</> : <><Send size={18} /> تسجيل الحضور</>}
            </button>
        </PublicFormShell>
    );
}

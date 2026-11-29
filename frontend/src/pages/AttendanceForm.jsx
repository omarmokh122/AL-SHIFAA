import { useEffect, useState } from "react";
import api from "../api";
import { useSearchParams } from "react-router-dom";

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
    const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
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
            <div dir="rtl" style={successPage}>
                <div style={successCard}>
                    <div style={{ fontSize: "60px", marginBottom: "16px" }}>✅</div>
                    <h2 style={{ margin: "0 0 8px 0", color: "#2e7d32" }}>تم تسجيل الحضور بنجاح</h2>
                    <p style={{ color: "#555", marginBottom: "20px" }}>
                        شكراً لك، {recordedBy}. تم تسجيل حضور فريق {branchParam} لفترة {shift}.
                    </p>
                    <button onClick={() => { setSubmitted(false); }} style={primaryBtn}>
                        تسجيل حضور جديد
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div dir="rtl" style={formPage}>
            {/* Header */}
            <div style={formHeader}>
                <div style={{ fontSize: "28px", fontWeight: "bold", color: "#C22129" }}>الشِفاء</div>
                <div style={{ fontSize: "12px", color: "#666" }}>تسجيل حضور المسعفين</div>
            </div>

            {/* Info Bar */}
            <div style={infoBar}>
                <div><strong>الفرع:</strong> {branchParam || "غير محدد"}</div>
                <div><strong>اليوم:</strong> {DAYS_AR[getDayIndex(date)] || ""}</div>
            </div>

            {/* Date Picker */}
            <div style={fieldGroup}>
                <label style={labelStyle}>التاريخ</label>
                <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    style={inputField}
                />
            </div>

            {/* Shift Selector */}
            <div style={fieldGroup}>
                <label style={labelStyle}>الفترة</label>
                <select value={shift} onChange={(e) => setShift(e.target.value)} style={inputField}>
                    <option value="">اختر الفترة</option>
                    {availableShifts.map((s) => (
                        <option key={s.id} value={s.label}>
                            {s.label} ({formatTime(s.start)} - {formatTime(s.end)})
                        </option>
                    ))}
                </select>
                {availableShifts.length === 0 && (
                    <div style={{ fontSize: "11px", color: "#666", marginTop: "4px" }}>
                        لا يوجد فترات مجدولة في هذا اليوم
                    </div>
                )}
            </div>

            {/* مسؤول الدوام dropdown */}
            <div style={fieldGroup}>
                <label style={labelStyle}>مسؤول الدوام</label>
                {supervisorsList.length > 0 ? (
                    <select value={recordedBy} onChange={(e) => setRecordedBy(e.target.value)} style={inputField}>
                        <option value="">اختر مسؤول الدوام</option>
                        {supervisorsList.map((s, i) => (
                            <option key={i} value={s}>{s}</option>
                        ))}
                    </select>
                ) : (
                    <input
                        type="text"
                        value={recordedBy}
                        onChange={(e) => setRecordedBy(e.target.value)}
                        placeholder="أدخل اسم مسؤول الدوام"
                        style={inputField}
                    />
                )}
                {supervisorsList.length === 0 && shift && (
                    <div style={{ fontSize: "11px", color: "#e65100", marginTop: "4px" }}>
                        ⚠️ لم يتم تعيين مسؤول دوام لهذا اليوم في جدول الدوامات
                    </div>
                )}
            </div>

            {/* Medics List */}
            <div style={fieldGroup}>
                <label style={labelStyle}>
                    المسعفون المجدولون ({scheduledMedics.length})
                </label>
                {!shift ? (
                    <div style={emptyHint}>اختر الفترة أولاً لعرض المسعفين المجدولين</div>
                ) : scheduledMedics.length === 0 ? (
                    <div style={emptyHint}>لا يوجد مسعفين مجدولين لهذه الفترة في هذا اليوم</div>
                ) : (
                    <div style={attendanceList}>
                        {scheduledMedics.map((name, i) => {
                            const isPresent = attendance[name] === "حاضر";
                            return (
                                <div
                                    key={i}
                                    onClick={() => toggleAttendance(name)}
                                    style={{
                                        ...attendanceRow,
                                        background: isPresent ? "#e8f5e9" : "#ffebee",
                                        borderColor: isPresent ? "#81c784" : "#ef9a9a",
                                    }}
                                >
                                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                        <span style={{ fontSize: "22px" }}>{isPresent ? "✅" : "❌"}</span>
                                        <div>
                                            <div style={{ fontWeight: "bold", fontSize: "14px" }}>{name}</div>
                                        </div>
                                    </div>
                                    <div style={{
                                        fontSize: "12px", fontWeight: "bold",
                                        color: isPresent ? "#2e7d32" : "#c62828",
                                    }}>
                                        {isPresent ? "حاضر" : "غائب"}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Substitutes: a medic who covered this shift without being scheduled */}
                {shift && (
                    <div style={{ marginTop: "10px" }}>
                        {extras.length > 0 && (
                            <div style={attendanceList}>
                                {extras.map((name) => (
                                    <div key={name} style={{ ...attendanceRow, background: "#e3f2fd", borderColor: "#90caf9", cursor: "default" }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                            <span style={{ fontSize: "22px" }}>🔁</span>
                                            <div>
                                                <div style={{ fontWeight: "bold", fontSize: "14px" }}>{name}</div>
                                                <div style={{ fontSize: "11px", color: "#1565c0" }}>بديل – داوم بغير دوامه</div>
                                            </div>
                                        </div>
                                        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                            <span style={{ fontSize: "12px", fontWeight: "bold", color: "#2e7d32" }}>حاضر</span>
                                            <button
                                                onClick={() => setExtras(extras.filter((n) => n !== name))}
                                                style={removeBtn}
                                                title="إزالة"
                                            >
                                                ✖
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {showOther ? (
                            <div style={otherBox}>
                                <label style={{ ...labelStyle, marginBottom: "6px" }}>اختر المسعف الذي داوم بدلاً من غيره</label>
                                <select
                                    value={otherPick}
                                    onChange={(e) => { setOtherPick(e.target.value); setOtherName(""); }}
                                    style={otherInput}
                                    autoFocus
                                >
                                    <option value="">— اختر من المسعفين —</option>
                                    {otherBranches.map((b) => (
                                        <optgroup key={b} label={b}>
                                            {otherMedics.filter((m) => (m[2] || "بدون فرع") === b).map((m) => (
                                                <option key={m[0]} value={String(m[0])}>{m[1]}</option>
                                            ))}
                                        </optgroup>
                                    ))}
                                    <option value="__new__">✏️ اسم غير موجود في القائمة</option>
                                </select>
                                {otherPick === "__new__" && (
                                    <input
                                        value={otherName}
                                        onChange={(e) => setOtherName(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === "Enter") addOther(); }}
                                        placeholder="اكتب الاسم الثلاثي"
                                        style={{ ...otherInput, marginTop: "8px" }}
                                        autoFocus
                                    />
                                )}
                                <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                                    {(() => {
                                        const ready = otherPick && (otherPick !== "__new__" || otherName.trim());
                                        return <button onClick={addOther} disabled={!ready} style={{ ...otherAddBtn, opacity: ready ? 1 : 0.5 }}>إضافة</button>;
                                    })()}
                                    <button onClick={() => { setShowOther(false); setOtherName(""); setOtherPick(""); }} style={otherCancelBtn}>إلغاء</button>
                                </div>
                            </div>
                        ) : (
                            <button onClick={() => setShowOther(true)} style={otherToggleBtn}>
                                ➕ آخر (مسعف داوم بغير دوامه)
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* Submit */}
            <button
                onClick={handleSubmit}
                disabled={loading || (scheduledMedics.length === 0 && extras.length === 0)}
                style={{ ...primaryBtn, opacity: (loading || (scheduledMedics.length === 0 && extras.length === 0)) ? 0.5 : 1 }}
            >
                {loading ? "⏳ جاري التسجيل..." : "تسجيل الحضور"}
            </button>
        </div>
    );
}

/* ================= STYLES ================= */
const otherToggleBtn = {
    width: "100%",
    padding: "10px",
    borderRadius: "10px",
    border: "1.5px dashed #90caf9",
    background: "#f5faff",
    color: "#1565c0",
    fontWeight: "bold",
    fontSize: "14px",
    cursor: "pointer",
};
const otherBox = { border: "1px solid #bbdefb", background: "#f5faff", borderRadius: "10px", padding: "12px", marginTop: "8px" };
const otherInput = { width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #ccc", fontSize: "14px", boxSizing: "border-box" };
const otherAddBtn = { flex: 1, padding: "9px", border: "none", borderRadius: "8px", background: "#1565c0", color: "#fff", fontWeight: "bold", cursor: "pointer" };
const otherCancelBtn = { flex: 1, padding: "9px", border: "1px solid #ccc", borderRadius: "8px", background: "#fff", cursor: "pointer" };
const removeBtn = { border: "none", background: "none", color: "#c62828", fontSize: "16px", cursor: "pointer", padding: "2px 6px" };
const formPage = {
    maxWidth: "500px", margin: "0 auto", padding: "16px",
    minHeight: "100vh", background: "#f9f9f9",
    fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
};

const formHeader = {
    textAlign: "center", padding: "20px 0 12px", marginBottom: "12px",
    borderBottom: "2px solid #C22129",
};

const infoBar = {
    display: "flex", justifyContent: "space-between", padding: "10px 14px",
    background: "#fff", borderRadius: "8px", fontSize: "13px", marginBottom: "14px",
    border: "1px solid #eee",
};

const fieldGroup = { marginBottom: "14px" };

const labelStyle = {
    display: "block", fontSize: "13px", fontWeight: "bold", marginBottom: "6px", color: "#333",
};

const inputField = {
    width: "100%", padding: "12px", border: "1px solid #ddd", borderRadius: "8px",
    fontSize: "14px", outline: "none", boxSizing: "border-box", background: "#fff",
};

const attendanceList = {
    display: "flex", flexDirection: "column", gap: "6px",
};

const attendanceRow = {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "12px 14px", borderRadius: "10px", cursor: "pointer",
    border: "2px solid", transition: "all 0.2s",
};

const primaryBtn = {
    width: "100%", padding: "14px", background: "#C22129", color: "#fff",
    border: "none", borderRadius: "10px", fontSize: "16px", fontWeight: "bold",
    cursor: "pointer", marginTop: "10px",
};

const successPage = {
    display: "flex", justifyContent: "center", alignItems: "center",
    minHeight: "100vh", background: "#f9f9f9", padding: "20px",
};

const successCard = {
    textAlign: "center", background: "#fff", borderRadius: "16px",
    padding: "40px 30px", maxWidth: "400px", boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
};

const emptyHint = {
    textAlign: "center", color: "#999", padding: "20px", background: "#fff",
    borderRadius: "8px", border: "1px dashed #ddd", fontSize: "13px",
};

import { useEffect, useMemo, useState } from "react";
import api from "../api";
import { exportStyledExcel } from "../utils/exportUtils";
import { downloadEvaluationPDF } from "../utils/evaluationReport";
import { logAction } from "../utils/logger";

/**
 * تقييم المسعفين — exam links, results (add / edit / delete) and per-medic PDF reports.
 * The exam itself is the public page /exam (MedicExam.jsx).
 */

const BRANCHES = ["البقاع الأوسط", "بعلبك"];
const today = () => new Date().toISOString().slice(0, 10);

export default function MedicEvaluation() {
    const user = JSON.parse(localStorage.getItem("user"));
    const isSuper = user?.role === "super";
    const appUrl = window.location.origin;

    const [results, setResults] = useState([]);
    const [examInfo, setExamInfo] = useState(null);
    const [medics, setMedics] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showLinks, setShowLinks] = useState(false);
    const [branch, setBranch] = useState(isSuper ? "" : user?.branch || "");
    const [search, setSearch] = useState("");
    const [resultFilter, setResultFilter] = useState("");
    const [month, setMonth] = useState("");
    const [modal, setModal] = useState(null); // { mode: "add" | "edit", id?, form }
    const [saving, setSaving] = useState(false);
    const [pdfBusy, setPdfBusy] = useState("");

    const fetchResults = () =>
        api.get("/exam/results")
            .then((res) => setResults(res.data.data || []))
            .catch(() => alert("خطأ في جلب نتائج التقييم"))
            .finally(() => setLoading(false));
    const load = () => {
        setLoading(true);
        fetchResults();
    };
    useEffect(() => {
        fetchResults();
        api.get("/exam/info")
            .then((res) => {
                setExamInfo(res.data.exam);
                setMedics(res.data.medics || []);
            })
            .catch(() => {});
    }, []);

    const visible = useMemo(() => {
        return results
            .filter((r) => !branch || r.branch === branch)
            .filter((r) => !resultFilter || r.result === resultFilter)
            .filter((r) => !search || (r.medicName || "").includes(search.trim()))
            .filter((r) => !month || (r.submittedAt || "").slice(0, 7) === month)
            .sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""));
    }, [results, branch, resultFilter, search, month]);

    const stats = useMemo(() => {
        const n = visible.length;
        if (!n) return { n: 0, avg: 0, passRate: 0, best: 0 };
        const avg = visible.reduce((s, r) => s + (r.percent || 0), 0) / n;
        const passed = visible.filter((r) => r.result === "ناجح").length;
        return {
            n,
            avg: Math.round(avg * 10) / 10,
            passRate: Math.round((passed / n) * 100),
            best: Math.max(...visible.map((r) => r.percent || 0)),
        };
    }, [visible]);

    const modalMedics = useMemo(
        () => medics
            .filter((m) => isSuper || m.branch === user?.branch)
            .sort((a, b) => a.name.localeCompare(b.name, "ar")),
        [medics, isSuper, user?.branch],
    );

    const fmtDate = (iso) => {
        if (!iso) return "";
        const d = new Date(iso);
        return isNaN(d) ? iso : d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    };

    const copy = (link) => {
        navigator.clipboard.writeText(link);
        alert("تم نسخ الرابط!");
    };

    // ---------- CRUD ----------
    const openAdd = () =>
        setModal({ mode: "add", form: { medicId: "", correct: "", total: String(examInfo?.questionCount || 40), date: today(), notes: "" } });

    const openEdit = (r) =>
        setModal({
            mode: "edit",
            id: r.attemptId,
            original: r,
            form: {
                medicId: r.medicId,
                correct: String(r.correct),
                total: String(r.total),
                date: (r.submittedAt || "").slice(0, 10) || today(),
                notes: r.notes || "",
            },
        });

    const setField = (k, v) => setModal((m) => ({ ...m, form: { ...m.form, [k]: v } }));

    const save = async () => {
        const { form } = modal;
        const correct = Number(form.correct);
        const total = Number(form.total);
        if (!form.medicId) return alert("يرجى اختيار المسعف");
        if (!Number.isInteger(total) || total < 1 || !Number.isInteger(correct) || correct < 0 || correct > total) {
            return alert("العلامة غير صحيحة: يجب أن تكون عدداً صحيحاً بين 0 وعدد الأسئلة");
        }
        setSaving(true);
        try {
            const medicName = medics.find((m) => m.id === form.medicId)?.name || "";
            if (modal.mode === "add") {
                await api.post("/exam/results", { medicId: form.medicId, correct, total, date: form.date, notes: form.notes });
                logAction("إضافة نتيجة تقييم", `${medicName} • ${correct}/${total}`);
            } else {
                const o = modal.original;
                const body = { notes: form.notes };
                if (form.medicId !== o.medicId) body.medicId = form.medicId;
                if (correct !== o.correct) body.correct = correct;
                if (total !== o.total) body.total = total;
                if (form.date !== (o.submittedAt || "").slice(0, 10)) body.date = form.date;
                await api.put(`/exam/results/${encodeURIComponent(modal.id)}`, body);
                logAction("تعديل نتيجة تقييم", `${o.medicName}: ${o.correct}/${o.total} → ${medicName} ${correct}/${total}`);
            }
            setModal(null);
            load();
        } catch (e) {
            alert("تعذر حفظ النتيجة: " + (e?.response?.data?.error || "خطأ في الاتصال"));
        } finally {
            setSaving(false);
        }
    };

    const remove = async (r) => {
        if (!window.confirm(`هل أنت متأكد من حذف نتيجة ${r.medicName} (${r.percent}%) بتاريخ ${fmtDate(r.submittedAt)}؟ لا يمكن التراجع عن الحذف.`)) return;
        try {
            await api.delete(`/exam/results/${encodeURIComponent(r.attemptId)}`);
            logAction("حذف نتيجة تقييم", `${r.medicName} • ${r.correct}/${r.total} • ${fmtDate(r.submittedAt)}`);
            setResults((prev) => prev.filter((x) => x.attemptId !== r.attemptId));
        } catch (e) {
            alert("تعذر حذف النتيجة: " + (e?.response?.data?.error || "خطأ في الاتصال"));
        }
    };

    const pdf = async (r) => {
        setPdfBusy(r.attemptId);
        try {
            await downloadEvaluationPDF(r, results.filter((x) => x.medicId === r.medicId));
            logAction("تحميل تقرير تقييم", r.medicName);
        } catch (e) {
            console.error(e);
            alert("تعذر إنشاء ملف PDF");
        } finally {
            setPdfBusy("");
        }
    };

    const exportExcel = async () => {
        const headers = ["التاريخ", "اسم المسعف", "الفرع", "العلامة", "النسبة %", "النتيجة", "المدة (دقيقة)", "طريقة التسليم", "ملاحظات"];
        const rows = visible.map((r) => [
            fmtDate(r.submittedAt), r.medicName, r.branch, `${r.correct}/${r.total}`, r.percent, r.result, r.durationMin ?? "", r.submitMode, r.notes || "",
        ]);
        await exportStyledExcel(
            "نتائج تقييم المسعفين – BLS Level 0",
            month || "كل الفترات",
            user?.name || user?.username || "",
            headers,
            rows,
            `تقييم_المسعفين_${branch || "كل_الفروع"}${month ? "_" + month : ""}.xlsx`,
            [
                { label: "عدد المتقدمين", value: stats.n },
                { label: "معدل العلامات %", value: stats.avg },
                { label: "نسبة النجاح %", value: stats.passRate },
            ],
        );
        logAction("تصدير نتائج التقييم", `${branch || "كل الفروع"} • ${visible.length} نتيجة`);
    };

    const generalLink = `${appUrl}/exam`;
    const totalMin = examInfo ? Math.round(examInfo.durationSeconds / 60) : 10;

    return (
        <div style={{ padding: "20px", direction: "rtl" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <h2 style={{ margin: 0 }}>تقييم المسعفين</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button style={greenBtn} onClick={openAdd}>➕ إضافة نتيجة</button>
                    <button style={redBtn} onClick={() => setShowLinks((v) => !v)}>🔗 {showLinks ? "إخفاء روابط الامتحان" : "روابط الامتحان"}</button>
                    <button style={greyBtn} onClick={load}>↻ تحديث</button>
                </div>
            </div>
            <p style={desc}>
                امتحان BLS Level 0 إلكتروني لتقييم المسعفين: {examInfo?.questionCount || 40} سؤال اختيار من متعدد تُسحب وتُرتَّب عشوائياً في كل محاولة،
                {" "}{examInfo?.secondsPerQuestion || 15} ثانية لكل سؤال (حوالي {totalMin} دقائق)، وعلامة النجاح {examInfo?.passPercent || 70}%.
                تظهر علامة المسعف فور التسليم وتُحفظ هنا تلقائياً، ويمكن تحميل تقرير PDF لكل نتيجة يوضح المحاور التي تحتاج تحسيناً.
            </p>

            {showLinks && (
                <div style={panel}>
                    <h4 style={{ marginTop: 0 }}>رابط الامتحان</h4>
                    <p style={{ fontSize: 12, color: "#666", marginTop: 0 }}>
                        أرسل الرابط للمسعفين (واتساب). الرابط الخاص بالفرع يعرض أسماء مسعفي ذلك الفرع فقط.
                    </p>
                    {[{ label: "رابط عام (كل الفروع)", link: generalLink }, ...BRANCHES.map((b) => ({ label: b, link: `${generalLink}?branch=${encodeURIComponent(b)}` }))]
                        .map(({ label, link }) => (
                            <div key={label} style={linkRow}>
                                <div style={{ fontWeight: "bold", fontSize: 14, marginBottom: 4 }}>{label}</div>
                                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                    <code style={urlCode}>{decodeURI(link)}</code>
                                    <button onClick={() => copy(link)} style={copyBtn}>📋 نسخ</button>
                                </div>
                            </div>
                        ))}
                    <div style={tip}>💡 لكل سؤال {examInfo?.secondsPerQuestion || 15} ثانية وينتقل تلقائياً، ولا يمكن الرجوع للسؤال السابق. إعادة تحميل الصفحة لا توقف الوقت.</div>
                </div>
            )}

            {/* Stats */}
            <div style={statsGrid}>
                <Stat label="عدد المتقدمين" value={stats.n} />
                <Stat label="معدل العلامات" value={`${stats.avg}%`} />
                <Stat label="نسبة النجاح" value={`${stats.passRate}%`} />
                <Stat label="أعلى علامة" value={`${stats.best}%`} />
            </div>

            {/* Filters */}
            <div style={filterBar}>
                <input placeholder="بحث بالاسم..." value={search} onChange={(e) => setSearch(e.target.value)} style={inputStyle} />
                {isSuper && (
                    <select value={branch} onChange={(e) => setBranch(e.target.value)} style={inputStyle}>
                        <option value="">كل الفروع</option>
                        {BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                )}
                <select value={resultFilter} onChange={(e) => setResultFilter(e.target.value)} style={inputStyle}>
                    <option value="">كل النتائج</option>
                    <option value="ناجح">ناجح</option>
                    <option value="راسب">راسب</option>
                </select>
                <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={inputStyle} />
                <button style={greyBtn} onClick={exportExcel} disabled={!visible.length}>تصدير Excel</button>
            </div>

            {/* Table */}
            <div style={{ overflowX: "auto" }}>
                <table style={table}>
                    <thead>
                        <tr>
                            {["#", "التاريخ", "اسم المسعف", "الفرع", "العلامة", "النسبة", "النتيجة", "المدة", "التسليم", "إجراءات"].map((h) => (
                                <th key={h} style={th}>{h}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan={10} style={{ ...td, textAlign: "center" }}>جاري التحميل...</td></tr>
                        ) : visible.length === 0 ? (
                            <tr><td colSpan={10} style={{ ...td, textAlign: "center", color: "#888" }}>لا توجد نتائج بعد</td></tr>
                        ) : (
                            visible.map((r, i) => (
                                <tr key={r.attemptId}>
                                    <td style={td}>{i + 1}</td>
                                    <td style={td}>{fmtDate(r.submittedAt)}</td>
                                    <td style={{ ...td, fontWeight: 700 }}>
                                        {r.medicName}
                                        {r.notes && <span title={r.notes} style={{ marginRight: 6, cursor: "help" }}>📝</span>}
                                    </td>
                                    <td style={td}>{r.branch}</td>
                                    <td style={td} dir="ltr">{r.correct}/{r.total}</td>
                                    <td style={td}>
                                        <div style={barTrack}>
                                            <div style={{ ...barFill, width: `${r.percent}%`, background: r.result === "ناجح" ? "#2e7d32" : "#C22129" }} />
                                        </div>
                                        <span style={{ fontSize: 12 }}>{r.percent}%</span>
                                    </td>
                                    <td style={td}>
                                        <span style={r.result === "ناجح" ? passBadge : failBadge}>{r.result}</span>
                                    </td>
                                    <td style={td}>{r.durationMin != null ? `${r.durationMin} د` : "—"}</td>
                                    <td style={{ ...td, fontSize: 12, color: "#666" }}>{r.submitMode}</td>
                                    <td style={td}>
                                        <div style={{ display: "flex", gap: 4 }}>
                                            <button title="تقرير PDF" style={iconBtn} onClick={() => pdf(r)} disabled={pdfBusy === r.attemptId}>
                                                {pdfBusy === r.attemptId ? "⏳" : "📄"}
                                            </button>
                                            <button title="تعديل" style={iconBtn} onClick={() => openEdit(r)}>✏️</button>
                                            <button title="حذف" style={iconBtn} onClick={() => remove(r)}>❌</button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Add / edit modal */}
            {modal && (
                <div style={overlay} onClick={() => !saving && setModal(null)}>
                    <div style={modalBox} onClick={(e) => e.stopPropagation()}>
                        <h3 style={{ marginTop: 0 }}>{modal.mode === "add" ? "إضافة نتيجة تقييم" : "تعديل نتيجة التقييم"}</h3>
                        {modal.mode === "add" && (
                            <p style={{ fontSize: 12, color: "#666", marginTop: -6 }}>للمسعفين الذين قدّموا الامتحان ورقياً. لا يتوفر تفصيل حسب المحاور لهذه النتائج.</p>
                        )}

                        <label style={fLabel}>المسعف</label>
                        <select value={modal.form.medicId} onChange={(e) => setField("medicId", e.target.value)} style={fInput}>
                            <option value="">— اختر المسعف —</option>
                            {modalMedics.map((m) => (
                                <option key={m.id} value={m.id}>{m.name}{isSuper && m.branch ? ` (${m.branch})` : ""}</option>
                            ))}
                        </select>

                        <div style={{ display: "flex", gap: 10 }}>
                            <div style={{ flex: 1 }}>
                                <label style={fLabel}>الإجابات الصحيحة</label>
                                <input type="number" min="0" value={modal.form.correct} onChange={(e) => setField("correct", e.target.value)} style={fInput} />
                            </div>
                            <div style={{ flex: 1 }}>
                                <label style={fLabel}>عدد الأسئلة</label>
                                <input type="number" min="1" value={modal.form.total} onChange={(e) => setField("total", e.target.value)} style={fInput} />
                            </div>
                        </div>
                        {modal.form.correct !== "" && Number(modal.form.total) > 0 && (
                            <div style={{ fontSize: 13, color: "#555", marginTop: 6 }}>
                                النسبة: <strong>{Math.round((Number(modal.form.correct) / Number(modal.form.total)) * 1000) / 10}%</strong>
                            </div>
                        )}

                        <label style={fLabel}>تاريخ الامتحان</label>
                        <input type="date" value={modal.form.date} onChange={(e) => setField("date", e.target.value)} style={fInput} />

                        <label style={fLabel}>ملاحظات المدرب</label>
                        <textarea
                            rows={3}
                            maxLength={500}
                            value={modal.form.notes}
                            onChange={(e) => setField("notes", e.target.value)}
                            style={{ ...fInput, resize: "vertical" }}
                            placeholder="تظهر في تقرير PDF"
                        />

                        {modal.mode === "edit" && modal.original?.byTopic && Object.keys(modal.original.byTopic).length > 0 && (
                            <div style={{ ...tip, background: "#e3f2fd", color: "#1565c0" }}>
                                ℹ️ تعديل العلامة لا يغيّر تفصيل المحاور المحفوظ من الامتحان الإلكتروني.
                            </div>
                        )}

                        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                            <button style={{ ...redBtn, flex: 1, padding: 10 }} onClick={save} disabled={saving}>{saving ? "جاري الحفظ..." : "حفظ"}</button>
                            <button style={{ ...greyBtn, flex: 1, padding: 10 }} onClick={() => setModal(null)} disabled={saving}>إلغاء</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function Stat({ label, value }) {
    return (
        <div style={statCard}>
            <div style={{ fontSize: 12, color: "#666" }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "#C22129" }}>{value}</div>
        </div>
    );
}

// ---------- styles ----------
const desc = { color: "#555", fontSize: 14, lineHeight: 1.8, margin: "10px 0 16px" };
const redBtn = { padding: "8px 14px", border: "none", borderRadius: 8, background: "#C22129", color: "#fff", fontWeight: 700, cursor: "pointer" };
const greenBtn = { ...redBtn, background: "#2e7d32" };
const greyBtn = { padding: "8px 14px", border: "1px solid #ddd", borderRadius: 8, background: "#fff", fontWeight: 700, cursor: "pointer" };
const iconBtn = { padding: "4px 8px", border: "1px solid #eee", borderRadius: 6, background: "#fff", cursor: "pointer", fontSize: 14 };
const panel = { background: "#fff", border: "1px solid #eee", borderRadius: 12, padding: 16, marginBottom: 16 };
const linkRow = { padding: "10px 0", borderBottom: "1px solid #f0f0f0" };
const urlCode = { flex: 1, direction: "ltr", textAlign: "left", background: "#f5f5f5", padding: "6px 10px", borderRadius: 6, fontSize: 12, overflowX: "auto", whiteSpace: "nowrap" };
const copyBtn = { padding: "6px 12px", border: "none", borderRadius: 6, background: "#1f2937", color: "#fff", cursor: "pointer", whiteSpace: "nowrap" };
const tip = { marginTop: 12, padding: 10, background: "#fff3e0", borderRadius: 8, fontSize: 12, color: "#e65100" };
const statsGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 16 };
const statCard = { background: "#fff", border: "1px solid #eee", borderRadius: 12, padding: "12px 14px" };
const filterBar = { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 };
const inputStyle = { padding: "8px 10px", borderRadius: 8, border: "1px solid #ddd", fontSize: 14, background: "#fff" };
const table = { width: "100%", borderCollapse: "collapse", background: "#fff", borderRadius: 12, overflow: "hidden" };
const th = { background: "#C22129", color: "#fff", padding: "10px 8px", fontSize: 13, textAlign: "right", whiteSpace: "nowrap" };
const td = { padding: "9px 8px", borderBottom: "1px solid #f0f0f0", fontSize: 14, whiteSpace: "nowrap" };
const barTrack = { width: 70, height: 6, background: "#eee", borderRadius: 3, display: "inline-block", marginLeft: 6, verticalAlign: "middle" };
const barFill = { height: 6, borderRadius: 3 };
const passBadge = { background: "#e8f5e9", color: "#2e7d32", padding: "2px 10px", borderRadius: 12, fontWeight: 700, fontSize: 12 };
const failBadge = { background: "#fdecea", color: "#C22129", padding: "2px 10px", borderRadius: 12, fontWeight: 700, fontSize: 12 };
const overlay = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 };
const modalBox = { background: "#fff", borderRadius: 14, padding: 20, width: "100%", maxWidth: 440, maxHeight: "90vh", overflowY: "auto", direction: "rtl" };
const fLabel = { display: "block", fontSize: 13, fontWeight: 700, margin: "12px 0 6px" };
const fInput = { width: "100%", padding: "10px", borderRadius: 8, border: "1px solid #ddd", fontSize: 14, boxSizing: "border-box", fontFamily: "inherit" };

import { useEffect, useMemo, useState } from "react";
import api from "../api";
import { exportStyledExcel } from "../utils/exportUtils";
import { logAction } from "../utils/logger";

/**
 * تقييم المسعفين — exam links + results.
 * The exam itself is the public page /exam (MedicExam.jsx).
 */

const BRANCHES = ["البقاع الأوسط", "بعلبك"];

export default function MedicEvaluation() {
    const user = JSON.parse(localStorage.getItem("user"));
    const isSuper = user?.role === "super";
    const appUrl = window.location.origin;

    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showLinks, setShowLinks] = useState(false);
    const [branch, setBranch] = useState(isSuper ? "" : user?.branch || "");
    const [search, setSearch] = useState("");
    const [resultFilter, setResultFilter] = useState("");
    const [month, setMonth] = useState("");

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

    const fmtDate = (iso) => {
        if (!iso) return "";
        const d = new Date(iso);
        return isNaN(d) ? iso : d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    };

    const copy = (link) => {
        navigator.clipboard.writeText(link);
        alert("تم نسخ الرابط!");
    };

    const exportExcel = async () => {
        const headers = ["التاريخ", "اسم المسعف", "الفرع", "العلامة", "النسبة %", "النتيجة", "المدة (دقيقة)", "طريقة التسليم"];
        const rows = visible.map((r) => [
            fmtDate(r.submittedAt), r.medicName, r.branch, `${r.correct}/${r.total}`, r.percent, r.result, r.durationMin, r.submitMode,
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

    return (
        <div style={{ padding: "20px", direction: "rtl" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <h2 style={{ margin: 0 }}>تقييم المسعفين</h2>
                <div style={{ display: "flex", gap: 8 }}>
                    <button style={redBtn} onClick={() => setShowLinks((v) => !v)}>🔗 {showLinks ? "إخفاء روابط الامتحان" : "روابط الامتحان"}</button>
                    <button style={greyBtn} onClick={load}>↻ تحديث</button>
                </div>
            </div>
            <p style={desc}>
                امتحان BLS Level 0 إلكتروني لتقييم المسعفين: 40 سؤال اختيار من متعدد يُسحب عشوائياً من بنك أسئلة الدورة، مدته 30 دقيقة،
                وعلامة النجاح 70%. يختار المسعف اسمه ويبدأ الامتحان، وتظهر علامته فور التسليم وتُحفظ هنا تلقائياً.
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
                                    <code style={urlCode}>{link}</code>
                                    <button onClick={() => copy(link)} style={copyBtn}>📋 نسخ</button>
                                </div>
                            </div>
                        ))}
                    <div style={tip}>💡 يتم التسليم تلقائياً عند انتهاء الـ 30 دقيقة. إذا أُعيد تحميل الصفحة يكمل المسعف من حيث توقف.</div>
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
                            {["#", "التاريخ", "اسم المسعف", "الفرع", "العلامة", "النسبة", "النتيجة", "المدة", "التسليم"].map((h) => (
                                <th key={h} style={th}>{h}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan={9} style={{ ...td, textAlign: "center" }}>جاري التحميل...</td></tr>
                        ) : visible.length === 0 ? (
                            <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: "#888" }}>لا توجد نتائج بعد</td></tr>
                        ) : (
                            visible.map((r, i) => (
                                <tr key={r.attemptId}>
                                    <td style={td}>{i + 1}</td>
                                    <td style={td}>{fmtDate(r.submittedAt)}</td>
                                    <td style={{ ...td, fontWeight: 700 }}>{r.medicName}</td>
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
                                    <td style={td}>{r.durationMin} د</td>
                                    <td style={{ ...td, fontSize: 12, color: "#666" }}>{r.submitMode}</td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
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
const greyBtn = { padding: "8px 14px", border: "1px solid #ddd", borderRadius: 8, background: "#fff", fontWeight: 700, cursor: "pointer" };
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

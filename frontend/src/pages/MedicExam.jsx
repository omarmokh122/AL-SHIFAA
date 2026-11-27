import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../api";
import logo from "../assets/main_logo.png";

/**
 * Public medic evaluation exam (no login) — opened from the shared link.
 * URL params: ?branch=بعلبك (optional, pre-filters the name list)
 *
 * Flow: choose branch + name → instructions → timed MCQ (server deadline) → grade.
 * In-progress attempts survive a refresh (localStorage) until the deadline.
 */

const STORAGE_KEY = "shifaa_exam_attempt";
const BRANCHES = ["البقاع الأوسط", "بعلبك"];

function loadSaved() {
    try {
        const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (s && s.token && s.deadline) return s;
    } catch {
        /* ignore */
    }
    return null;
}
function saveAttempt(a) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
    } catch {
        /* ignore */
    }
}
function clearAttempt() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch {
        /* ignore */
    }
}

const fmt = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export default function MedicExam() {
    const [searchParams] = useSearchParams();
    const branchParam = searchParams.get("branch") || "";

    const [stage, setStage] = useState("loading"); // loading | select | intro | quiz | submitting | result | error
    const [info, setInfo] = useState(null);
    const [branch, setBranch] = useState(branchParam);
    const [medicId, setMedicId] = useState("");
    const [attempt, setAttempt] = useState(null); // { token, deadline, offset, questions, medic, exam }
    const [answers, setAnswers] = useState({});
    const [current, setCurrent] = useState(0);
    const [now, setNow] = useState(Date.now());
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [starting, setStarting] = useState(false);
    const submittingRef = useRef(false);
    const autoSubmittedRef = useRef(false);

    // ---------- load exam info, or resume an attempt in progress ----------
    useEffect(() => {
        const saved = loadSaved();
        if (saved && saved.deadline > Date.now() + (saved.offset || 0) - 60_000) {
            setAttempt(saved);
            setAnswers(saved.answers || {});
            setStage("quiz");
            return;
        }
        if (saved) clearAttempt();

        api.get("/exam/info")
            .then((res) => {
                setInfo(res.data);
                setStage("select");
            })
            .catch(() => {
                setError("تعذر تحميل الامتحان. تحقق من الاتصال بالإنترنت وأعد المحاولة.");
                setStage("error");
            });
    }, []);

    const medics = useMemo(() => {
        const list = info?.medics || [];
        return list
            .filter((m) => !branch || m.branch === branch)
            .sort((a, b) => a.name.localeCompare(b.name, "ar"));
    }, [info, branch]);

    // ---------- timer ----------
    useEffect(() => {
        if (stage !== "quiz") return;
        const t = setInterval(() => setNow(Date.now()), 500);
        return () => clearInterval(t);
    }, [stage]);

    const remaining = attempt ? attempt.deadline - (now + (attempt.offset || 0)) : 0;

    // Warn before closing the tab mid-exam
    useEffect(() => {
        if (stage !== "quiz") return;
        const h = (e) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", h);
        return () => window.removeEventListener("beforeunload", h);
    }, [stage]);

    // ---------- actions ----------
    const start = async () => {
        if (!medicId) return;
        setStarting(true);
        try {
            const res = await api.post("/exam/start", { medicId });
            const d = res.data;
            const a = {
                token: d.token,
                deadline: d.deadline,
                offset: d.serverNow - Date.now(), // corrects a wrong phone clock
                questions: d.questions,
                medic: d.medic,
                exam: d.exam,
                answers: {},
            };
            saveAttempt(a);
            setAttempt(a);
            setAnswers({});
            setCurrent(0);
            setStage("quiz");
        } catch {
            alert("تعذر بدء الامتحان. حاول مرة أخرى.");
        } finally {
            setStarting(false);
        }
    };

    const choose = (qid, optionId) => {
        setAnswers((prev) => {
            const next = { ...prev, [qid]: optionId };
            if (attempt) saveAttempt({ ...attempt, answers: next });
            return next;
        });
    };

    const submit = useCallback(
        async (mode = "manual") => {
            if (!attempt || submittingRef.current) return;
            submittingRef.current = true;
            setStage("submitting");
            try {
                const res = await api.post("/exam/submit", { token: attempt.token, answers, mode });
                setResult(res.data.result);
                clearAttempt();
                setStage("result");
            } catch (err) {
                if (err?.response?.status === 410) {
                    clearAttempt();
                    setError("انتهى وقت الامتحان قبل استلام الإجابات. يرجى مراجعة المسؤول.");
                    setStage("error");
                } else {
                    // Keep the attempt so the medic can retry while time remains
                    setError("تعذر إرسال الإجابات. تحقق من الإنترنت ثم اضغط «إعادة الإرسال».");
                    setStage("quiz");
                }
            } finally {
                submittingRef.current = false;
            }
        },
        [attempt, answers],
    );

    // Auto-submit once at 00:00 (if it fails, the medic gets the manual "resend" button)
    useEffect(() => {
        if (stage === "quiz" && attempt && remaining <= 0 && !autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            submit("timeout");
        }
    }, [stage, attempt, remaining, submit]);

    const confirmSubmit = () => {
        const unanswered = attempt.questions.length - Object.keys(answers).length;
        const msg = unanswered > 0
            ? `لديك ${unanswered} سؤال بدون إجابة. هل تريد التسليم الآن؟`
            : "هل أنت متأكد من تسليم الامتحان؟";
        if (window.confirm(msg)) submit("manual");
    };

    // ---------- render ----------
    if (stage === "loading") return <Shell><p style={muted}>جاري التحميل...</p></Shell>;

    if (stage === "error") {
        return (
            <Shell>
                <div style={{ ...card, textAlign: "center" }}>
                    <div style={{ fontSize: 40 }}>⚠️</div>
                    <p style={{ fontWeight: 700 }}>{error}</p>
                    <button style={primaryBtn} onClick={() => window.location.reload()}>إعادة المحاولة</button>
                </div>
            </Shell>
        );
    }

    if (stage === "select" || stage === "intro") {
        const exam = info?.exam;
        const selected = info?.medics.find((m) => m.id === medicId);
        return (
            <Shell>
                <div style={card}>
                    <h2 style={titleStyle}>{exam?.title}</h2>
                    <div style={metaRow}>
                        <span style={chip}>⏱️ {exam?.durationMinutes} دقيقة</span>
                        <span style={chip}>📝 {exam?.questionCount} سؤال</span>
                        <span style={chip}>✅ النجاح من {exam?.passPercent}%</span>
                    </div>

                    {stage === "select" && (
                        <>
                            <label style={label}>الفرع</label>
                            <select
                                value={branch}
                                onChange={(e) => { setBranch(e.target.value); setMedicId(""); }}
                                style={input}
                            >
                                <option value="">كل الفروع</option>
                                {BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
                            </select>

                            <label style={label}>اختر اسمك</label>
                            <select value={medicId} onChange={(e) => setMedicId(e.target.value)} style={input}>
                                <option value="">— اختر اسمك من القائمة —</option>
                                {medics.map((m) => (
                                    <option key={m.id} value={m.id}>{m.name}{!branch && m.branch ? ` (${m.branch})` : ""}</option>
                                ))}
                            </select>

                            <button
                                style={{ ...primaryBtn, opacity: medicId ? 1 : 0.5 }}
                                disabled={!medicId}
                                onClick={() => setStage("intro")}
                            >
                                متابعة
                            </button>
                        </>
                    )}

                    {stage === "intro" && (
                        <>
                            <div style={hello}>👋 أهلاً <strong>{selected?.name}</strong></div>
                            <ul style={rules}>
                                <li>مدة الامتحان <strong>{exam?.durationMinutes} دقيقة</strong> تبدأ لحظة الضغط على «ابدأ الامتحان».</li>
                                <li>لكل سؤال إجابة صحيحة واحدة فقط.</li>
                                <li>يمكنك التنقل بين الأسئلة وتغيير إجابتك قبل التسليم.</li>
                                <li>عند انتهاء الوقت يتم <strong>تسليم الإجابات تلقائياً</strong>.</li>
                                <li>لا تغلق الصفحة. إذا انقطع الإنترنت أو أُعيد تحميل الصفحة، تُستكمل من حيث توقفت.</li>
                            </ul>
                            <button style={primaryBtn} onClick={start} disabled={starting}>
                                {starting ? "جاري التحضير..." : "▶ ابدأ الامتحان"}
                            </button>
                            <button style={linkBtn} onClick={() => setStage("select")}>تغيير الاسم</button>
                        </>
                    )}
                </div>
            </Shell>
        );
    }

    if (stage === "result" && result) {
        return (
            <Shell>
                <div style={{ ...card, textAlign: "center" }}>
                    <div style={{ fontSize: 15, color: "#555" }}>{result.medicName}</div>
                    <div
                        style={{
                            ...scoreCircle,
                            borderColor: result.passed ? "#2e7d32" : "#C22129",
                            color: result.passed ? "#2e7d32" : "#C22129",
                        }}
                    >
                        <div style={{ fontSize: 38, fontWeight: 900, lineHeight: 1 }}>{result.percent}%</div>
                        <div dir="ltr" style={{ fontSize: 15, marginTop: 6 }}>{result.correct} / {result.total}</div>
                    </div>
                    <div style={{ ...resultBadge, background: result.passed ? "#e8f5e9" : "#fdecea", color: result.passed ? "#2e7d32" : "#C22129" }}>
                        {result.passed ? "✅ ناجح" : "❌ راسب"}
                    </div>
                    <p style={muted}>علامة النجاح: {result.passPercent}% • المدة: {result.durationMin} دقيقة</p>
                    <p style={{ ...muted, marginTop: 4 }}>تم حفظ النتيجة لدى إدارة الجمعية. شكراً لك 🙏</p>
                </div>
            </Shell>
        );
    }

    // ---------- quiz ----------
    const qs = attempt.questions;
    const q = qs[current];
    const answeredCount = Object.keys(answers).length;
    const low = remaining < 5 * 60 * 1000;

    return (
        <div style={page}>
            <div style={{ ...timerBar, background: low ? "#C22129" : "#1f2937" }}>
                <div style={{ fontSize: 12, opacity: 0.85 }}>{attempt.medic?.name}</div>
                <div style={{ fontSize: 24, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>⏱️ {fmt(remaining)}</div>
                <div style={{ fontSize: 12, opacity: 0.85 }}>{answeredCount}/{qs.length} مُجاب</div>
            </div>
            <div style={progressTrack}>
                <div style={{ ...progressFill, width: `${(answeredCount / qs.length) * 100}%` }} />
            </div>

            <div style={{ maxWidth: 720, margin: "0 auto", padding: "16px" }}>
                {stage === "submitting" && <div style={notice}>جاري تسليم الإجابات...</div>}
                {error && stage === "quiz" && (
                    <div style={{ ...notice, background: "#fdecea", color: "#C22129" }}>
                        {error}{" "}
                        <button style={{ ...linkBtn, display: "inline", width: "auto" }} onClick={() => { setError(""); submit("manual"); }}>
                            إعادة الإرسال
                        </button>
                    </div>
                )}

                <div style={card}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#777", marginBottom: 8 }}>
                        <span>سؤال {current + 1} من {qs.length}</span>
                        <span>{q.topic}</span>
                    </div>
                    <div style={questionText}>{q.q}</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {q.options.map((o, i) => {
                            const selected = answers[q.id] === o.id;
                            return (
                                <button
                                    key={o.id}
                                    onClick={() => choose(q.id, o.id)}
                                    disabled={stage === "submitting"}
                                    style={{ ...optionBtn, ...(selected ? optionSelected : {}) }}
                                >
                                    <span style={{ ...optionLetter, ...(selected ? optionLetterSelected : {}) }}>
                                        {["أ", "ب", "ج", "د"][i]}
                                    </span>
                                    <span>{o.text}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
                        <button style={navBtn} disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>→ السابق</button>
                        {current < qs.length - 1 ? (
                            <button style={{ ...navBtn, background: "#C22129", color: "#fff", border: "none" }} onClick={() => setCurrent((c) => c + 1)}>
                                التالي ←
                            </button>
                        ) : (
                            <button style={{ ...navBtn, background: "#2e7d32", color: "#fff", border: "none" }} onClick={confirmSubmit}>
                                ✓ تسليم
                            </button>
                        )}
                    </div>
                </div>

                <div style={{ ...card, marginTop: 14 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>الانتقال إلى سؤال</div>
                    <div style={grid}>
                        {qs.map((x, i) => (
                            <button
                                key={x.id}
                                onClick={() => setCurrent(i)}
                                style={{
                                    ...gridCell,
                                    ...(answers[x.id] ? { background: "#e8f5e9", borderColor: "#81c784", color: "#2e7d32" } : {}),
                                    ...(i === current ? { outline: "2px solid #C22129" } : {}),
                                }}
                            >
                                {i + 1}
                            </button>
                        ))}
                    </div>
                    <button style={{ ...primaryBtn, background: "#2e7d32", marginTop: 14 }} onClick={confirmSubmit} disabled={stage === "submitting"}>
                        ✓ تسليم الامتحان
                    </button>
                </div>
            </div>
        </div>
    );
}

function Shell({ children }) {
    return (
        <div style={page}>
            <div style={{ maxWidth: 520, margin: "0 auto", padding: "24px 16px" }}>
                <div style={{ textAlign: "center", marginBottom: 16 }}>
                    <img src={logo} alt="" style={{ width: 84 }} />
                    <div style={{ fontSize: 13, color: "#666", marginTop: 6 }}>جمعية الشفاء للخدمات الطبية والإنسانية</div>
                </div>
                {children}
            </div>
        </div>
    );
}

// ---------- styles ----------
const page = { minHeight: "100vh", background: "#f5f6f8", direction: "rtl", fontFamily: "inherit" };
const card = { background: "#fff", borderRadius: 14, padding: 20, boxShadow: "0 2px 10px rgba(0,0,0,0.06)" };
const titleStyle = { margin: "0 0 12px", fontSize: 20, color: "#C22129", textAlign: "center" };
const metaRow = { display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginBottom: 18 };
const chip = { background: "#fdecea", color: "#8e1b20", fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 20 };
const label = { display: "block", fontSize: 13, fontWeight: 700, margin: "10px 0 6px" };
const input = { width: "100%", padding: "12px", borderRadius: 10, border: "1px solid #ddd", fontSize: 15, background: "#fff", boxSizing: "border-box" };
const primaryBtn = { width: "100%", marginTop: 16, padding: "14px", border: "none", borderRadius: 10, background: "#C22129", color: "#fff", fontSize: 16, fontWeight: 800, cursor: "pointer" };
const linkBtn = { width: "100%", marginTop: 8, padding: 8, border: "none", background: "none", color: "#C22129", fontWeight: 700, cursor: "pointer", textDecoration: "underline" };
const hello = { background: "#f5f6f8", borderRadius: 10, padding: "10px 12px", marginBottom: 10 };
const rules = { paddingRight: 20, margin: "8px 0", lineHeight: 1.9, fontSize: 14 };
const muted = { color: "#666", fontSize: 13, textAlign: "center" };
const timerBar = { position: "sticky", top: 0, zIndex: 10, color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 16px", transition: "background 0.3s" };
const progressTrack = { height: 4, background: "#e0e0e0" };
const progressFill = { height: 4, background: "#2e7d32", transition: "width 0.3s" };
const questionText = { fontSize: 17, fontWeight: 800, lineHeight: 1.7, marginBottom: 16, color: "#1f2937" };
const optionBtn = { display: "flex", alignItems: "center", gap: 12, textAlign: "right", width: "100%", padding: "13px 14px", borderRadius: 10, border: "1.5px solid #e2e2e2", background: "#fff", fontSize: 15, lineHeight: 1.6, cursor: "pointer", color: "#1f2937" };
const optionSelected = { borderColor: "#C22129", background: "#fdecea" };
const optionLetter = { flex: "0 0 28px", height: 28, borderRadius: "50%", background: "#f1f1f1", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13 };
const optionLetterSelected = { background: "#C22129", color: "#fff" };
const navBtn = { flex: 1, padding: "12px", borderRadius: 10, border: "1px solid #ddd", background: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" };
const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(40px, 1fr))", gap: 6 };
const gridCell = { padding: "8px 0", borderRadius: 8, border: "1px solid #ddd", background: "#fff", fontWeight: 700, cursor: "pointer", fontSize: 13 };
const notice = { background: "#fff8e1", color: "#8a6d00", padding: "10px 12px", borderRadius: 10, marginBottom: 12, fontSize: 14 };
const scoreCircle = { width: 150, height: 150, borderRadius: "50%", border: "8px solid", margin: "18px auto", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" };
const resultBadge = { display: "inline-block", padding: "6px 18px", borderRadius: 20, fontWeight: 800, fontSize: 16, marginBottom: 10 };

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../api";
import logo from "../assets/main_logo.png";

/**
 * Public medic evaluation exam (no login) — opened from the shared link.
 * URL params: ?branch=بعلبك (optional, pre-filters the name list)
 *
 * Flow: choose branch + name → instructions → one question at a time,
 * 15 seconds each, auto-advance, no going back → grade.
 *
 * Timing is anchored to when each question was shown (server-adjusted clock),
 * so refreshing the page never gives extra time: on resume, expired questions
 * are skipped. The server also enforces the total (questions × 15 s).
 */

const STORAGE_KEY = "shifaa_exam_attempt";
const BRANCHES = ["البقاع الأوسط", "بعلبك"];
const DEFAULT_SECONDS = 15;

function loadSaved() {
    try {
        const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (s && s.token && s.deadline && Number.isInteger(s.index)) return s;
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

const serverNow = (a) => Date.now() + (a?.offset || 0);
const windowMs = (a) => (a?.exam?.secondsPerQuestion || DEFAULT_SECONDS) * 1000;

/** Skip every question whose 15-second window already ended (e.g. after a refresh). */
function catchUp(a) {
    const w = windowMs(a);
    let { index, qStartedAt } = a;
    const nowS = serverNow(a);
    while (index < a.questions.length && qStartedAt + w <= nowS) {
        index += 1;
        qStartedAt += w;
    }
    return index === a.index ? a : { ...a, index, qStartedAt };
}

export default function MedicExam() {
    const [searchParams] = useSearchParams();
    const branchParam = searchParams.get("branch") || "";

    const [stage, setStage] = useState("loading"); // loading | select | intro | quiz | submitting | result | error
    const [info, setInfo] = useState(null);
    const [branch, setBranch] = useState(branchParam);
    const [medicId, setMedicId] = useState("");
    const [attempt, setAttempt] = useState(null); // { token, deadline, offset, questions, medic, exam, answers, index, qStartedAt }
    const [now, setNow] = useState(Date.now());
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [starting, setStarting] = useState(false);
    const submittingRef = useRef(false);
    const finishedRef = useRef(false);

    // ---------- load exam info, or resume an attempt in progress ----------
    useEffect(() => {
        const saved = loadSaved();
        if (saved && saved.deadline > serverNow(saved) - 60_000) {
            setAttempt(catchUp(saved));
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

    // ---------- clock ----------
    useEffect(() => {
        if (stage !== "quiz") return;
        const t = setInterval(() => setNow(Date.now()), 200);
        return () => clearInterval(t);
    }, [stage]);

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
            const offset = d.serverNow - Date.now(); // corrects a wrong phone clock
            const a = {
                token: d.token,
                deadline: d.deadline,
                offset,
                questions: d.questions,
                medic: d.medic,
                exam: d.exam,
                answers: {},
                index: 0,
                qStartedAt: Date.now() + offset,
            };
            saveAttempt(a);
            finishedRef.current = false;
            setAttempt(a);
            setNow(Date.now());
            setStage("quiz");
        } catch {
            alert("تعذر بدء الامتحان. حاول مرة أخرى.");
        } finally {
            setStarting(false);
        }
    };

    const submit = useCallback(async (a, mode) => {
        if (!a || submittingRef.current) return;
        submittingRef.current = true;
        setStage("submitting");
        try {
            const res = await api.post("/exam/submit", { token: a.token, answers: a.answers, mode });
            setResult(res.data.result);
            clearAttempt();
            setStage("result");
        } catch (err) {
            if (err?.response?.status === 410) {
                clearAttempt();
                setError("انتهى وقت الامتحان قبل استلام الإجابات. يرجى مراجعة المسؤول.");
                setStage("error");
            } else {
                // Keep the attempt so the medic can resend while the server deadline allows
                setError("تعذر إرسال الإجابات. تحقق من الإنترنت ثم اضغط «إعادة الإرسال».");
                setStage("finished");
            }
        } finally {
            submittingRef.current = false;
        }
    }, []);

    const choose = (optionId) => {
        if (!attempt || stage !== "quiz") return;
        const q = attempt.questions[attempt.index];
        const next = { ...attempt, answers: { ...attempt.answers, [q.id]: optionId } };
        saveAttempt(next);
        setAttempt(next);
    };

    // Move to the next question (button press or 15 s elapsed). Last question → submit.
    const advance = useCallback((mode) => {
        if (!attempt || finishedRef.current) return;
        const nextIndex = attempt.index + 1;
        const next = { ...attempt, index: nextIndex, qStartedAt: serverNow(attempt) };
        saveAttempt(next);
        setAttempt(next);
        if (nextIndex >= attempt.questions.length) {
            finishedRef.current = true;
            submit(next, mode);
        }
    }, [attempt, submit]);

    // Per-question countdown
    const qRemaining = attempt ? attempt.qStartedAt + windowMs(attempt) - (now + (attempt.offset || 0)) : 0;
    useEffect(() => {
        if (stage !== "quiz" || !attempt) return;
        if (attempt.index >= attempt.questions.length) {
            if (!finishedRef.current) {
                finishedRef.current = true;
                submit(attempt, "timeout");
            }
            return;
        }
        if (qRemaining <= 0) advance("timeout");
    }, [stage, attempt, qRemaining, advance, submit]);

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
        const totalMin = exam ? Math.round(exam.durationSeconds / 60) : 0;
        return (
            <Shell>
                <div style={card}>
                    <h2 style={titleStyle}>{exam?.title}</h2>
                    <div style={metaRow}>
                        <span style={chip}>⏱️ {exam?.secondsPerQuestion} ثانية لكل سؤال</span>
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
                                <li>لكل سؤال <strong>{exam?.secondsPerQuestion} ثانية فقط</strong>. عند انتهاء الوقت ينتقل الامتحان تلقائياً للسؤال التالي.</li>
                                <li><strong>لا يمكن الرجوع</strong> إلى سؤال سابق بعد الانتقال منه.</li>
                                <li>لكل سؤال إجابة صحيحة واحدة فقط. يمكنك تغيير اختيارك قبل انتهاء الثواني.</li>
                                <li>الأسئلة وترتيبها والخيارات تتغير في كل امتحان.</li>
                                <li>المدة الإجمالية حوالي <strong>{totalMin} دقائق</strong>. يتم التسليم تلقائياً بعد آخر سؤال.</li>
                                <li>إعادة تحميل الصفحة لا توقف الوقت.</li>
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

    // ---------- submitting / failed submit ----------
    if (stage === "submitting" || stage === "finished") {
        return (
            <Shell>
                <div style={{ ...card, textAlign: "center" }}>
                    {stage === "submitting" ? (
                        <p style={{ fontWeight: 700 }}>جاري تسليم الإجابات...</p>
                    ) : (
                        <>
                            <p style={{ fontWeight: 700, color: "#C22129" }}>{error}</p>
                            <button
                                style={primaryBtn}
                                onClick={() => { setError(""); submit(attempt, "manual"); }}
                            >
                                إعادة الإرسال
                            </button>
                        </>
                    )}
                </div>
            </Shell>
        );
    }

    // ---------- quiz: one question, 15-second window ----------
    const qs = attempt.questions;
    const idx = Math.min(attempt.index, qs.length - 1);
    const q = qs[idx];
    const total = windowMs(attempt);
    const secsLeft = Math.max(0, Math.ceil(qRemaining / 1000));
    const fraction = Math.max(0, Math.min(1, qRemaining / total));
    const low = secsLeft <= 5;
    const ringColor = low ? "#C22129" : "#2e7d32";
    const isLast = idx === qs.length - 1;

    return (
        <div style={page}>
            <div style={topBar}>
                <div style={{ fontSize: 12, opacity: 0.85 }}>{attempt.medic?.name}</div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>سؤال <span dir="ltr">{idx + 1} / {qs.length}</span></div>
            </div>
            <div style={progressTrack}>
                <div style={{ ...progressFill, width: `${(idx / qs.length) * 100}%` }} />
            </div>

            <div style={{ maxWidth: 720, margin: "0 auto", padding: "16px" }}>
                <div style={card}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                        <span style={{ fontSize: 12, color: "#777" }}>{q.topic}</span>
                        <div
                            aria-label={`${secsLeft} ثانية متبقية`}
                            style={{
                                ...ring,
                                background: `conic-gradient(${ringColor} ${fraction * 360}deg, #eee 0deg)`,
                            }}
                        >
                            <div style={{ ...ringInner, color: ringColor }}>{secsLeft}</div>
                        </div>
                    </div>

                    <div style={questionText}>{q.q}</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {q.options.map((o, i) => {
                            const selected = attempt.answers[q.id] === o.id;
                            return (
                                <button
                                    key={o.id}
                                    onClick={() => choose(o.id)}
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

                    <button
                        style={{ ...primaryBtn, background: isLast ? "#2e7d32" : "#C22129" }}
                        onClick={() => advance("manual")}
                    >
                        {isLast ? "✓ إنهاء وتسليم" : "التالي ←"}
                    </button>
                    <p style={{ ...muted, marginTop: 10 }}>لا يمكن الرجوع إلى هذا السؤال بعد الانتقال.</p>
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
const topBar = { position: "sticky", top: 0, zIndex: 10, color: "#fff", background: "#1f2937", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px" };
const progressTrack = { height: 4, background: "#e0e0e0" };
const progressFill = { height: 4, background: "#C22129", transition: "width 0.3s" };
const ring = { width: 64, height: 64, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 64px" };
const ringInner = { width: 52, height: 52, borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 900, fontVariantNumeric: "tabular-nums" };
const questionText = { fontSize: 17, fontWeight: 800, lineHeight: 1.7, marginBottom: 16, color: "#1f2937" };
const optionBtn = { display: "flex", alignItems: "center", gap: 12, textAlign: "right", width: "100%", padding: "13px 14px", borderRadius: 10, border: "1.5px solid #e2e2e2", background: "#fff", fontSize: 15, lineHeight: 1.6, cursor: "pointer", color: "#1f2937" };
const optionSelected = { borderColor: "#C22129", background: "#fdecea" };
const optionLetter = { flex: "0 0 28px", height: 28, borderRadius: "50%", background: "#f1f1f1", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13 };
const optionLetterSelected = { background: "#C22129", color: "#fff" };
const scoreCircle = { width: 150, height: 150, borderRadius: "50%", border: "8px solid", margin: "18px auto", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" };
const resultBadge = { display: "inline-block", padding: "6px 18px", borderRadius: 20, fontWeight: 800, fontSize: 16, marginBottom: 10 };

// =======================================================
// Exam engine — pure functions, no I/O except reading the signing secret.
//
// Flow:
//   startAttempt()  → picks N questions, shuffles questions + options,
//                     returns public questions (no answers) and a signed token.
//   verifyToken()   → checks signature + deadline (token carries the question ids).
//   gradeAttempt()  → scores answers against the server-side bank.
//
// The token is stateless (HMAC-SHA256), so the backend needs no session store,
// and the 30-minute limit is enforced by the server, not by the browser timer.
// =======================================================

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { BLS_LEVEL_0 } from "./blsLevel0.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const EXAMS = { [BLS_LEVEL_0.id]: BLS_LEVEL_0 };
export const DEFAULT_EXAM_ID = BLS_LEVEL_0.id;
export const QUESTIONS_PER_ATTEMPT = 40;
// Network / auto-submit slack after the deadline before a submission is refused.
export const GRACE_SECONDS = 90;

// ---------- secret ----------
// EXAM_SECRET if set; otherwise derived from the service-account private key,
// which already exists wherever the backend can reach Google Sheets.
let cachedSecret = null;
export function getExamSecret() {
    if (cachedSecret) return cachedSecret;
    let material = process.env.EXAM_SECRET;
    if (!material) {
        try {
            const creds = process.env.GOOGLE_SHEETS_CREDENTIALS
                ? JSON.parse(process.env.GOOGLE_SHEETS_CREDENTIALS)
                : JSON.parse(fs.readFileSync(path.join(__dirname, "..", "credentials.json"), "utf8"));
            material = creds.private_key;
        } catch {
            material = null;
        }
    }
    if (!material) throw new Error("Exam signing secret unavailable (set EXAM_SECRET)");
    cachedSecret = crypto.createHash("sha256").update(`shifaa-exam:${material}`).digest();
    return cachedSecret;
}

// ---------- token ----------
const b64url = (buf) => Buffer.from(buf).toString("base64url");

export function signToken(payload, secret = getExamSecret()) {
    const body = b64url(JSON.stringify(payload));
    const sig = b64url(crypto.createHmac("sha256", secret).update(body).digest());
    return `${body}.${sig}`;
}

/** Returns { ok: true, payload } or { ok: false, reason } */
export function verifyToken(token, { now = Date.now(), secret = getExamSecret() } = {}) {
    if (typeof token !== "string" || !token.includes(".")) return { ok: false, reason: "invalid" };
    const [body, sig] = token.split(".");
    const expected = b64url(crypto.createHmac("sha256", secret).update(body).digest());
    const a = Buffer.from(sig || "");
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: "invalid" };
    let payload;
    try {
        payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
        return { ok: false, reason: "invalid" };
    }
    if (now > payload.deadline + GRACE_SECONDS * 1000) return { ok: false, reason: "expired", payload };
    return { ok: true, payload };
}

// ---------- shuffling ----------
function shuffle(arr, rand = Math.random) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// Option ids are opaque per attempt: HMAC(secret, attempt:question:sourceIndex).
// Source index 0 is the correct answer, but the browser only ever sees the hash,
// so the network response does not reveal which option is right.
function optionId(secret, aid, qid, sourceIndex) {
    return crypto.createHmac("sha256", secret).update(`${aid}:${qid}:${sourceIndex}`).digest("base64url").slice(0, 12);
}

function optionsOf(q, secret, aid) {
    return [q.correct, ...q.wrong].map((text, i) => ({ id: optionId(secret, aid, q.id, i), text }));
}

// ---------- attempt ----------
export function examSummary(exam) {
    const questionCount = Math.min(QUESTIONS_PER_ATTEMPT, exam.questions.length);
    return {
        id: exam.id,
        title: exam.title,
        passPercent: exam.passPercent,
        secondsPerQuestion: exam.secondsPerQuestion,
        questionCount,
        durationSeconds: questionCount * exam.secondsPerQuestion,
    };
}

export function startAttempt({ examId = DEFAULT_EXAM_ID, medic, now = Date.now(), rand = Math.random, secret = getExamSecret() }) {
    const exam = EXAMS[examId];
    if (!exam) throw new Error("Unknown exam");

    const count = Math.min(QUESTIONS_PER_ATTEMPT, exam.questions.length);
    const picked = shuffle(exam.questions, rand).slice(0, count);

    const deadline = now + count * exam.secondsPerQuestion * 1000;
    const payload = {
        aid: crypto.randomUUID(),
        exam: exam.id,
        mid: String(medic.id),
        name: medic.name,
        branch: medic.branch || "",
        qids: picked.map((q) => q.id),
        startedAt: now,
        deadline,
    };

    return {
        token: signToken(payload, secret),
        attemptId: payload.aid,
        exam: examSummary(exam),
        startedAt: now,
        deadline,
        questions: picked.map((q) => ({
            id: q.id,
            topic: q.topic,
            q: q.q,
            options: shuffle(optionsOf(q, secret, payload.aid), rand),
        })),
    };
}

/** answers: { [questionId]: optionId } — only questions in the token are scored. */
export function gradeAttempt(payload, answers = {}, secret = getExamSecret()) {
    const exam = EXAMS[payload.exam];
    const byId = new Map(exam.questions.map((q) => [q.id, q]));
    let correct = 0;
    let answered = 0;
    const byTopic = {};

    for (const qid of payload.qids) {
        const q = byId.get(qid);
        if (!q) continue;
        const chosen = answers[qid] ?? answers[String(qid)];
        const isAnswered = chosen !== undefined && chosen !== null && chosen !== "";
        const isCorrect = isAnswered && String(chosen) === optionId(secret, payload.aid, qid, 0);
        if (isAnswered) answered++;
        if (isCorrect) correct++;
        byTopic[q.topic] ??= { correct: 0, total: 0 };
        byTopic[q.topic].total++;
        if (isCorrect) byTopic[q.topic].correct++;
    }

    const total = payload.qids.length;
    const percent = total ? Math.round((correct / total) * 1000) / 10 : 0;
    return {
        correct,
        total,
        answered,
        percent,
        passed: percent >= exam.passPercent,
        passPercent: exam.passPercent,
        byTopic,
    };
}

/**
 * Topic breakdown from stored answers only (answered questions).
 * Used for results saved before the topic-breakdown column existed.
 */
export function topicBreakdownFromAnswers(examId, aid, answers = {}, secret = getExamSecret()) {
    const exam = EXAMS[examId];
    if (!exam) return {};
    const byId = new Map(exam.questions.map((q) => [q.id, q]));
    const byTopic = {};
    for (const [qid, chosen] of Object.entries(answers)) {
        const q = byId.get(Number(qid));
        if (!q) continue;
        byTopic[q.topic] ??= { correct: 0, total: 0 };
        byTopic[q.topic].total++;
        if (String(chosen) === optionId(secret, aid, q.id, 0)) byTopic[q.topic].correct++;
    }
    return byTopic;
}

export function examByTitle(title) {
    return Object.values(EXAMS).find((e) => e.title === title) || null;
}

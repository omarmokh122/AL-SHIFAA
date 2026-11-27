// Run: cd backend && npm test   (node --test, no extra dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";

import { BLS_LEVEL_0 } from "./blsLevel0.js";
import {
    startAttempt,
    verifyToken,
    gradeAttempt,
    signToken,
    examSummary,
    topicBreakdownFromAnswers,
    QUESTIONS_PER_ATTEMPT,
    GRACE_SECONDS,
} from "./examEngine.js";

const secret = Buffer.from("test-secret");
const medic = { id: "123", name: "مسعف تجريبي", branch: "بعلبك" };
const decode = (t) => JSON.parse(Buffer.from(t.split(".")[0], "base64url").toString("utf8"));

// The browser only sees option text + opaque ids; recover the correct id from the bank (test-only).
function correctIdOf(attempt, q) {
    const src = BLS_LEVEL_0.questions.find((x) => x.id === q.id);
    return q.options.find((o) => o.text === src.correct).id;
}

test("question bank is well-formed", () => {
    const ids = new Set();
    for (const q of BLS_LEVEL_0.questions) {
        assert.ok(!ids.has(q.id), `duplicate id ${q.id}`);
        ids.add(q.id);
        assert.equal(q.wrong.length, 3, `question ${q.id} needs 3 distractors`);
        const all = [q.correct, ...q.wrong];
        assert.equal(new Set(all).size, 4, `question ${q.id} has duplicate options`);
        assert.ok(q.q.trim() && q.topic.trim());
    }
    assert.ok(BLS_LEVEL_0.questions.length >= QUESTIONS_PER_ATTEMPT);
    assert.equal(BLS_LEVEL_0.secondsPerQuestion, 15);
});

test("attempt serves N unique questions without leaking answers", () => {
    const a = startAttempt({ medic, secret, now: 1_000 });
    assert.equal(a.questions.length, QUESTIONS_PER_ATTEMPT);
    assert.equal(new Set(a.questions.map((q) => q.id)).size, QUESTIONS_PER_ATTEMPT);
    assert.equal(a.deadline - a.startedAt, QUESTIONS_PER_ATTEMPT * 15 * 1000); // 40 × 15 s = 10 min

    const json = JSON.stringify(a);
    assert.ok(!json.includes('"correct"'), "response must not contain the correct field");
    for (const q of a.questions) {
        assert.equal(q.options.length, 4);
        for (const o of q.options) assert.ok(typeof o.id === "string" && o.id.length >= 8, "ids must be opaque");
    }
    // Token payload is readable base64 — it must not carry answers either
    const payload = decode(a.token);
    assert.deepEqual(Object.keys(payload).sort(), ["aid", "branch", "deadline", "exam", "mid", "name", "qids", "startedAt"]);
});

test("option ids differ between attempts (no reusable answer key)", () => {
    const a = startAttempt({ medic, secret });
    const b = startAttempt({ medic, secret });
    const q = BLS_LEVEL_0.questions[0];
    const idIn = (att) => att.questions.find((x) => x.id === q.id)?.options.find((o) => o.text === q.correct)?.id;
    const ia = idIn(a), ib = idIn(b);
    if (ia && ib) assert.notEqual(ia, ib);
});

test("grading: all correct, all wrong, unanswered", () => {
    const a = startAttempt({ medic, secret });
    const { payload } = verifyToken(a.token, { secret, now: a.startedAt });

    const allRight = Object.fromEntries(a.questions.map((q) => [q.id, correctIdOf(a, q)]));
    const r1 = gradeAttempt(payload, allRight, secret);
    assert.equal(r1.correct, QUESTIONS_PER_ATTEMPT);
    assert.equal(r1.percent, 100);
    assert.equal(r1.passed, true);

    const allWrong = Object.fromEntries(
        a.questions.map((q) => [q.id, q.options.find((o) => o.id !== correctIdOf(a, q)).id]),
    );
    const r2 = gradeAttempt(payload, allWrong, secret);
    assert.equal(r2.correct, 0);
    assert.equal(r2.passed, false);
    assert.equal(r2.answered, QUESTIONS_PER_ATTEMPT);

    const r3 = gradeAttempt(payload, {}, secret);
    assert.equal(r3.correct, 0);
    assert.equal(r3.answered, 0);
});

test("grading: pass mark boundary is 70%", () => {
    const a = startAttempt({ medic, secret });
    const { payload } = verifyToken(a.token, { secret, now: a.startedAt });
    const answers = (n) =>
        Object.fromEntries(a.questions.slice(0, n).map((q) => [q.id, correctIdOf(a, q)]));
    assert.equal(gradeAttempt(payload, answers(28), secret).passed, true); // 28/40 = 70%
    assert.equal(gradeAttempt(payload, answers(27), secret).passed, false); // 67.5%
});

test("grading ignores questions that were not in the attempt", () => {
    const a = startAttempt({ medic, secret });
    const { payload } = verifyToken(a.token, { secret, now: a.startedAt });
    const outside = BLS_LEVEL_0.questions.find((q) => !payload.qids.includes(q.id));
    const r = gradeAttempt(payload, { [outside.id]: "anything" }, secret);
    assert.equal(r.answered, 0);
});

test("token: tampering, wrong secret, and deadline are enforced", () => {
    const a = startAttempt({ medic, secret, now: 0 });

    // Edited payload (e.g. extended deadline) fails the signature
    const p = decode(a.token);
    const forged = Buffer.from(JSON.stringify({ ...p, deadline: p.deadline + 3_600_000 })).toString("base64url");
    assert.equal(verifyToken(`${forged}.${a.token.split(".")[1]}`, { secret, now: 0 }).ok, false);

    assert.equal(verifyToken(a.token, { secret: Buffer.from("other"), now: 0 }).ok, false);
    assert.equal(verifyToken("garbage", { secret }).ok, false);

    // Within 30 min + grace → ok; after → expired
    assert.equal(verifyToken(a.token, { secret, now: a.deadline + GRACE_SECONDS * 1000 }).ok, true);
    const late = verifyToken(a.token, { secret, now: a.deadline + GRACE_SECONDS * 1000 + 1 });
    assert.equal(late.ok, false);
    assert.equal(late.reason, "expired");
});

test("signToken/verifyToken round-trip", () => {
    const t = signToken({ aid: "x", deadline: Date.now() + 1000 }, secret);
    assert.equal(verifyToken(t, { secret }).payload.aid, "x");
});

test("exam summary: 15 s per question, 10-minute total for 40 questions", () => {
    const sum = examSummary(BLS_LEVEL_0);
    assert.equal(sum.secondsPerQuestion, 15);
    assert.equal(sum.questionCount, 40);
    assert.equal(sum.durationSeconds, 600);
});

test("each attempt gets a different question draw and order", () => {
    const orders = new Set();
    for (let i = 0; i < 20; i++) orders.add(startAttempt({ medic, secret }).questions.map((q) => q.id).join(","));
    assert.equal(orders.size, 20, "20 attempts should give 20 different question orders");

    // Option order changes too
    const q0 = BLS_LEVEL_0.questions[0];
    const positions = new Set();
    for (let i = 0; i < 40; i++) {
        const q = startAttempt({ medic, secret }).questions.find((x) => x.id === q0.id);
        if (q) positions.add(q.options.findIndex((o) => o.text === q0.correct));
    }
    assert.ok(positions.size > 1, "correct option should not always sit in the same position");
});

test("topic breakdown can be rebuilt from stored answers", () => {
    const a = startAttempt({ medic, secret });
    const { payload } = verifyToken(a.token, { secret, now: a.startedAt });
    const answers = Object.fromEntries(a.questions.map((q) => [q.id, correctIdOf(a, q)]));
    const live = gradeAttempt(payload, answers, secret).byTopic;
    const rebuilt = topicBreakdownFromAnswers(BLS_LEVEL_0.id, payload.aid, answers, secret);
    assert.deepEqual(rebuilt, live);
});

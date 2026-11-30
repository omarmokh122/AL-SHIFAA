import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { HandHeart, Accessibility, Footprints, BedSingle, Bed, Wind, PersonStanding, CircleCheck, Plus, Send, LoaderCircle, TriangleAlert } from "lucide-react";
import api from "../api";
import PublicFormShell from "../components/PublicFormShell";

/**
 * Public form (shared link) — record a loan of a borrowable asset.
 * URL: /loan-form?branch=بعلبك
 * Saves through POST /assets exactly like the Borrowed Assets page
 * (type "اعاره للاصول المعاره", date in الفئة, recipient in الوصف, phone in رقم_السيارة).
 * الحالة is left empty (= معار); the admin page sets "مرتجع" on return.
 */

const BRANCHES = ["البقاع الأوسط", "بعلبك"];
const LOAN_TYPE = "اعاره للاصول المعاره";
const ITEMS = [
    { name: "كراسي معاقين", icon: Accessibility },
    { name: "ووكر متحرك", icon: Footprints },
    { name: "فرشات هوا", icon: BedSingle },
    { name: "تخوت مرضى", icon: Bed },
    { name: "جهاز أوكسجين", icon: Wind },
    { name: "عكازات", icon: PersonStanding },
];
// Same defaults as pages/BorrowedAssets.jsx when a branch has no Inventory row
const DEFAULT_STOCK = { "كراسي معاقين": 15, "ووكر متحرك": 10, "فرشات هوا": 5, "تخوت مرضى": 5, "جهاز أوكسجين": 10, "عكازات": 30 };

const today = () => new Date().toISOString().slice(0, 10);
const emptyLoan = () => ({ اسم_الأصل: "", لمن: "", رقم_الهاتف: "", الموقع: "", التاريخ: today(), الكمية: "1", ملاحظات: "" });

/** Available = branch stock − quantities currently lent (not returned) in that branch */
async function fetchAvailability(branch) {
    const [inv, assets] = await Promise.all([api.get("/inventory"), api.get("/assets")]);
    const row = (inv.data.data || []).find((r) => r[0] === branch);
    const stock = row
        ? Object.fromEntries(ITEMS.map((it, i) => [it.name, parseInt(row[i + 1]) || 0]))
        : { ...DEFAULT_STOCK };
    const lent = {};
    for (const a of assets.data.data || []) {
        if (a[2] !== LOAN_TYPE || a[1] !== branch || a[7] === "مرتجع") continue;
        lent[a[4]] = (lent[a[4]] || 0) + (parseInt(a[6]) || 0);
    }
    return Object.fromEntries(ITEMS.map((it) => [it.name, Math.max(0, (stock[it.name] || 0) - (lent[it.name] || 0))]));
}

export default function LoanForm() {
    const [params] = useSearchParams();
    const branchParam = BRANCHES.includes(params.get("branch")) ? params.get("branch") : "";

    const [branch, setBranch] = useState(branchParam);
    const [loan, setLoan] = useState(emptyLoan);
    const [handedBy, setHandedBy] = useState("");
    const [website, setWebsite] = useState(""); // honeypot
    const [available, setAvailable] = useState(null); // { name: count } | null while loading
    const [loadError, setLoadError] = useState(false);
    const [attempted, setAttempted] = useState(false); // show errors live after first submit
    const [staleQty, setStaleQty] = useState(""); // set when the pre-save re-check finds less stock
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(null);

    useEffect(() => {
        if (!branch) return;
        let alive = true;
        fetchAvailability(branch)
            .then((a) => { if (alive) { setAvailable(a); setLoadError(false); } })
            .catch(() => { if (alive) setLoadError(true); });
        return () => { alive = false; };
    }, [branch]);

    const set = (k) => (e) => { if (k === "الكمية") setStaleQty(""); setLoan({ ...loan, [k]: e.target.value }); };
    const avail = available && loan.اسم_الأصل ? available[loan.اسم_الأصل] : null;

    function computeErrors() {
        const e = {};
        if (!branch) e.branch = "اختر الفرع";
        if (!loan.اسم_الأصل) e.item = "اختر الجهاز المطلوب";
        if (!loan.لمن.trim()) e.who = "اكتب اسم المستفيد";
        const phone = loan.رقم_الهاتف.replace(/[\s-]/g, "");
        if (!/^\+?\d{7,15}$/.test(phone)) e.phone = "رقم الهاتف غير صحيح";
        if (!loan.الموقع.trim()) e.loc = "اكتب العنوان";
        if (!loan.التاريخ) e.date = "اختر التاريخ";
        const qty = Number(loan.الكمية);
        if (!Number.isInteger(qty) || qty < 1) e.qty = "الكمية يجب أن تكون 1 أو أكثر";
        else if (avail !== null && qty > avail) e.qty = `المتاح حالياً ${avail} فقط`;
        else if (staleQty) e.qty = staleQty;
        return e;
    }
    const errors = attempted ? computeErrors() : {};

    function validate() {
        setAttempted(true);
        return Object.keys(computeErrors()).length === 0;
    }

    async function submit(ev) {
        ev.preventDefault();
        if (website) return; // bot
        if (!validate()) return;
        setSaving(true);
        try {
            // Re-check right before saving: someone else may have just borrowed the last one
            const fresh = await fetchAvailability(branch);
            setAvailable(fresh);
            if (Number(loan.الكمية) > fresh[loan.اسم_الأصل]) {
                setStaleQty(`المتاح حالياً ${fresh[loan.اسم_الأصل]} فقط`);
                return;
            }
            const source = `سُجّلت عبر رابط النموذج${handedBy.trim() ? ` — المسلِّم: ${handedBy.trim()}` : ""}`;
            await api.post("/assets", {
                الفرع: branch,
                نوع_الأصل: LOAN_TYPE,
                الفئة: loan.التاريخ, // date stored in الفئة (same as Borrowed Assets page)
                اسم_الأصل: loan.اسم_الأصل,
                الوصف: loan.لمن.trim(), // recipient stored in الوصف
                الكمية: loan.الكمية,
                الحالة: "", // empty = معار
                رقم_السيارة: loan.رقم_الهاتف.replace(/[\s-]/g, ""), // phone stored in رقم_السيارة
                سنة_الصنع: "",
                الموقع: loan.الموقع.trim(),
                ملاحظات: loan.ملاحظات.trim() ? `${loan.ملاحظات.trim()} — ${source}` : source,
            });
            setSaved({ ...loan });
        } catch {
            alert("تعذر حفظ الإعارة. تحقق من الإنترنت وحاول مرة أخرى.");
        } finally {
            setSaving(false);
        }
    }

    function another() {
        setLoan(emptyLoan());
        setSaved(null);
        setAttempted(false);
        setStaleQty("");
        fetchAvailability(branch).then(setAvailable).catch(() => {});
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    if (saved) {
        return (
            <PublicFormShell icon={HandHeart} title="إعارة معدات طبية" branch={branch}>
                <div className="card success-panel">
                    <span className="success-panel__icon"><CircleCheck size={30} /></span>
                    <h3 style={{ margin: "0 0 4px" }}>تم تسجيل الإعارة في النظام</h3>
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>يرجى إعادة الجهاز عند انتهاء الحاجة إليه.</p>
                    <div className="summary-list">
                        <div><span>الجهاز</span><strong>{saved.اسم_الأصل}</strong></div>
                        <div><span>الكمية</span><strong>{saved.الكمية}</strong></div>
                        <div><span>المستفيد</span><strong>{saved.لمن}</strong></div>
                        <div><span>التاريخ</span><strong dir="ltr">{saved.التاريخ}</strong></div>
                    </div>
                    <button className="btn btn-primary" style={{ width: "100%" }} onClick={another}>
                        <Plus size={18} /> تسجيل إعارة أخرى
                    </button>
                </div>
            </PublicFormShell>
        );
    }

    return (
        <PublicFormShell
            icon={HandHeart}
            title="إعارة معدات طبية"
            subtitle="سجّل استلام جهاز من الأصول المعارة. تُضاف الإعارة مباشرة إلى نظام الشفاء."
            branch={branchParam}
        >
            <form className="card form-stack" onSubmit={submit} noValidate>
                <div className="hp-field" aria-hidden="true">
                    <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
                </div>

                {!branchParam && (
                    <div className="field">
                        <label className="field__label" htmlFor="branch">الفرع<span className="req">*</span></label>
                        <select id="branch" className="select" value={branch} onChange={(e) => { setBranch(e.target.value); setAvailable(null); }}>
                            <option value="">اختر الفرع</option>
                            {BRANCHES.map((b) => <option key={b}>{b}</option>)}
                        </select>
                        {errors.branch && <span className="field__error">{errors.branch}</span>}
                    </div>
                )}

                <div className="field">
                    <span className="field__label">الجهاز المطلوب<span className="req">*</span></span>
                    {loadError && (
                        <span className="field__error" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <TriangleAlert size={14} /> تعذر تحميل الكميات المتاحة. يمكنك المتابعة وسيتم التحقق عند الحفظ.
                        </span>
                    )}
                    <div className="choice-grid" role="radiogroup" aria-label="الجهاز المطلوب">
                        {ITEMS.map((it) => {
                            const Icon = it.icon;
                            const left = available ? available[it.name] : null;
                            const out = left === 0;
                            return (
                                <button
                                    type="button"
                                    key={it.name}
                                    role="radio"
                                    aria-checked={loan.اسم_الأصل === it.name}
                                    disabled={out || !branch}
                                    className={`choice${loan.اسم_الأصل === it.name ? " is-on" : ""}`}
                                    onClick={() => { setStaleQty(""); setLoan({ ...loan, اسم_الأصل: it.name, الكمية: "1" }); }}
                                >
                                    <Icon size={20} aria-hidden="true" />
                                    {it.name}
                                    <span className="choice__meta">
                                        {!branch ? "اختر الفرع أولاً" : left === null ? "…" : out ? "غير متوفر حالياً" : `متاح: ${left}`}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {errors.item && <span className="field__error">{errors.item}</span>}
                </div>

                <div className="form-row-2">
                    <div className="field">
                        <label className="field__label" htmlFor="who">اسم المستفيد (المريض)<span className="req">*</span></label>
                        <input id="who" className="input" value={loan.لمن} onChange={set("لمن")} placeholder="الاسم الثلاثي" />
                        {errors.who && <span className="field__error">{errors.who}</span>}
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor="phone">رقم الهاتف<span className="req">*</span></label>
                        <input id="phone" className="input" type="tel" inputMode="tel" dir="ltr" style={{ textAlign: "right" }} value={loan.رقم_الهاتف} onChange={set("رقم_الهاتف")} placeholder="03 123 456" />
                        {errors.phone && <span className="field__error">{errors.phone}</span>}
                    </div>
                </div>

                <div className="field">
                    <label className="field__label" htmlFor="loc">العنوان بالتفصيل<span className="req">*</span></label>
                    <input id="loc" className="input" value={loan.الموقع} onChange={set("الموقع")} placeholder="البلدة، الحي، أقرب معلم" />
                    <span className="field__hint">لا توجد رموز بريدية في لبنان — العنوان الدقيق ضروري لاسترجاع الجهاز.</span>
                    {errors.loc && <span className="field__error">{errors.loc}</span>}
                </div>

                <div className="form-row-2">
                    <div className="field">
                        <label className="field__label" htmlFor="date">تاريخ الاستلام<span className="req">*</span></label>
                        <input id="date" className="input" type="date" value={loan.التاريخ} onChange={set("التاريخ")} />
                        {errors.date && <span className="field__error">{errors.date}</span>}
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor="qty">الكمية<span className="req">*</span></label>
                        <input id="qty" className="input" type="number" inputMode="numeric" min="1" max={avail ?? undefined} value={loan.الكمية} onChange={set("الكمية")} />
                        {errors.qty && <span className="field__error">{errors.qty}</span>}
                    </div>
                </div>

                <div className="field">
                    <label className="field__label" htmlFor="by">اسم المسعف / المسؤول الذي سلّم الجهاز</label>
                    <input id="by" className="input" value={handedBy} onChange={(e) => setHandedBy(e.target.value)} placeholder="اختياري" />
                </div>

                <div className="field">
                    <label className="field__label" htmlFor="notes">ملاحظات</label>
                    <textarea id="notes" className="textarea" rows={2} value={loan.ملاحظات} onChange={set("ملاحظات")} placeholder="مثال: رقم بديل لأحد الأقارب، سبب الحاجة…" />
                </div>

                <button type="submit" className="btn btn-primary" style={{ height: 46 }} disabled={saving}>
                    {saving ? <><LoaderCircle size={18} className="spin" /> جاري الحفظ…</> : <><Send size={18} /> تسجيل الإعارة</>}
                </button>
            </form>
        </PublicFormShell>
    );
}

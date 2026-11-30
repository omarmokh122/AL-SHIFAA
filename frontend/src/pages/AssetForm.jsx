import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Package, Building2, Ambulance, BriefcaseMedical, CircleCheck, Plus, Send, LoaderCircle } from "lucide-react";
import api from "../api";
import PublicFormShell from "../components/PublicFormShell";

/**
 * Public form (shared link) — record existing fixed assets.
 * URL: /assets-form?branch=البقاع الأوسط
 * Saves through POST /assets with exactly the same fields as the Assets page.
 */

const BRANCHES = ["البقاع الأوسط", "بعلبك"];

// Same option lists as pages/Assets.jsx
const MARKAZ_ASSETS = [
    "مولد كهرباء", "منظومة طاقة شمسية", "بطاريات", "أثاث مكتبي", "مكيف هواء", "ثلاجة", "كمبيوتر",
    "طابعة", "راوتر / شبكة", "خزان مياه", "معدات إسعاف", "أدوات كهربائية", "بيت جاهز", "أخرى",
];
const AMBULANCE_ASSETS = ["سيارة إسعاف"];
const AMBULANCE_CONTENTS = [
    "نقالة", "كرسي مريض", "جهاز أوكسجين", "اسطوانة أوكسجين", "جهاز شفط", "جهاز صدمات (Defibrillator)",
    "جهاز مراقبة", "حقيبة إسعافات أولية", "ضمادات", "قفازات طبية", "كمامات", "أدوية إسعافية",
    "مقص طبي", "جهاز ضغط", "جهاز سكر", "أخرى",
];
const TYPES = [
    { value: "مركز", label: "أصول المركز", icon: Building2, options: MARKAZ_ASSETS },
    { value: "سيارة إسعاف", label: "سيارة إسعاف", icon: Ambulance, options: AMBULANCE_ASSETS },
    { value: "محتويات سيارة إسعاف", label: "محتويات سيارة إسعاف", icon: BriefcaseMedical, options: AMBULANCE_CONTENTS },
];
const CONDITIONS = ["جيد", "متوسط", "يحتاج صيانة", "معطل"];

const emptyItem = { اسم_الأصل: "", الكمية: "1", الحالة: "جيد", الفئة: "", الوصف: "", الموقع: "", رقم_السيارة: "", سنة_الصنع: "", ملاحظات: "" };

export default function AssetForm() {
    const [params] = useSearchParams();
    const branchParam = BRANCHES.includes(params.get("branch")) ? params.get("branch") : "";

    const [branch, setBranch] = useState(branchParam);
    const [recordedBy, setRecordedBy] = useState("");
    const [type, setType] = useState("");
    const [item, setItem] = useState(emptyItem);
    const [website, setWebsite] = useState(""); // honeypot
    const [attempted, setAttempted] = useState(false); // show errors live after first submit
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(null); // last saved summary
    const [count, setCount] = useState(0);

    const typeDef = TYPES.find((t) => t.value === type);
    const needsCar = type === "سيارة إسعاف" || type === "محتويات سيارة إسعاف";
    const set = (k) => (e) => setItem({ ...item, [k]: e.target.value });

    function computeErrors() {
        const e = {};
        if (!branch) e.branch = "اختر الفرع";
        if (!recordedBy.trim()) e.recordedBy = "اكتب اسمك";
        if (!type) e.type = "اختر نوع الأصل";
        if (!item.اسم_الأصل) e.name = "اختر اسم الأصل";
        if (item.اسم_الأصل === "أخرى" && !item.الوصف.trim()) e.desc = "حدد ما هو الأصل";
        const qty = Number(item.الكمية);
        if (!Number.isInteger(qty) || qty < 1 || qty > 10000) e.qty = "الكمية يجب أن تكون عدداً صحيحاً من 1 وما فوق";
        if (needsCar && !item.رقم_السيارة.trim()) e.car = "رقم سيارة الإسعاف مطلوب";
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
            const source = `أُضيف عبر رابط النموذج بواسطة: ${recordedBy.trim()}`;
            await api.post("/assets", {
                الفرع: branch,
                نوع_الأصل: type,
                الفئة: item.الفئة.trim(),
                اسم_الأصل: item.اسم_الأصل,
                الوصف: item.الوصف.trim(),
                الكمية: item.الكمية,
                الحالة: item.الحالة,
                رقم_السيارة: needsCar ? item.رقم_السيارة.trim() : "",
                سنة_الصنع: type === "سيارة إسعاف" ? item.سنة_الصنع.trim() : "",
                الموقع: item.الموقع.trim(),
                ملاحظات: item.ملاحظات.trim() ? `${item.ملاحظات.trim()} — ${source}` : source,
            });
            setSaved({ type: typeDef.label, name: item.اسم_الأصل === "أخرى" ? item.الوصف : item.اسم_الأصل, qty: item.الكمية, car: needsCar ? item.رقم_السيارة : "" });
            setCount((c) => c + 1);
        } catch {
            alert("تعذر حفظ الأصل. تحقق من الإنترنت وحاول مرة أخرى.");
        } finally {
            setSaving(false);
        }
    }

    // Keep branch, name, type (and car number for contents) for fast bulk entry
    function addAnother() {
        setItem({ ...emptyItem, رقم_السيارة: type === "محتويات سيارة إسعاف" ? item.رقم_السيارة : "" });
        setSaved(null);
        setAttempted(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    if (saved) {
        return (
            <PublicFormShell icon={Package} title="تسجيل الأصول الثابتة" branch={branch}>
                <div className="card success-panel">
                    <span className="success-panel__icon"><CircleCheck size={30} /></span>
                    <h3 style={{ margin: "0 0 4px" }}>تمت إضافة الأصل إلى النظام</h3>
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>سجّلت {count} {count === 1 ? "أصلاً" : "أصول"} في هذه الجلسة</p>
                    <div className="summary-list">
                        <div><span>النوع</span><strong>{saved.type}</strong></div>
                        <div><span>الأصل</span><strong>{saved.name}</strong></div>
                        <div><span>الكمية</span><strong>{saved.qty}</strong></div>
                        {saved.car && <div><span>رقم السيارة</span><strong>{saved.car}</strong></div>}
                    </div>
                    <button className="btn btn-primary" style={{ width: "100%" }} onClick={addAnother}>
                        <Plus size={18} /> إضافة أصل آخر
                    </button>
                </div>
            </PublicFormShell>
        );
    }

    return (
        <PublicFormShell
            icon={Package}
            title="تسجيل الأصول الثابتة"
            subtitle="أدخل الأصول الموجودة في المركز أو في سيارات الإسعاف. تُضاف مباشرة إلى نظام الشفاء."
            branch={branchParam}
        >
            <form className="card form-stack" onSubmit={submit} noValidate>
                <div className="hp-field" aria-hidden="true">
                    <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
                </div>

                {!branchParam && (
                    <div className="field">
                        <label className="field__label" htmlFor="branch">الفرع<span className="req">*</span></label>
                        <select id="branch" className="select" value={branch} onChange={(e) => setBranch(e.target.value)}>
                            <option value="">اختر الفرع</option>
                            {BRANCHES.map((b) => <option key={b}>{b}</option>)}
                        </select>
                        {errors.branch && <span className="field__error">{errors.branch}</span>}
                    </div>
                )}

                <div className="field">
                    <label className="field__label" htmlFor="by">اسمك (من يسجّل الأصل)<span className="req">*</span></label>
                    <input id="by" className="input" value={recordedBy} onChange={(e) => setRecordedBy(e.target.value)} placeholder="الاسم الثلاثي" autoComplete="name" />
                    {errors.recordedBy && <span className="field__error">{errors.recordedBy}</span>}
                </div>

                <div className="field">
                    <span className="field__label">نوع الأصل<span className="req">*</span></span>
                    <div className="choice-grid" role="radiogroup" aria-label="نوع الأصل">
                        {TYPES.map((t) => {
                            const Icon = t.icon;
                            return (
                                <button
                                    type="button"
                                    key={t.value}
                                    role="radio"
                                    aria-checked={type === t.value}
                                    className={`choice${type === t.value ? " is-on" : ""}`}
                                    onClick={() => { setType(t.value); setItem({ ...emptyItem, اسم_الأصل: t.options.length === 1 ? t.options[0] : "" }); }}
                                >
                                    <Icon size={20} aria-hidden="true" />
                                    {t.label}
                                </button>
                            );
                        })}
                    </div>
                    {errors.type && <span className="field__error">{errors.type}</span>}
                </div>

                {typeDef && (
                    <>
                        <div className="form-row-2">
                            <div className="field">
                                <label className="field__label" htmlFor="name">اسم الأصل<span className="req">*</span></label>
                                <select id="name" className="select" value={item.اسم_الأصل} onChange={set("اسم_الأصل")}>
                                    <option value="">اختر</option>
                                    {typeDef.options.map((o) => <option key={o}>{o}</option>)}
                                </select>
                                {errors.name && <span className="field__error">{errors.name}</span>}
                            </div>
                            <div className="field">
                                <label className="field__label" htmlFor="qty">الكمية<span className="req">*</span></label>
                                <input id="qty" className="input" type="number" inputMode="numeric" min="1" value={item.الكمية} onChange={set("الكمية")} />
                                {errors.qty && <span className="field__error">{errors.qty}</span>}
                            </div>
                        </div>

                        {needsCar && (
                            <div className="form-row-2">
                                <div className="field">
                                    <label className="field__label" htmlFor="car">رقم سيارة الإسعاف<span className="req">*</span></label>
                                    <input id="car" className="input" value={item.رقم_السيارة} onChange={set("رقم_السيارة")} placeholder="مثال: 3" />
                                    {errors.car && <span className="field__error">{errors.car}</span>}
                                </div>
                                {type === "سيارة إسعاف" && (
                                    <div className="field">
                                        <label className="field__label" htmlFor="year">سنة الصنع</label>
                                        <input id="year" className="input" inputMode="numeric" value={item.سنة_الصنع} onChange={set("سنة_الصنع")} placeholder="مثال: 2015" />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="field">
                            <span className="field__label">الحالة</span>
                            <div className="seg" role="radiogroup" aria-label="حالة الأصل" style={{ flexWrap: "wrap" }}>
                                {CONDITIONS.map((c) => (
                                    <button type="button" key={c} role="radio" aria-checked={item.الحالة === c} className={`seg__btn${item.الحالة === c ? " is-on" : ""}`} onClick={() => setItem({ ...item, الحالة: c })}>
                                        {c}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="field">
                            <label className="field__label" htmlFor="desc">الوصف{item.اسم_الأصل === "أخرى" && <span className="req">*</span>}</label>
                            <input id="desc" className="input" value={item.الوصف} onChange={set("الوصف")} placeholder={item.اسم_الأصل === "أخرى" ? "حدد ما هو الأصل" : "الماركة، الموديل، الحجم…"} />
                            {errors.desc && <span className="field__error">{errors.desc}</span>}
                        </div>

                        <div className="form-row-2">
                            <div className="field">
                                <label className="field__label" htmlFor="cat">الفئة</label>
                                <input id="cat" className="input" value={item.الفئة} onChange={set("الفئة")} placeholder="اختياري" />
                            </div>
                            <div className="field">
                                <label className="field__label" htmlFor="loc">الموقع</label>
                                <input id="loc" className="input" value={item.الموقع} onChange={set("الموقع")} placeholder="مثال: غرفة المعدات" />
                            </div>
                        </div>

                        <div className="field">
                            <label className="field__label" htmlFor="notes">ملاحظات</label>
                            <textarea id="notes" className="textarea" rows={2} value={item.ملاحظات} onChange={set("ملاحظات")} />
                        </div>
                    </>
                )}

                <button type="submit" className="btn btn-primary" style={{ height: 46 }} disabled={saving}>
                    {saving ? <><LoaderCircle size={18} className="spin" /> جاري الحفظ…</> : <><Send size={18} /> حفظ الأصل</>}
                </button>
            </form>
        </PublicFormShell>
    );
}

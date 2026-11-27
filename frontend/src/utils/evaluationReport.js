import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import logoPng from "../assets/main_logo.png";

/**
 * Medic evaluation report (one attempt) → A4 PDF.
 *
 * Rendered as HTML and rasterised with html2canvas, so Arabic shaping and
 * right-to-left order are exactly what the browser shows (jsPDF's own text
 * engine mangles mixed Arabic/number runs).
 */

// Study advice per question-bank topic (BLS Level 0 course sections)
export const TOPIC_ADVICE = {
    "مبادئ الإسعاف": "مراجعة مبادئ الإسعاف الأولي ومسؤوليات المسعف وحدود دوره (الفرق بين المسعف والطبيب)، وقواعد الحماية: حماية النفس والمصاب والمتجمهرين والأغراض الشخصية.",
    "المعدات": "التعرف على معدات مراقبة العلامات الحيوية والأوكسيجن والإحياء (Pulse Oximeter، Airway، Ambu bag، Suction، AED، CPR Mask) ووظيفة كل منها، والتدرب عليها عملياً.",
    "الحمل والنقل": "التدرب العملي على تقنيات الحمل (الجسر النيرلندي والعادي والمحسن، حملة رجل الإطفاء، حملة الملعقة) وعدد المسعفين لكل تقنية، والسحب الاضطراري من السيارة.",
    "علامات الحياة": "حفظ المعدلات الطبيعية (التنفس 12–20، النبض 60–100، الحرارة 36.5–37.5) وأماكن القياس وموانعها، والإجراء الإسعافي لارتفاع وانخفاض الضغط والحرارة.",
    "التسمم": "مراجعة منافذ دخول السموم وإسعاف كل نوع: المواد الحارقة (يمنع التقيؤ)، ملامسة الجلد (ماء جارٍ 15 دقيقة)، الغازات (حماية المسعف أولاً).",
    "اللسعات": "مراجعة إسعاف اللدغات واللسعات: النحلة (إزالة الإبرة بالملقط دون عصر)، العقارب والأفاعي، قنديل البحر، وعضات الحيوانات.",
    "مجرى الهواء والتنفس": "التدرب على سلسلة معالجة الانسداد (السعال، ضربات الظهر، مناورة هايملش)، فتح مجرى الهواء وفحص LLF، استعمال الأمبوباك، واختيار قناع الأوكسيجن المناسب.",
    "الدورة الدموية والنزيف": "مراجعة خطوات إيقاف النزيف (ضغط مباشر 10–15 دقيقة، الرفع، عدم إزالة الأجسام المغروزة)، وإسعاف البتر وبروز الأمعاء والجرح النافث في الصدر.",
    "الإحياء القلبي الرئوي": "التدرب على بروتوكول CPR (30:2، سرعة 100–120 ضغطة/دقيقة، التبديل كل دقيقتين) واستخدام جهاز AED، وبروتوكول الأطفال والرضع.",
    "الوعي والجهاز العصبي": "مراجعة مقياس غلاسكو (3–15: العين واللفظ والحركة)، تقييم AVPU و PPTE، وضعية الأمان الجانبي، وإسعاف الحالة الصدمية.",
    "الكشف على المصاب": "التدرب على الفحص السريع من الرأس إلى القدمين RTA (60–90 ثانية) واختصارات DCAP و BTLS.",
    "الحروق": "مراجعة درجات الحروق الثلاث والإسعاف المناسب لكل درجة، ومعايير النقل إلى المستشفى حسب مساحة الحرق.",
    "الكسور": "مراجعة علامات الكسور وقواعد التثبيت (تثبيت المفصلين، الفحص العصبي والوعائي قبل التثبيت وبعده)، وإسعاف الالتواء RICE.",
    "الأمراض المعدية": "مراجعة سلسلة العدوى وطرق انتقالها، الأوقات الخمسة لنظافة اليدين، ووسائل الحماية والتعقيم بعد نقل المصاب.",
    "إدارة العمليات": "مراجعة مبادئ التدخل قبل الحدث وأثناءه وبعده، مبدأ الفرز (Triage) ودلالة ألوان البطاقات، وأنواع الأمصال واستخداماتها.",
};

export const WEAK_THRESHOLD = 70;

export function rateTopic(percent) {
    if (percent >= 85) return { label: "ممتاز", color: "#2e7d32", bg: "#e8f5e9" };
    if (percent >= 70) return { label: "جيد", color: "#1565c0", bg: "#e3f2fd" };
    if (percent >= 50) return { label: "يحتاج تحسين", color: "#b26a00", bg: "#fff3e0" };
    return { label: "ضعيف", color: "#C22129", bg: "#fdecea" };
}

/** [{ topic, correct, total, percent, rating }] sorted weakest first */
export function topicRows(byTopic = {}) {
    return Object.entries(byTopic)
        .filter(([, v]) => v && v.total > 0)
        .map(([topic, v]) => {
            const percent = Math.round((v.correct / v.total) * 100);
            return { topic, correct: v.correct, total: v.total, percent, rating: rateTopic(percent) };
        })
        .sort((a, b) => a.percent - b.percent || b.total - a.total);
}

const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const fmtDate = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    return isNaN(d) ? esc(iso) : d.toLocaleDateString("en-GB");
};

function buildReportHtml(rec, history) {
    const passed = rec.result === "ناجح";
    const main = passed ? "#2e7d32" : "#C22129";
    const rows = topicRows(rec.byTopic);
    const weak = rows.filter((r) => r.percent < WEAK_THRESHOLD);
    const strong = rows.filter((r) => r.percent >= 85);

    let verdict;
    if (!rows.length) verdict = "لا يتوفر تفصيل حسب المحاور لهذه النتيجة (نتيجة مُدخلة يدوياً أو قديمة).";
    else if (passed && !weak.length) verdict = "أداء جيد في جميع المحاور. يُنصح بالمحافظة على المستوى عبر التدريب العملي الدوري.";
    else if (passed) verdict = "النتيجة ناجحة، مع ضرورة مراجعة المحاور المذكورة أدناه لرفع مستوى الجاهزية الميدانية.";
    else verdict = "النتيجة دون علامة النجاح. يُنصح بإعادة حضور الجلسات التدريبية للمحاور أدناه ثم إعادة الامتحان.";

    const topicTable = rows.length
        ? `<table class="t">
            <thead><tr><th>المحور</th><th style="width:70px">الإجابات</th><th style="width:190px">النسبة</th><th style="width:95px">التقييم</th></tr></thead>
            <tbody>${rows.map((r) => `
              <tr>
                <td>${esc(r.topic)}</td>
                <td dir="ltr" style="text-align:center">${r.correct} / ${r.total}</td>
                <td><div class="bar"><div style="width:${r.percent}%;background:${r.rating.color}"></div></div><span class="pc">${r.percent}%</span></td>
                <td><span class="tag" style="color:${r.rating.color};background:${r.rating.bg}">${r.rating.label}</span></td>
              </tr>`).join("")}
            </tbody></table>`
        : `<p class="muted">—</p>`;

    const weakBlock = weak.length
        ? weak.map((r) => `
            <div class="adv">
              <div class="adv-h"><span>${esc(r.topic)}</span><span dir="ltr">${r.percent}%</span></div>
              <div>${esc(TOPIC_ADVICE[r.topic] || "مراجعة هذا المحور في مادة الدورة مع المدرب.")}</div>
            </div>`).join("")
        : `<div class="ok">✅ لا توجد محاور دون ${WEAK_THRESHOLD}%.</div>`;

    const others = (history || [])
        .filter((h) => h.attemptId !== rec.attemptId)
        .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)))
        .slice(0, 6);
    const historyBlock = others.length
        ? `<h3>محاولات سابقة</h3>
           <table class="t"><thead><tr><th>التاريخ</th><th>العلامة</th><th>النسبة</th><th>النتيجة</th></tr></thead><tbody>
           ${others.map((h) => `<tr><td>${fmtDate(h.submittedAt)}</td><td dir="ltr" style="text-align:center">${h.correct} / ${h.total}</td><td>${h.percent}%</td><td>${esc(h.result)}</td></tr>`).join("")}
           </tbody></table>`
        : "";

    return `
<div class="r">
  <style>
    .r{width:794px;padding:40px 44px;box-sizing:border-box;background:#fff;color:#1f2937;direction:rtl;font-family:Tahoma,Arial,sans-serif;font-size:13px;line-height:1.6}
    .r h3{color:#C22129;font-size:15px;margin:18px 0 8px;border-right:4px solid #C22129;padding-right:8px}
    .hd{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #C22129;padding-bottom:12px}
    .hd img{height:70px}
    .org{font-size:18px;font-weight:bold}
    .sub{color:#666;font-size:12px}
    .title{background:#C22129;color:#fff;text-align:center;font-size:18px;font-weight:bold;padding:10px;border-radius:8px;margin:16px 0}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
    .cell{background:#f7f7f8;border-radius:8px;padding:8px 10px}
    .k{color:#777;font-size:11px}.v{font-weight:bold;font-size:14px}
    .score{display:flex;align-items:center;gap:22px;border:1px solid #eee;border-radius:12px;padding:14px 18px;margin-top:14px}
    .circle{width:118px;height:118px;border-radius:50%;border:8px solid ${main};color:${main};display:flex;flex-direction:column;align-items:center;justify-content:center;flex:0 0 118px}
    .circle b{font-size:30px;line-height:1}
    .badge{display:inline-block;padding:4px 16px;border-radius:16px;font-weight:bold;color:${main};background:${passed ? "#e8f5e9" : "#fdecea"}}
    .t{width:100%;border-collapse:collapse;font-size:12.5px}
    .t th{background:#f3f4f6;text-align:right;padding:7px 8px;border:1px solid #e5e7eb}
    .t td{padding:6px 8px;border:1px solid #e5e7eb;vertical-align:middle}
    .bar{display:inline-block;position:relative;width:120px;height:8px;background:#eee;border-radius:4px;vertical-align:middle;margin-left:6px}
    .bar div{position:absolute;right:0;top:0;height:8px;border-radius:4px}
    .pc{font-size:12px}
    .tag{padding:2px 8px;border-radius:10px;font-weight:bold;font-size:11.5px;white-space:nowrap}
    .adv{border:1px solid #fde2e2;background:#fff8f8;border-radius:8px;padding:8px 10px;margin-bottom:6px}
    .adv-h{display:flex;justify-content:space-between;font-weight:bold;color:#8e1b20;margin-bottom:2px}
    .ok{background:#e8f5e9;color:#2e7d32;border-radius:8px;padding:8px 10px;font-weight:bold}
    .muted{color:#888}
    .notes{background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:8px 10px}
    .sign{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:22px}
    .sign div{border-top:1px solid #999;padding-top:6px;color:#555;font-size:12px}
    .ft{margin-top:18px;text-align:center;color:#999;font-size:10.5px}
  </style>

  <div class="hd">
    <div><div class="org">جمعية الشفاء للخدمات الطبية والإنسانية</div><div class="sub">قسم التدريب وتأهيل المتطوعين</div></div>
    <img src="${logoPng}" alt="">
  </div>

  <div class="title">تقرير تقييم المسعف — ${esc(rec.exam || "BLS Level 0")}</div>

  <div class="grid">
    <div class="cell"><div class="k">اسم المسعف</div><div class="v">${esc(rec.medicName)}</div></div>
    <div class="cell"><div class="k">الفرع</div><div class="v">${esc(rec.branch || "—")}</div></div>
    <div class="cell"><div class="k">تاريخ الامتحان</div><div class="v">${fmtDate(rec.submittedAt)}</div></div>
    <div class="cell"><div class="k">مدة الامتحان</div><div class="v">${rec.durationMin != null ? `${rec.durationMin} دقيقة` : "—"}</div></div>
    <div class="cell"><div class="k">طريقة التسليم</div><div class="v">${esc(rec.submitMode || "—")}</div></div>
    <div class="cell"><div class="k">علامة النجاح</div><div class="v">${rec.passPercent ?? 70}%</div></div>
  </div>

  <div class="score">
    <div class="circle"><b>${rec.percent}%</b><span dir="ltr">${rec.correct} / ${rec.total}</span></div>
    <div>
      <div class="badge">${passed ? "✅ ناجح" : "❌ راسب"}</div>
      <p style="margin:10px 0 0">${esc(verdict)}</p>
    </div>
  </div>

  <h3>الأداء حسب المحاور</h3>
  ${rows.length && String(rec.submitMode || "").includes("معدّل")
        ? `<p class="notes" style="margin:0 0 8px">⚠️ تم تعديل العلامة يدوياً بعد الامتحان. تفصيل المحاور أدناه مأخوذ من إجابات الامتحان الإلكتروني الأصلية.</p>`
        : ""}
  ${topicTable}

  <h3>محاور تحتاج إلى تحسين وتوصيات</h3>
  ${weakBlock}
  ${strong.length ? `<p style="margin:8px 0 0"><b>نقاط القوة:</b> ${strong.map((s) => esc(s.topic)).join("، ")}</p>` : ""}

  ${rec.notes ? `<h3>ملاحظات المدرب</h3><div class="notes">${esc(rec.notes)}</div>` : ""}

  ${historyBlock}

  <div class="sign"><div>توقيع المدرب</div><div>توقيع مسؤول قسم التدريب</div></div>
  <div class="ft">أُعدّ هذا التقرير آلياً من منصة الشفاء • ${new Date().toLocaleDateString("en-GB")}</div>
</div>`;
}

/**
 * @param rec      one evaluation record from GET /exam/results
 * @param history  all records of the same medic (for the "previous attempts" table)
 */
export async function downloadEvaluationPDF(rec, history = []) {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1";
    host.innerHTML = buildReportHtml(rec, history);
    document.body.appendChild(host);
    try {
        const node = host.firstElementChild;
        await Promise.all([...node.querySelectorAll("img")].map((img) =>
            img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })));

        // Safe page-break points (CSS px): bottoms of sections, table rows and advice boxes
        const top = node.getBoundingClientRect().top;
        const breaks = [...node.querySelectorAll(":scope > *, tr, .adv")]
            .map((el) => el.getBoundingClientRect().bottom - top)
            .sort((x, y) => x - y);

        const canvas = await html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
        const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
        const pageW = 210;
        const pageH = 297;
        const marginTop = 10; // mm, pages after the first
        const pxPerMm = canvas.width / pageW;
        const cssToPx = canvas.height / node.offsetHeight;

        let y = 0;
        let page = 0;
        while (y < canvas.height - 1) {
            const offsetMm = page === 0 ? 0 : marginTop;
            const capacity = Math.floor((pageH - offsetMm) * pxPerMm);
            let end = Math.min(y + capacity, canvas.height);
            if (end < canvas.height) {
                // Cut at the last block boundary that fits; hard cut only if none does
                const fit = breaks.map((b) => Math.round(b * cssToPx)).filter((b) => b > y + 50 && b <= end);
                if (fit.length) end = fit[fit.length - 1];
            }
            const slice = document.createElement("canvas");
            slice.width = canvas.width;
            slice.height = end - y;
            slice.getContext("2d").drawImage(canvas, 0, y, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
            if (page > 0) pdf.addPage();
            pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, offsetMm, pageW, slice.height / pxPerMm);
            y = end;
            page++;
        }

        const safeName = String(rec.medicName || "medic").replace(/[\\/:*?"<>|]/g, "").trim();
        pdf.save(`تقييم_${safeName}_${fmtDate(rec.submittedAt).replace(/\//g, "-")}.pdf`);
    } finally {
        document.body.removeChild(host);
    }
}

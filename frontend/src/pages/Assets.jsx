import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import api from "../api";
import FormLinks from "../components/FormLinks";

/* ===== ASSET OPTIONS ===== */
const MARKAZ_ASSETS = [
    "مولد كهرباء",
    "منظومة طاقة شمسية",
    "بطاريات",
    "أثاث مكتبي",
    "مكيف هواء",
    "ثلاجة",
    "كمبيوتر",
    "طابعة",
    "راوتر / شبكة",
    "خزان مياه",
    "معدات إسعاف",
    "أدوات كهربائية",
    "بيت جاهز",
    "أخرى",
];

const AMBULANCE_ASSETS = ["سيارة إسعاف"];

const AMBULANCE_CONTENTS = [
    "نقالة",
    "كرسي مريض",
    "جهاز أوكسجين",
    "اسطوانة أوكسجين",
    "جهاز شفط",
    "جهاز صدمات (Defibrillator)",
    "جهاز مراقبة",
    "حقيبة إسعافات أولية",
    "ضمادات",
    "قفازات طبية",
    "كمامات",
    "أدوية إسعافية",
    "مقص طبي",
    "جهاز ضغط",
    "جهاز سكر",
    "أخرى",
];

const BORROWED_ASSETS = ["أدوات طبية", "جهاز أوكسجين", "كرسي متحرك", "عكازات", "أخرى"];

export default function Assets() {
    const storedUser = localStorage.getItem("user");

    if (!storedUser) {
        return <Navigate to="/login" replace />;
    }

    const user = JSON.parse(storedUser);
    const [assets, setAssets] = useState([]);
    const [assetType, setAssetType] = useState("");
    const [selectedAmbulance, setSelectedAmbulance] = useState("");
    const [isExpanded, setIsExpanded] = useState(false);

    const [form, setForm] = useState({
        الفرع: user.branch || "",
        نوع_الأصل: "",
        الفئة: "",
        اسم_الأصل: "",
        الوصف: "",
        الكمية: "",
        الحالة: "",
        رقم_السيارة: "",
        سنة_الصنع: "",
        الموقع: "",
        ملاحظات: "",
    });

    useEffect(() => {
        fetchAssets();
    }, []);

    function fetchAssets() {
        api
            .get("/assets")
            .then((res) => setAssets(res.data.data || []))
            .catch((err) => {
                console.error(err);
                alert("خطأ في جلب بيانات الأصول");
            });
    }

    function handleChange(e) {
        setForm({ ...form, [e.target.name]: e.target.value });
    }

    async function submitAsset(e) {
        e.preventDefault();

        if (!assetType || !form.اسم_الأصل) {
            alert("يرجى تعبئة الحقول المطلوبة");
            return;
        }

        try {
            await api.post("/assets", {
                ...form,
                نوع_الأصل: assetType,
            });
            alert("تمت إضافة الأصل بنجاح");
            setForm({
                الفرع: user.branch || "",
                نوع_الأصل: "",
                الفئة: "",
                اسم_الأصل: "",
                الوصف: "",
                الكمية: "",
                الحالة: "",
                رقم_السيارة: "",
                سنة_الصنع: "",
                الموقع: "",
                ملاحظات: "",
            });
            fetchAssets();
        } catch {
            alert("خطأ أثناء إضافة الأصل");
        }
    }

    async function updateQuantity(asset) {
        const newQty = prompt("أدخل الكمية الجديدة:", asset[6]);
        if (newQty === null || newQty === asset[6]) return;

        try {
            await api.put(`/assets/${asset[0]}`, {
                الفرع: asset[1],
                نوع_الأصل: asset[2],
                الفئة: asset[3],
                اسم_الأصل: asset[4],
                الوصف: asset[5],
                الكمية: newQty,
                الحالة: asset[7],
                رقم_السيارة: asset[8],
                سنة_الصنع: asset[9],
                الموقع: asset[10],
                تاريخ_الإضافة: asset[11],
                ملاحظات: asset[13],
            });
            alert("تم تحديث الكمية بنجاح");
            fetchAssets();
        } catch (err) {
            console.error(err);
            alert("خطأ أثناء تحديث الكمية");
        }
    }

    async function deleteAsset(id) {
        if (!window.confirm("هل أنت متأكد من حذف هذا الأصل؟")) return;

        try {
            await api.delete(`/assets/${id}`);
            alert("تم حذف الأصل بنجاح");
            fetchAssets();
        } catch (err) {
            console.error(err);
            alert("خطأ أثناء حذف الأصل");
        }
    }

    const [searchTerm, setSearchTerm] = useState("");
    const [filter, setFilter] = useState("");
    const [filterMonth, setFilterMonth] = useState("");
    const [filterYear, setFilterYear] = useState("");
    const [filterDay, setFilterDay] = useState("");

    const visible = assets.filter((a) => {
        const matchBranch = user.role === "super" ? true : a[1] === user.branch;
        const matchType = filter ? a[2] === filter : true;

        let matchDate = true;
        if (filterMonth || filterYear || filterDay) {
            const d = new Date(a[11]); // Index 11 is Added Date
            const m = filterMonth ? d.getMonth() + 1 === parseInt(filterMonth) : true;
            const y = filterYear ? d.getFullYear() === parseInt(filterYear) : true;

            let dayMatch = true;
            if (filterDay && d && !isNaN(d)) {
                const targetDate = new Date(filterDay);
                dayMatch = d.getFullYear() === targetDate.getFullYear() &&
                    d.getMonth() === targetDate.getMonth() &&
                    d.getDate() === targetDate.getDate();
            }
            matchDate = m && y && dayMatch;
        }

        const searchStr = `${a[4]} ${a[8]} ${a[13]}`.toLowerCase();
        const matchSearch = searchStr.includes(searchTerm.toLowerCase());

        return matchBranch && matchType && matchSearch && matchDate;
    });

    // Separate borrowed assets from main assets
    const borrowedAssets = visible.filter((a) => a[2] === "اعاره للاصول المعاره");
    const regularAssets = visible.filter((a) => a[2] !== "اعاره للاصول المعاره");

    const ambulances = visible.filter((a) => a[2] === "سيارة إسعاف");

    const ambulanceInventory = visible.filter(
        (a) =>
            a[2] === "محتويات سيارة إسعاف" &&
            a[8] === selectedAmbulance
    );

    /* ===== OPTIONS BASED ON TYPE ===== */
    let assetNameOptions = [];
    if (assetType === "مركز") assetNameOptions = MARKAZ_ASSETS;
    if (assetType === "سيارة إسعاف") assetNameOptions = AMBULANCE_ASSETS;
    if (assetType === "محتويات سيارة إسعاف")
        assetNameOptions = AMBULANCE_CONTENTS;
    if (assetType === "اعاره للاصول المعاره")
        assetNameOptions = BORROWED_ASSETS;

    return (
        <div dir="rtl" style={container}>

            {/* ===== TITLE & DESCRIPTION ===== */}
            <h2 style={title}>إدارة الأصول</h2>
            <p style={description}>
                يتيح هذا القسم توثيق وإدارة جميع الأصول التابعة للمراكز
                وسيارات الإسعاف، بما يشمل المعدات، التجهيزات، والمحتويات
                التشغيلية. يساعد هذا السجل الإدارة على متابعة حالة الأصول
                وكمياتها ومواقعها بشكل منظم ودقيق.
            </p>

            <FormLinks
                path="/assets-form"
                title="رابط نموذج تسجيل الأصول الثابتة"
                hint="أرسل الرابط لمسؤول الجرد أو المسعفين لتسجيل أصول المركز وسيارات الإسعاف. تُضاف مباشرة إلى سجل الأصول."
            />

            {/* ===== ADD ASSET ===== */}
            <section style={section}>
                <h4 style={sectionTitle}>إضافة أصل جديد</h4>

                <div style={formBox}>
                    <select
                        value={assetType}
                        onChange={(e) => {
                            setAssetType(e.target.value);
                            setForm({ ...form, اسم_الأصل: "", رقم_السيارة: "" });
                        }}
                        style={select}
                        required
                    >
                        <option value="">اختر نوع الإضافة</option>
                        <option value="مركز">أصول المركز</option>
                        <option value="سيارة إسعاف">سيارة إسعاف</option>
                        <option value="محتويات سيارة إسعاف">محتويات سيارة إسعاف</option>
                    </select>

                    {assetType && (
                        <form onSubmit={submitAsset}>
                            <div style={formGrid} className="form-grid-mobile">
                                {user.role === "super" ? (
                                    <select name="الفرع" value={form.الفرع} onChange={handleChange} required style={inputStyle}>
                                        <option value="">اختر الفرع</option>
                                        <option value="البقاع الأوسط">البقاع الأوسط</option>
                                        <option value="بعلبك">بعلبك</option>
                                    </select>
                                ) : (
                                    <input name="الفرع" value={user.branch} readOnly style={{ ...inputStyle, background: '#f5f5f5' }} />
                                )}
                                <select
                                    name="اسم_الأصل"
                                    value={form.اسم_الأصل}
                                    onChange={handleChange}
                                    required
                                    style={inputStyle}
                                >
                                    <option value="">اسم الأصل</option>
                                    {assetNameOptions.map((opt) => (
                                        <option key={opt}>{opt}</option>
                                    ))}
                                </select>

                                {assetType === "اعاره للاصول المعاره" ? (
                                    <>
                                        <input name="الموقع" placeholder="الموقع (أين)" value={form.الموقع} onChange={handleChange} style={inputStyle} required />
                                        <input name="الوصف" placeholder="لمن (المستلم)" value={form.الوصف} onChange={handleChange} style={inputStyle} required />
                                        <input name="الفئة" type="date" placeholder="التاريخ" value={form.الفئة} onChange={handleChange} style={inputStyle} required />
                                    </>
                                ) : (
                                    <>
                                        <input name="الفئة" placeholder="الفئة" value={form.الفئة} onChange={handleChange} style={inputStyle} />
                                        <input name="الوصف" placeholder="الوصف" value={form.الوصف} onChange={handleChange} style={inputStyle} />
                                        <input name="الموقع" placeholder="الموقع" value={form.الموقع} onChange={handleChange} style={inputStyle} />
                                    </>
                                )}

                                <input name="الكمية" type="number" placeholder="الكمية" value={form.الكمية} onChange={handleChange} style={inputStyle} />
                                <input name="الحالة" placeholder="الحالة" value={form.الحالة} onChange={handleChange} style={inputStyle} />

                                {(assetType === "سيارة إسعاف" ||
                                    assetType === "محتويات سيارة إسعاف") && (
                                        <input
                                            name="رقم_السيارة"
                                            placeholder="رقم سيارة الإسعاف"
                                            value={form.رقم_السيارة}
                                            onChange={handleChange}
                                            required
                                            style={inputStyle}
                                        />
                                    )}

                                {assetType === "سيارة إسعاف" && (
                                    <input
                                        name="سنة_الصنع"
                                        placeholder="سنة الصنع"
                                        value={form.سنة_الصنع}
                                        onChange={handleChange}
                                        style={inputStyle}
                                    />
                                )}

                                <input name="ملاحظات" placeholder="ملاحظات" value={form.ملاحظات} onChange={handleChange} style={inputStyle} />
                            </div>

                            <button type="submit" style={submitBtn}>
                                حفظ الأصل
                            </button>
                        </form>
                    )}
                </div>
            </section>

            {/* ===== ASSETS TABLE ===== */}
            <section style={section}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px', marginBottom: '10px' }}>
                    <h4 style={{ margin: 0 }}>سجل الأصول</h4>
                    <button
                        onClick={() => setIsExpanded(!isExpanded)}
                        style={{ ...reportBtn, background: "#C22129" }}
                    >
                        {isExpanded ? "إخفاء السجل ▲" : "عرض السجل ▼"}
                    </button>
                </div>
                {isExpanded && (
                    <div style={filterBar} className="form-grid-mobile stack-mobile">
                        <input
                            type="text"
                            placeholder="بحث..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={searchBox}
                        />
                        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={filterSelect}>
                            <option value="">كل الأنواع</option>
                            <option value="مركز">أصول المركز</option>
                            <option value="سيارة إسعاف">سيارة إسعاف</option>
                            <option value="محتويات سيارة إسعاف">محتويات سيارة إسعاف</option>
                        </select>
                        <input
                            type="date"
                            value={filterDay}
                            onChange={(e) => setFilterDay(e.target.value)}
                            style={filterSelect}
                        />
                        <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} style={filterSelect}>
                            <option value="">كل الأشهر</option>
                            {Array.from({ length: 12 }, (_, i) => (
                                <option key={i + 1} value={i + 1}>{new Date(2000, i).toLocaleDateString('ar', { month: 'long' })}</option>
                            ))}
                        </select>
                        <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} style={filterSelect}>
                            <option value="">كل السنوات</option>
                            {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(year => (
                                <option key={year} value={year}>{year}</option>
                            ))}
                        </select>
                        <button
                            onClick={() => {
                                setSearchTerm("");
                                setFilter("");
                                setFilterDay("");
                                setFilterMonth("");
                                setFilterYear("");
                            }}
                            style={{ background: "transparent", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: "8px" }}
                            title="إلغاء الفلاتر"
                        >
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="#C22129" xmlns="http://www.w3.org/2000/svg"><path d="M3 4a1 1 0 0 1 1-1h16a1 1 0 0 1 .77 1.64l-6.27 7.53V19a1 1 0 0 1-1.45.89l-4-2A1 1 0 0 1 9 17v-3.83L3.23 5.64A1 1 0 0 1 3 5V4z"/></svg>
                        </button>
                    </div>
                )}

                {isExpanded && (
                    <div className="table-container">
                        <table style={table}>
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>الفرع</th>
                                    <th>نوع الأصل</th>
                                    <th>اسم الأصل</th>
                                    <th>الكمية</th>
                                    <th>الحالة</th>
                                    <th>رقم السيارة</th>
                                    <th>الموقع</th>
                                    <th>ملاحظات</th>
                                    <th>إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {regularAssets.map((a, i) => (
                                    <tr key={i}>
                                        <td>{i + 1}</td>
                                        <td>{a[1]}</td>
                                        <td>{a[2]}</td>
                                        <td>{a[4]}</td>
                                        <td>{a[6]}</td>
                                        <td>{a[7]}</td>
                                        <td>{a[8]}</td>
                                        <td>{a[10]}</td>
                                        <td>{a[13]}</td>
                                        <td>
                                            <div style={{ display: "flex", gap: "10px", justifyContent: 'center' }}>
                                                <button
                                                    onClick={() => updateQuantity(a)}
                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px' }}
                                                    title="تعديل الكمية"
                                                >
                                                    🔢
                                                </button>
                                                <button
                                                    onClick={() => deleteAsset(a[0])}
                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: '#dc3545', fontWeight: 'bold' }}
                                                    title="حذف"
                                                >
                                                    ❌
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* ===== BORROWED ASSETS NAVIGATION ===== */}
            <section style={section}>
                <button
                    onClick={() => window.location.href = "/borrowed-assets"}
                    style={navigateButton}
                >
                    الأصول المعارة
                </button>
            </section>

            {/* ===== AMBULANCE INVENTORY ===== */}
            <section style={section}>
                <h4 style={sectionTitle}>محتويات سيارات الإسعاف</h4>

                <select
                    value={selectedAmbulance}
                    onChange={(e) => setSelectedAmbulance(e.target.value)}
                    style={selectWide}
                >
                    <option value="">اختر سيارة إسعاف</option>
                    {ambulances.map((a, i) => (
                        <option key={i} value={a[8]}>
                            سيارة رقم {a[8]}
                        </option>
                    ))}
                </select>

                {selectedAmbulance && (
                    <table style={table}>
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>اسم المعدّة</th>
                                <th>الكمية</th>
                                <th>الحالة</th>
                                <th>ملاحظات</th>
                            </tr>
                        </thead>
                        <tbody>
                            {ambulanceInventory.length === 0 ? (
                                <tr>
                                    <td colSpan="5" style={{ textAlign: "center" }}>
                                        لا توجد محتويات لهذه السيارة
                                    </td>
                                </tr>
                            ) : (
                                ambulanceInventory.map((a, i) => (
                                    <tr key={i}>
                                        <td>{i + 1}</td>
                                        <td>{a[4]}</td>
                                        <td>{a[6]}</td>
                                        <td>{a[7]}</td>
                                        <td>{a[13]}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    );
}

/* ===== STYLES ===== */
const container = {
    padding: "24px",
    width: "100%",
};

const title = {
    marginBottom: "6px",
};

const description = {
    width: "100%",
    color: "#555",
    lineHeight: "1.7",
    marginBottom: "26px",
};

const section = {
    marginBottom: "34px",
};

const sectionTitle = {
    marginBottom: "12px",
};

const formBox = {
    background: "#fff",
    border: "1px solid #ddd",
    borderRadius: "10px",
    padding: "18px",
    width: "100%",
    maxWidth: "100%", // Expanded to allow inputs to be side-by-side
};

const formGrid = {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", // Slightly smaller min width for more compact side-by-side
    gap: "12px",
    marginTop: "10px",
};

const inputStyle = {
    padding: "10px",
    border: "1px solid #ddd",
    borderRadius: "6px",
    fontSize: "14px",
    outline: "none",
};

const submitBtn = {
    marginTop: "14px",
    padding: "12px",
    background: "#C22129",
    color: "#fff",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
    gridColumn: "1 / -1",
};

const reportBtn = {
    padding: "8px 16px",
    background: "#007bff",
    color: "#fff",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "bold",
};

const select = {
    width: "180px", // Final minimized width (more compact)
    padding: "10px",
    marginBottom: "10px",
    border: "1px solid #ddd",
    borderRadius: "6px",
};

const selectWide = {
    width: "320px",
    padding: "10px",
    marginBottom: "16px",
};

const table = {
    width: "100%",
    borderCollapse: "collapse",
};

const filterBar = {
    display: "flex",
    gap: "12px",
    marginBottom: "18px",
};

const searchBox = {
    flex: 2,
    padding: "10px",
    border: "1px solid #ddd",
    borderRadius: "6px",
    outline: "none",
};

const filterSelect = {
    flex: 1,
    padding: "10px",
    border: "1px solid #ddd",
    borderRadius: "6px",
    outline: "none",
};

const actionBtn = {
    border: "none",
    borderRadius: "4px",
    padding: "4px 8px",
    cursor: "pointer",
    color: "#fff",
    fontSize: "14px",
};

const navigateButton = {
    width: "100%",
    padding: "20px",
    background: "linear-gradient(135deg, #C22129 0%, #a01820 100%)",
    color: "#fff",
    border: "none",
    borderRadius: "10px",
    cursor: "pointer",
    fontSize: "18px",
    fontWeight: "bold",
    textAlign: "center",
    boxShadow: "0 4px 12px rgba(194, 33, 41, 0.3)",
    transition: "transform 0.2s, box-shadow 0.2s",
};

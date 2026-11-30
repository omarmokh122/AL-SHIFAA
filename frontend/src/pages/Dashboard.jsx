import { useEffect, useState } from "react";
import api from "../api";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  LayoutDashboard, Ambulance, HeartPulse, Banknote, Package, Users,
  SlidersHorizontal, RotateCcw, BarChart3, Table2, ArrowLeftRight,
} from "lucide-react";
import { PageHeader, StatCard, Card } from "../components/ui";

export default function Dashboard() {
  const user = JSON.parse(localStorage.getItem("user"));

  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [day, setDay] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("");

  const [cases, setCases] = useState([]);
  const [financial, setFinancial] = useState([]);
  const [assets, setAssets] = useState([]);
  const [team, setTeam] = useState([]);
  const [donations, setDonations] = useState([]);
  const [showUSD, setShowUSD] = useState(false);
  const [chartView, setChartView] = useState("chart"); // chart | table

  /* ================= FETCH ALL ================= */
  useEffect(() => {
    api.get("/cases").then(res => setCases(res.data.data || []));
    api.get("/financial").then(res => setFinancial(res.data.data || []));
    api.get("/assets").then(res => setAssets(res.data.data || []));
    api.get("/medical-team").then(res => setTeam(res.data.data || []));
    api.get("/donations").then(res => setDonations(res.data.data || []));
  }, []);

  /* ================= FILTER HELPERS ================= */
  function filterByDateAndBranch(rows, dateIndex, branchIndex, monthIndex = null) {
    const monthsNames = [
      "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
      "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"
    ];

    return rows.filter(r => {
      const date = new Date(r[dateIndex]);

      let matchDay = true;
      if (day) {
        const targetDate = new Date(day);
        matchDay = date.getFullYear() === targetDate.getFullYear() &&
          date.getMonth() === targetDate.getMonth() &&
          date.getDate() === targetDate.getDate();
      }

      let matchMonth = true;
      if (month) {
        if (monthIndex !== null && r[monthIndex]) {
          matchMonth = r[monthIndex] === monthsNames[Number(month) - 1];
        } else {
          matchMonth = date.getMonth() + 1 === Number(month);
        }
      }

      const matchYear = year ? date.getFullYear() === Number(year) : true;

      let matchBranch = true;
      if (user.role === "super") {
        matchBranch = selectedBranch ? (r[branchIndex] || "").includes(selectedBranch) : true;
      } else {
        matchBranch = (r[branchIndex] || "").includes(user.branch);
      }

      return matchDay && matchMonth && matchYear && matchBranch;
    });
  }

  /* ================= CALCULATIONS ================= */
  // Reverse arrays to show newest data first (since Google Sheets appends to bottom)
  const sortedCases = [...cases].reverse();
  const sortedDonations = [...donations].reverse();

  const filteredCases = filterByDateAndBranch(sortedCases, 1, 4, 2); // Branch is index 4 for cases, Month is 2
  const filteredDonations = filterByDateAndBranch(sortedDonations, 1, 2);

  const parseAmount = (val) => {
    if (!val) return 0;
    const num = parseFloat(String(val).replace(/,/g, ""));
    return isNaN(num) ? 0 : num;
  };

  let totalLBP = 0;
  let totalUSD = 0;
  let totalCashCount = 0;

  filteredDonations.forEach(r => {
    // r[4] is Type (نقدي means Cash)
    if (r[4] === "نقدي") {
      totalCashCount++;
      const val = parseAmount(r[6]); // Amount at index 6
      const cur = (r[7] || "").toUpperCase(); // Currency at index 7
      if (cur === "USD" || cur === "$") totalUSD += val;
      else totalLBP += val;
    }
  });

  // Total patients
  const totalPatients = filteredCases.reduce((sum, c) => sum + (parseInt(c[6]) || 1), 0);

  const filteredAssets = assets.filter(a => {
    if (user.role === "super") {
      return selectedBranch ? (a[1] || "").includes(selectedBranch) : true;
    }
    return (a[1] || "").includes(user.branch);
  });

  const filteredTeam = team.filter(t => {
    if (user.role === "super") {
      return selectedBranch ? (t[2] || "").includes(selectedBranch) : true; // Branch is at index 2 now
    }
    return (t[2] || "").includes(user.branch);
  });

  /* ================= DATA FOR CHART ================= */
  const monthsNames = [
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
  ];

  const chartData = monthsNames.map((name, index) => {
    const arabicName = [
      "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
      "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"
    ][index];

    const count = cases.filter(c => {
      const d = new Date(c[1]);
      let matchDay = true;
      if (day) {
        const targetDate = new Date(day);
        matchDay = d.getFullYear() === targetDate.getFullYear() &&
          d.getMonth() === targetDate.getMonth() &&
          d.getDate() === targetDate.getDate();
      }
      const matchYear = year ? d.getFullYear() === Number(year) : true;

      let matchBranch = true;
      if (user.role === "super") {
        matchBranch = selectedBranch ? (c[4] || "").includes(selectedBranch) : true;
      } else {
        matchBranch = (c[4] || "").includes(user.branch);
      }

      return c[2] === arabicName && matchDay && matchYear && matchBranch;
    }).length;
    return { name, cases: count };
  });

  /* ================= UI ================= */
  const filtersActive = Boolean(day || month || year || selectedBranch);
  const maxCases = Math.max(0, ...chartData.map((d) => d.cases));
  const scopeText = [
    year ? `سنة ${year}` : "كل السنوات",
    user.role === "super" ? (selectedBranch || "كل الفروع") : user.branch,
  ].join(" • ");

  const donationsValue = showUSD
    ? `$${(totalUSD + (totalLBP / 89500)).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
    : `${(totalLBP + (totalUSD * 89500)).toLocaleString()} ل.ل`;

  return (
    <div className="page" dir="rtl">
      <PageHeader
        icon={LayoutDashboard}
        title="لوحة التحكم"
        description="ملخص سريع لأداء الجمعية: الحالات الطبية، التبرعات، الأصول والفريق الطبي حسب الفترة والفرع."
      />

      {/* ===== FILTERS ===== */}
      <div className="toolbar" role="group" aria-label="تصفية البيانات">
        <span className="toolbar__label"><SlidersHorizontal size={15} aria-hidden="true" /> تصفية</span>

        <input
          type="date"
          className="input input--sm"
          value={day}
          onChange={e => setDay(e.target.value)}
          aria-label="اليوم"
        />

        <select className="select select--sm" value={month} onChange={e => setMonth(e.target.value)} aria-label="الشهر">
          <option value="">كل الأشهر</option>
          {monthsNames.map((m, i) => (
            <option key={i} value={i + 1}>{m}</option>
          ))}
        </select>

        <select className="select select--sm" value={year} onChange={e => setYear(e.target.value)} aria-label="السنة">
          <option value="">كل السنوات</option>
          {[2024, 2025, 2026, 2027].map(y => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>

        {user.role === "super" && (
          <select
            className="select select--sm"
            value={selectedBranch}
            onChange={e => setSelectedBranch(e.target.value)}
            aria-label="الفرع"
          >
            <option value="">كل الفروع</option>
            <option value="البقاع الأوسط">البقاع الأوسط</option>
            <option value="بعلبك">بعلبك</option>
          </select>
        )}

        {filtersActive && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => { setDay(""); setMonth(""); setYear(""); setSelectedBranch(""); }}
          >
            <RotateCcw size={15} aria-hidden="true" /> إلغاء الفلاتر
          </button>
        )}
      </div>

      {/* ===== SUMMARY CARDS ===== */}
      <div className="stat-grid">
        <StatCard icon={Ambulance} tone="brand" label="الحالات الطبية" value={filteredCases.length.toLocaleString()} />
        <StatCard icon={HeartPulse} tone="brand" label="عدد المصابين" value={totalPatients.toLocaleString()} />
        <StatCard
          icon={Banknote}
          tone="success"
          label="التبرعات النقدية"
          value={donationsValue}
          hint={<><ArrowLeftRight size={12} aria-hidden="true" /> اضغط للتحويل إلى {showUSD ? "الليرة" : "الدولار"}</>}
          onClick={() => setShowUSD(!showUSD)}
          title="تبديل العملة"
        />
        <StatCard icon={Package} tone="info" label="الأصول" value={filteredAssets.length.toLocaleString()} />
        <StatCard icon={Users} tone="warning" label="الفريق الطبي" value={filteredTeam.length.toLocaleString()} />
      </div>

      {/* ===== CHART SECTION ===== */}
      <Card
        title="الحالات الطبية خلال العام"
        subtitle={scopeText}
        actions={
          <div className="seg" role="tablist" aria-label="طريقة العرض">
            <button type="button" role="tab" aria-selected={chartView === "chart"} className={`seg__btn${chartView === "chart" ? " is-on" : ""}`} onClick={() => setChartView("chart")}>
              <BarChart3 size={15} aria-hidden="true" /> مخطط
            </button>
            <button type="button" role="tab" aria-selected={chartView === "table"} className={`seg__btn${chartView === "table" ? " is-on" : ""}`} onClick={() => setChartView("table")}>
              <Table2 size={15} aria-hidden="true" /> جدول
            </button>
          </div>
        }
      >
        {chartView === "chart" ? (
          <div style={{ width: "100%", height: 320 }} dir="ltr">
            <ResponsiveContainer>
              <BarChart data={chartData} margin={{ left: 4, right: 4, top: 8, bottom: 0 }}>
                <CartesianGrid stroke="var(--hairline)" vertical={false} />
                {/* RTL reading order: January on the right */}
                <XAxis
                  dataKey="name"
                  reversed
                  tickLine={false}
                  axisLine={{ stroke: "var(--hairline-strong)" }}
                  tick={{ fill: "var(--muted)", fontSize: 12 }}
                  interval={0}
                />
                <YAxis
                  orientation="right"
                  allowDecimals={false}
                  width={36}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "var(--muted)", fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--brand-50)" }}
                  content={<ChartTooltip />}
                />
                <Bar dataKey="cases" name="عدد الحالات" fill="var(--brand-600)" maxBarSize={24} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>الشهر</th><th>عدد الحالات</th></tr>
              </thead>
              <tbody>
                {chartData.map((d) => (
                  <tr key={d.name}>
                    <td>{d.name}</td>
                    <td style={{ fontWeight: d.cases === maxCases && maxCases > 0 ? 700 : 400 }}>{d.cases}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ================= CHART TOOLTIP ================= */
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip" dir="rtl">
      <div className="chart-tooltip__label">{label}</div>
      <div className="chart-tooltip__row">
        <span className="chart-tooltip__swatch" aria-hidden="true" />
        عدد الحالات: <strong>{payload[0].value}</strong>
      </div>
    </div>
  );
}

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import multer from "multer";

dotenv.config();

// Google Sheets
import {
  getDonationsReceived,
  addDonationReceived,
  getDonationsSpent,
  addDonationSpent,
  getCases,
  addCase,
  updateCase,
  deleteCase,
  getFinancialData,
  updateFinancialRecord,
  getAssets,
  addAsset,
  updateAsset,
  deleteAsset,
  getMedicalTeam,
  addMedicalTeamMember,
  updateMedicalTeamMember,
  getInventory,
  updateBranchInventory,
  deleteDonation,
  updateDonation,
  getAttendance,
  addAttendanceRecord,
  getSchedule,
  updateSchedule,
  getLogs,
  addLog,
  uploadToDrive,
  deleteFromDrive,
  getEvaluations,
  addEvaluation
} from "./googleSheets.js";
import {
  EXAMS,
  DEFAULT_EXAM_ID,
  QUESTIONS_PER_ATTEMPT,
  startAttempt,
  verifyToken,
  gradeAttempt,
} from "./exams/examEngine.js";

console.log("✅ index.js loaded");

const app = express();
const PORT = process.env.PORT || 5000;
const upload = multer({ storage: multer.memoryStorage() });

// =====================
// Middleware
// =====================
app.use(cors());
app.use(express.json());

// Request logger
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

// =====================
// Test Route
// =====================
app.get("/", (req, res) => {
  res.send("Backend running");
});

// =====================
// MEDICAL TEAM ROUTES
// =====================
app.get("/medical-team", async (req, res) => {
  try {
    const data = await getMedicalTeam();
    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("GET /medical-team error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

app.post("/medical-team", async (req, res) => {
  try {
    const {
      الاسم_الثلاثي,
      الفرع,
      الصفة,
      فئة_الدم,
      تاريخ_الميلاد,
      الوضع_الاجتماعي,
      عدد_الأولاد,
      المستوى_التعليمي,
      بدلة,
      رقم_الهاتف,
      بطاقة,
      رقم_البطاقة,
      image_url,
    } = req.body;

    const row = [
      Date.now(),              // الرقم (0)
      الاسم_الثلاثي,            // الاسم الثلاثي (1)
      الفرع,                    // الفرع (2)
      الصفة,                   // الصفة (3)
      فئة_الدم,
      تاريخ_الميلاد,
      الوضع_الاجتماعي,
      عدد_الأولاد,
      المستوى_التعليمي,
      بدلة,
      رقم_الهاتف,
      بطاقة,
      رقم_البطاقة,
      image_url,
    ];

    await addMedicalTeamMember(row);
    res.json({ success: true });
  } catch (error) {
    console.error("POST /medical-team error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});
app.put("/medical-team/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      الاسم_الثلاثي,
      الفرع,
      الصفة,
      فئة_الدم,
      تاريخ_الميلاد,
      الوضع_الاجتماعي,
      عدد_الأولاد,
      المستوى_التعليمي,
      بدلة,
      رقم_الهاتف,
      بطاقة,
      رقم_البطاقة,
      image_url,
    } = req.body;

    const row = [
      id,                      // الرقم (0)
      الاسم_الثلاثي,            // الاسم الثلاثي (1)
      الفرع,                    // الفرع (2)
      الصفة,                   // الصفة (3)
      فئة_الدم,
      تاريخ_الميلاد,
      الوضع_الاجتماعي,
      عدد_الأولاد,
      المستوى_التعليمي,
      بدلة,
      رقم_الهاتف,
      بطاقة,
      رقم_البطاقة,
      image_url,
    ];

    await updateMedicalTeamMember(id, row);
    res.json({ success: true });
  } catch (error) {
    console.error("PUT /medical-team error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// =====================
// DONATIONS ROUTE
// =====================
// =====================
// DONATIONS ROUTE
// =====================
app.get("/donations", async (req, res) => {
  try {
    const received = await getDonationsReceived();
    const spent = await getDonationsSpent();

    // To avoid breaking frontend which expects one array, we can combine them.
    // However, to distinguish, we can flag them or ensure 'Type' is correct.
    // getDonationsReceived rows likely don't have 'Type' column populated with "Received" unless form does it.
    // Frontend form sends "نقدي" or "عيني" for received, and "صرف" for spent.
    // So combining them is safe if the rows contain the type.
    // The rows from sheets are just arrays of values.
    // A concern: if sheets became empty, how do we know which column is which?
    // We assume strict column mapping.

    // Let's add a small marker if needed, but for now exact same structure is expected.
    const allData = [...received, ...spent];

    // 🔹 NORMALIZATION: Handle mixed data formats
    // Old Format: [..., Type, "", Method, Amount, ...] (Empty col at 5)
    // New Format: [..., Type, Method, Amount, ...] (No empty col)
    // We detect Old Format if index 6 is NOT a number (e.g. Method string or empty) AND index 7 IS a number (Amount).
    // If detected, we remove index 5 to align with New Format.

    const normalizedData = allData.map(row => {
      // Ensure row has enough columns to be potentially old format
      if (!row || row.length < 8) return row;

      const val6 = parseFloat(String(row[6] || "").replace(/,/g, ""));
      const val7 = parseFloat(String(row[7] || "").replace(/,/g, ""));

      // Check if row[6] is NaN (likely text Method) and row[7] is Number (Amount)
      // detailed check: row[6] might be empty string -> NaN. row[7] is amount.
      if (isNaN(val6) && !isNaN(val7)) {
        // Likely Old Format with shift. Remove index 5.
        const newRow = [...row];
        newRow.splice(5, 1); // Remove the empty placeholder
        return newRow;
      }
      return row;
    });

    res.json({
      success: true,
      count: normalizedData.length,
      data: normalizedData,
    });
  } catch (error) {
    console.error("GET /donations error:", error.message);
    res.status(500).json({
      success: false,
      error: `خطأ في جلب التبرعات: ${error.message}`,
    });
  }
});

app.post("/donations", async (req, res) => {
  try {
    const {
      التاريخ,
      الفرع,
      الاسم,
      النوع,
      الطريقة,
      المبلغ,
      العملة,
      تبرع_عيني,
      الكمية,
      كيفية_الصرف,
      جهة_الاستلام,
      ملاحظات
    } = req.body;

    const row = [
      Date.now(),           // ID
      التاريخ,
      الفرع,
      الاسم,
      النوع,
      الطريقة || "",
      المبلغ || 0,
      العملة || "USD",
      تبرع_عيني || "",
      الكمية || 0,
      كيفية_الصرف || "",
      جهة_الاستلام || "",
      ملاحظات || "",
      new Date().toISOString() // CreatedAt
    ];

    if (النوع === "صرف") {
      await addDonationSpent(row);
    } else {
      await addDonationReceived(row);
    }

    res.json({ success: true });
  } catch (error) {
    console.error("POST /donations error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 DELETE /donations/:id?type=...
app.delete("/donations/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.query; // "صرف" or "نقدي"/"عيني" (anything else is received)

    // We need to know which sheet to delete from.
    // The frontend must send the type or we search both (slower).
    // Let's require type for now as it's cleaner.

    await deleteDonation(id, type);
    res.json({ success: true });
  } catch (error) {
    console.error("DELETE /donations error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 🔹 PUT /donations/:id
app.put("/donations/:id", async (req, res) => {
  try {
    const { id } = req.params;
    // We expect the full row object/body similar to POST, 
    // but we need to format it into the array row structure.

    const {
      التاريخ, الفرع, الاسم, النوع, الطريقة, المبلغ, العملة,
      تبرع_عيني, الكمية, كيفية_الصرف, جهة_الاستلام, ملاحظات, CreatedAt
    } = req.body;

    const row = [
      id, // Keep original ID
      التاريخ,
      الفرع,
      الاسم,
      النوع,
      الطريقة || "",
      المبلغ || 0,
      العملة || "USD",
      تبرع_عيني || "",
      الكمية || 0,
      كيفية_الصرف || "",
      جهة_الاستلام || "",
      ملاحظات || "",
      CreatedAt || new Date().toISOString()
    ];

    await updateDonation(id, row, النوع);
    res.json({ success: true });

  } catch (error) {
    console.error("PUT /donations error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================
// CASES ROUTES
// =====================

// 🔹 GET all cases
app.get("/cases", async (req, res) => {
  try {
    const data = await getCases();
    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("GET /cases error:", error.message);
    res.status(500).json({
      success: false,
      error: `خطأ في جلب الحالات: ${error.message}`,
    });
  }
});

// 🔹 ADD new case
app.post("/cases", async (req, res) => {
  try {
    const {
      التاريخ,
      الفرع,
      نوع_الحالة,
      عدد_المصابين,
      الإجراء_المتخذ,
      ملاحظات,
      patients, // Array of { الجنس, الفئة_العمرية }
    } = req.body;

    const pts = Array.isArray(patients) ? patients : [];
    const count = parseInt(عدد_المصابين) || 1;

    const row = [
      Date.now(),                   // 0: Timestamp (A)
      التاريخ,                      // 1: التاريخ (B)
      الفرع,                        // 2: الفرع (C)
      نوع_الحالة,                   // 3: نوع_الحالة (D)
      count,                        // 4: عدد المصابين (E)
      pts[0]?.الجنس || "",          // 5: جنس 1 (F)
      pts[0]?.الفئة_العمرية || "",    // 6: عمر 1 (G)
      pts[1]?.الجنس || "",          // 7: جنس 2 (H)
      pts[1]?.الفئة_العمرية || "",    // 8: عمر 2 (I)
      pts[2]?.الجنس || "",          // 9: جنس 3 (J)
      pts[2]?.الفئة_العمرية || "",    // 10: عمر 3 (K)
      pts[3]?.الجنس || "",          // 11: جنس 4 (L)
      pts[3]?.الفئة_العمرية || "",    // 12: عمر 4 (M)
      pts[4]?.الجنس || "",          // 13: جنس 5 (N)
      pts[4]?.الفئة_العمرية || "",    // 14: عمر 5 (O)
      الإجراء_المتخذ || "",           // 15: الإجراء المتخذ (P)
      ملاحظات || "",                 // 16: ملاحظات (Q)
      ""                            // 17: Status (R)
    ];

    await addCase(row);

    res.json({ success: true });
  } catch (error) {
    console.error("POST /cases error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 UPDATE case
app.put("/cases/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      التاريخ,
      الفرع,
      نوع_الحالة,
      عدد_المصابين,
      الإجراء_المتخذ,
      ملاحظات,
      patients, // Array of { الجنس, الفئة_العمرية }
    } = req.body;

    const pts = Array.isArray(patients) ? patients : [];
    const count = parseInt(عدد_المصابين) || 1;

    const row = [
      id,                           // 0: Timestamp (A) preserved
      التاريخ,                      // 1: التاريخ (B)
      الفرع,                        // 2: الفرع (C)
      نوع_الحالة,                   // 3: نوع_الحالة (D)
      count,                        // 4: عدد المصابين (E)
      pts[0]?.الجنس || "",          // 5: جنس 1 (F)
      pts[0]?.الفئة_العمرية || "",    // 6: عمر 1 (G)
      pts[1]?.الجنس || "",          // 7: جنس 2 (H)
      pts[1]?.الفئة_العمرية || "",    // 8: عمر 2 (I)
      pts[2]?.الجنس || "",          // 9: جنس 3 (J)
      pts[2]?.الفئة_العمرية || "",    // 10: عمر 3 (K)
      pts[3]?.الجنس || "",          // 11: جنس 4 (L)
      pts[3]?.الفئة_العمرية || "",    // 12: عمر 4 (M)
      pts[4]?.الجنس || "",          // 13: جنس 5 (N)
      pts[4]?.الفئة_العمرية || "",    // 14: عمر 5 (O)
      الإجراء_المتخذ || "",           // 15: الإجراء المتخذ (P)
      ملاحظات || "",                 // 16: ملاحظات (Q)
      ""                            // 17: Status (R)
    ];

    await updateCase(id, row);
    res.json({ success: true });
  } catch (error) {
    console.error("PUT /cases error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 DELETE case (Soft Delete)
app.delete("/cases/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await deleteCase(id);
    res.json({ success: true });
  } catch (error) {
    console.error("DELETE /cases error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// =====================
// FINANCIAL ROUTES
// =====================

// 🔹 GET all financial records
app.get("/financial", async (req, res) => {
  try {
    const data = await getFinancialData();

    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("GET /financial error:", error.message);
    res.status(500).json({
      success: false,
      error: `خطأ في جلب البيانات المالية: ${error.message}`,
    });
  }
});

// 🔹 UPDATE financial record
app.put("/financial/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updatedRow = req.body.row;
    
    if (!updatedRow || !Array.isArray(updatedRow)) {
      return res.status(400).json({ success: false, error: "Invalid row data" });
    }
    
    // Ensure the ID is properly set at index 0
    updatedRow[0] = id;
    
    await updateFinancialRecord(id, updatedRow);
    res.json({ success: true });
  } catch (error) {
    console.error("PUT /financial error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 UPLOAD file to drive
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: "No file uploaded" });
    }

    const { oldFileLink } = req.body;
    
    // Attempt to delete old file if provided
    if (oldFileLink) {
      // Extract ID from link like https://drive.google.com/file/d/FILE_ID/view...
      const match = oldFileLink.match(/\/d\/([a-zA-Z0-9_-]+)/);
      if (match && match[1]) {
        await deleteFromDrive(match[1]);
      }
    }

    const result = await uploadToDrive(req.file.buffer, req.file.mimetype, req.file.originalname);
    
    res.json({ success: true, link: result.link, id: result.id });
  } catch (error) {
    console.error("POST /upload error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================
// ASSETS ROUTE
// =====================
app.get("/assets", async (req, res) => {
  try {
    const data = await getAssets();
    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("GET /assets error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 ADD new asset
app.post("/assets", async (req, res) => {
  try {
    const {
      الفرع,
      نوع_الأصل,
      الفئة,
      اسم_الأصل,
      الوصف,
      الكمية,
      الحالة,
      رقم_السيارة,
      سنة_الصنع,
      الموقع,
      تاريخ_الإضافة,
      آخر_تعديل,
      ملاحظات,
    } = req.body;

    const row = [
      Date.now(),                 // asset_id
      الفرع,
      نوع_الأصل,
      الفئة || "",
      اسم_الأصل,
      الوصف || "",
      الكمية || 0,
      الحالة || "",
      رقم_السيارة || "",
      سنة_الصنع || "",
      الموقع || "",
      new Date().toISOString(),   // created_at
      new Date().toISOString(),   // updated_at
      ملاحظات || "",
    ];

    await addAsset(row);

    res.json({ success: true });
  } catch (error) {
    console.error("POST /assets error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

app.put("/assets/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      الفرع,
      نوع_الأصل,
      الفئة,
      اسم_الأصل,
      الوصف,
      الكمية,
      الحالة,
      رقم_السيارة,
      سنة_الصنع,
      الموقع,
      تاريخ_الإضافة,
      ملاحظات,
    } = req.body;

    const row = [
      id,
      الفرع,
      نوع_الأصل,
      الفئة || "",
      اسم_الأصل,
      الوصف || "",
      الكمية || 0,
      الحالة || "",
      رقم_السيارة || "",
      سنة_الصنع || "",
      الموقع || "",
      تاريخ_الإضافة,
      new Date().toISOString(),   // updated_at
      ملاحظات || "",
    ];

    await updateAsset(id, row);
    res.json({ success: true });
  } catch (error) {
    console.error("PUT /assets error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

app.delete("/assets/:id", async (req, res) => {
  try {
    const { id } = req.params;
    await deleteAsset(id);
    res.json({ success: true });
  } catch (error) {
    console.error("DELETE /assets error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 GET all inventory
app.get("/inventory", async (req, res) => {
  try {
    const data = await getInventory();
    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("GET /inventory error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 POST update inventory for a branch
app.post("/inventory", async (req, res) => {
  try {
    const { branch, inventory } = req.body;

    // inventory is expected to be an object: { "كراسي معاقين": 15, "ووكر متحرك": 10, ... }
    await updateBranchInventory(branch, inventory);

    res.json({ success: true });
  } catch (error) {
    console.error("POST /inventory error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// =====================
// ATTENDANCE ROUTES
// =====================

// 🔹 GET all attendance records
app.get("/attendance", async (req, res) => {
  try {
    const data = await getAttendance();
    res.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("GET /attendance error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// 🔹 POST attendance records (batch)
app.post("/attendance", async (req, res) => {
  try {
    const { records } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, error: "No records provided" });
    }

    for (const record of records) {
      const row = [
        Date.now(),                    // 0: Timestamp
        record.date,                   // 1: Date
        record.branch,                 // 2: Branch
        record.shift,                  // 3: Shift
        record.medicName,              // 4: MedicName
        record.status,                 // 5: Status (حاضر/غائب)
        record.recordedBy,             // 6: RecordedBy
        new Date().toISOString(),      // 7: RecordedAt
      ];
      await addAttendanceRecord(row);
    }

    res.json({ success: true, count: records.length });
  } catch (error) {
    console.error("POST /attendance error:", error.message);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// =====================
// SCHEDULES ROUTES
// =====================

app.get("/schedules", async (req, res) => {
  try {
    const { branch } = req.query;
    if (!branch) {
      return res.status(400).json({ success: false, error: "Branch is required" });
    }
    const data = await getSchedule(branch);
    res.json({ success: true, ...data });
  } catch (error) {
    console.error("GET /schedules error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post("/schedules", async (req, res) => {
  try {
    const { branch, schedule, supervisors, shifts } = req.body;
    if (!branch) {
      return res.status(400).json({ success: false, error: "Branch is required" });
    }
    await updateSchedule(branch, schedule || {}, supervisors || {}, shifts || null);
    res.json({ success: true });
  } catch (error) {
    console.error("POST /schedules error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================
// LOGS ROUTES
// =====================
app.get("/logs", async (req, res) => {
  try {
    const data = await getLogs();
    res.json({ success: true, count: data.length, data });
  } catch (error) {
    console.error("GET /logs error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post("/logs", async (req, res) => {
  try {
    const { adminName, branch, action, details, device } = req.body;
    
    // Capture IP
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || "";
    
    // Fallback device from User-Agent if not provided
    const userAgent = device || req.headers['user-agent'] || "Unknown";

    const row = [
      new Date().toISOString(), // Timestamp
      adminName || "Unknown",   // Admin Name
      action || "Unknown",      // Action
      branch || "All",          // Branch
      details || "",            // Details
      userAgent,                // Device / UserAgent
      ip                        // IP Address
    ];

    await addLog(row);
    res.json({ success: true });
  } catch (error) {
    console.error("POST /logs error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================
// MEDIC EVALUATION (EXAM) ROUTES
// Public: /exam/info, /exam/start, /exam/submit (opened from the shared exam link)
// Admin page: /exam/results
// Answers never leave the server; the 30-minute limit is enforced via the signed token.
// =====================

// Medic list exposes id + name + branch only (no phone, blood type, etc.)
async function getExamMedics() {
  const rows = await getMedicalTeam();
  return rows
    .filter((r) => r[0] && r[1] && String(r[1]).trim())
    .map((r) => ({ id: String(r[0]), name: String(r[1]).trim(), branch: r[2] || "" }));
}

app.get("/exam/info", async (req, res) => {
  try {
    const exam = EXAMS[req.query.exam || DEFAULT_EXAM_ID];
    if (!exam) return res.status(404).json({ success: false, error: "Unknown exam" });
    const medics = await getExamMedics();
    res.json({
      success: true,
      exam: {
        id: exam.id,
        title: exam.title,
        durationMinutes: exam.durationMinutes,
        passPercent: exam.passPercent,
        questionCount: Math.min(QUESTIONS_PER_ATTEMPT, exam.questions.length),
      },
      medics,
    });
  } catch (error) {
    console.error("GET /exam/info error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post("/exam/start", async (req, res) => {
  try {
    const { medicId, exam: examId } = req.body || {};
    if (!medicId) return res.status(400).json({ success: false, error: "medicId is required" });
    if (examId && !EXAMS[examId]) return res.status(404).json({ success: false, error: "Unknown exam" });

    // The name/branch come from the sheet, not from the client
    const medic = (await getExamMedics()).find((m) => m.id === String(medicId));
    if (!medic) return res.status(404).json({ success: false, error: "Medic not found" });

    const attempt = startAttempt({ examId: examId || DEFAULT_EXAM_ID, medic });
    res.json({ success: true, serverNow: Date.now(), medic, ...attempt });
  } catch (error) {
    console.error("POST /exam/start error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post("/exam/submit", async (req, res) => {
  try {
    const { token, answers, mode } = req.body || {};
    const check = verifyToken(token);
    if (!check.ok) {
      const status = check.reason === "expired" ? 410 : 400;
      return res.status(status).json({ success: false, error: check.reason });
    }
    const p = check.payload;

    // Idempotent: auto-submit + manual click (or a retry) must not create two rows
    const existing = (await getEvaluations()).find((r) => r[0] === p.aid);
    if (existing) {
      return res.json({
        success: true,
        duplicate: true,
        result: {
          correct: Number(existing[6]), total: Number(existing[7]), percent: Number(existing[8]),
          passed: existing[9] === "ناجح", passPercent: EXAMS[p.exam].passPercent,
          durationMin: Number(existing[11]), medicName: p.name,
        },
      });
    }

    const safeAnswers = answers && typeof answers === "object" ? answers : {};
    const result = gradeAttempt(p, safeAnswers);
    const submittedAt = Date.now();
    const durationMin = Math.round(((Math.min(submittedAt, p.deadline) - p.startedAt) / 60000) * 10) / 10;
    const submitMode = mode === "timeout" ? "انتهاء الوقت" : "يدوي";

    // Keep only answers to questions in this attempt
    const recorded = {};
    for (const qid of p.qids) if (safeAnswers[qid] !== undefined) recorded[qid] = String(safeAnswers[qid]).slice(0, 20);

    await addEvaluation([
      p.aid,
      new Date(submittedAt).toISOString(),
      p.name,
      p.branch,
      p.mid,
      EXAMS[p.exam].title,
      result.correct,
      result.total,
      result.percent,
      result.passed ? "ناجح" : "راسب",
      new Date(p.startedAt).toISOString(),
      durationMin,
      submitMode,
      JSON.stringify(recorded),
    ]);

    res.json({ success: true, result: { ...result, durationMin, medicName: p.name } });
  } catch (error) {
    console.error("POST /exam/submit error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get("/exam/results", async (req, res) => {
  try {
    const rows = await getEvaluations();
    const data = rows
      .filter((r) => r[0])
      .map((r) => ({
        attemptId: r[0],
        submittedAt: r[1],
        medicName: r[2],
        branch: r[3],
        medicId: r[4],
        exam: r[5],
        correct: Number(r[6]),
        total: Number(r[7]),
        percent: Number(r[8]),
        result: r[9],
        startedAt: r[10],
        durationMin: Number(r[11]),
        submitMode: r[12],
      }));
    res.json({ success: true, count: data.length, data });
  } catch (error) {
    console.error("GET /exam/results error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================
// Start Server
// =====================
app.listen(PORT, () => {
  console.log(`🚀 Backend running on http://localhost:${PORT}`);
});

export default app;

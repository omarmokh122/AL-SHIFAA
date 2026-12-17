import { google } from "googleapis";
import path from "path";
import { fileURLToPath } from "url";
import { Readable } from "stream";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =====================
// Google Auth
// =====================
const creds = process.env.GOOGLE_SHEETS_CREDENTIALS
    ? JSON.parse(process.env.GOOGLE_SHEETS_CREDENTIALS)
    : null;

const auth = new google.auth.GoogleAuth({
    keyFile: creds ? undefined : path.join(__dirname, "credentials.json"),
    credentials: creds || undefined,
    scopes: [
        "https://www.googleapis.com/auth/spreadsheets",
        "https://www.googleapis.com/auth/drive"
    ],
});

const sheets = google.sheets({ version: "v4", auth });
const drive = google.drive({ version: "v3", auth });

// =====================
// Spreadsheet ID
// =====================
const SPREADSHEET_ID =
    "17gx7mbIzuPJfEOhNj0W9ah6SFd7mf6dyQnD2cZIhCbM";

// =====================
// CASES
// =====================
// =====================
// CASES
// =====================
// Helper to parse date strictly as MM/DD/YYYY if it matches that format
function parseSheetDate(str) {
    if (!str) return null;
    const s = String(str).trim();
    // Check for M/D/Y or MM/DD/YYYY
    const parts = s.split("/");
    if (parts.length === 3) {
        const m = parseInt(parts[0], 10);
        const d = parseInt(parts[1], 10);
        const y = parseInt(parts[2], 10);
        if (!isNaN(m) && !isNaN(d) && !isNaN(y)) {
            // JS months are 0-indexed
            return new Date(y, m - 1, d);
        }
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
}

export async function getCases() {
    try {
        // Fetch from سجل الحالات
        // Headers: [0: Timestamp, 1: التاريخ, 2: الفرع, 3: نوع الحالة, 4: عدد المصابين, 5: جنس 1, 6: فئة 1, 7: جنس 2, 8: فئة 2, 9: جنس 3, 10: فئة 3, 11: جنس 4, 12: فئة 4, 13: جنس 5, 14: فئة 5, 15: الإجراء المتخذ, 16: ملاحظات, 17: Status]
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "سجل الحالات!A2:R",
        });
        const entries = res.data.values || [];

        let mapped = entries.map(r => {
            const dateVal = parseSheetDate(r[1]);
            const monthNames = [
                "كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران",
                "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"
            ];

            const derivedMonth = dateVal ? monthNames[dateVal.getMonth()] : "";
            const derivedYear = dateVal ? String(dateVal.getFullYear()) : "";

            return [
                r[0],             // 0: ID (Timestamp)
                r[1],             // 1: التاريخ
                derivedMonth,     // 2: الشهر (Derived)
                derivedYear,      // 3: السنة (Derived)
                r[2] || "",       // 4: الفرع
                r[3] || "",       // 5: نوع الحالة
                r[4] || "1",      // 6: عدد المصابين
                r[5] || "",       // 7: جنس 1
                r[6] || "",       // 8: فئة 1
                r[7] || "",       // 9: جنس 2
                r[8] || "",       // 10: فئة 2
                r[9] || "",       // 11: جنس 3
                r[10] || "",      // 12: فئة 3
                r[11] || "",      // 13: جنس 4
                r[12] || "",      // 14: فئة 4
                r[13] || "",      // 15: جنس 5
                r[14] || "",      // 16: فئة 5
                r[15] || "",      // 17: الإجراء المتخذ
                r[16] || "",      // 18: ملاحظات
                r[17] || "",      // 19: Status (Deleted)
            ];
        });

        // Filter out soft-deleted records (index 19)
        mapped = mapped.filter(r => r[19] !== "Deleted");

        // Sort by date (descending)
        return mapped.sort((a, b) => new Date(b[1]) - new Date(a[1]) || (b[0] > a[0] ? 1 : -1));
    } catch (error) {
        console.error("Error in getCases:", error.message);
        throw error; // Rethrow to allow proper error handling in the API response
    }
}

export async function addCase(row) {
    // row comes from backend (already 18 columns). Just append directly.
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "سجل الحالات!A:R",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [row] },
    });
}

export async function updateCase(id, updatedRow) {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "سجل الحالات!A:R",
    });

    const rows = res.data.values || [];
    const rowIndex = rows.findIndex((r) => String(r[0]) === String(id));

    if (rowIndex === -1) throw new Error("Case not found");

    const sheetRowNumber = rowIndex + 1;

    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `سجل الحالات!A${sheetRowNumber}:R${sheetRowNumber}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
            values: [updatedRow],
        },
    });
}

export async function deleteCase(id) {
    // Soft delete: Find row and set Status (column R) to "Deleted"
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "سجل الحالات!A:R",
    });

    const rows = res.data.values || [];
    const rowIndex = rows.findIndex((r) => String(r[0]) === String(id));

    if (rowIndex === -1) throw new Error("Case not found");

    const sheetRowNumber = rowIndex + 1; // 1-indexed

    // Only updating the Status column (R)
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `سجل الحالات!R${sheetRowNumber}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
            values: [["Deleted"]],
        },
    });
}

// =====================
// FINANCIAL
// =====================
export async function getFinancialData() {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Financial_Raw_Data!A2:R",
    });
    return res.data.values || [];
}

export async function updateFinancialRecord(id, updatedRow) {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Financial_Raw_Data!A:R",
    });
    const rows = res.data.values || [];
    const rowIndex = rows.findIndex((r) => String(r[0]) === String(id));
    
    if (rowIndex === -1) throw new Error("Financial record not found");
    const sheetRowNumber = rowIndex + 1;

    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `Financial_Raw_Data!A${sheetRowNumber}:R${sheetRowNumber}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [updatedRow] },
    });
}

// =====================
// DRIVE FILES
// =====================
export async function uploadToDrive(fileBuffer, mimeType, originalName) {
    const stream = new Readable();
    stream.push(fileBuffer);
    stream.push(null);

    const fileMetadata = {
        name: originalName,
    };

    const media = {
        mimeType: mimeType,
        body: stream,
    };

    try {
        const file = await drive.files.create({
            resource: fileMetadata,
            media: media,
            fields: "id, webViewLink",
        });

        // Make it readable to anyone with the link
        await drive.permissions.create({
            fileId: file.data.id,
            requestBody: {
                role: "reader",
                type: "anyone",
            },
        });

        return {
            id: file.data.id,
            link: file.data.webViewLink,
        };
    } catch (error) {
        console.error("Error uploading to drive:", error.message);
        throw error;
    }
}

export async function deleteFromDrive(fileId) {
    if (!fileId) return;
    try {
        await drive.files.delete({
            fileId: fileId,
        });
        console.log(`Deleted file ${fileId} from Drive`);
    } catch (error) {
        // Log but don't throw, as the file might already be deleted or not owned by the service account
        console.error(`Error deleting file ${fileId} from Drive:`, error.message);
    }
}

// =====================
// DONATIONS (RECEIVED)
// =====================
export async function getDonationsReceived() {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Donations_Received!A2:P",
    });
    const rows = res.data.values || [];
    // Filter out soft-deleted
    return rows.filter(r => r[15] !== "Deleted");
}

export async function addDonationReceived(row) {
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Donations_Received!A:O",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [row] },
    });
}

export async function getDonationsSpent() {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Donations_Spent!A2:P",
    });
    const rows = res.data.values || [];
    // Filter out soft-deleted
    return rows.filter(r => r[15] !== "Deleted");
}

export async function addDonationSpent(row) {
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Donations_Spent!A:O",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [row] },
    });
}

// =====================
// GENERIC DONATION UPDATE/DELETE
// =====================
async function getSheetIdAndRangeByType(type) {
    // Return Sheet Name and Range based on type
    if (type === "صرف") {
        return { sheetName: "Donations_Spent", range: "Donations_Spent!A2:O" };
    }
    return { sheetName: "Donations_Received", range: "Donations_Received!A2:O" };
}

export async function updateDonation(id, newData, type) {
    const { sheetName, range } = await getSheetIdAndRangeByType(type);

    // 1. Get all data
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: range,
    });

    const rows = res.data.values || [];
    const rowIndex = rows.findIndex(r => r[0] === String(id)); // Assuming ID is at index 0

    if (rowIndex === -1) throw new Error("Donation not found");

    // 2. Update specific row (A is column 0, O is column 14)
    // Row in sheet is (rowIndex + 2) because we started at A2 (index 0 corresponds to A2)
    const sheetRowNumber = rowIndex + 2;
    const updateRange = `${sheetName}!A${sheetRowNumber}`;
    // We update the whole row starting from A

    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: updateRange,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [newData] },
    });
}

export async function deleteDonation(id, type) {
    const { sheetName, range } = await getSheetIdAndRangeByType(type);

    // 1. Get all data to find index
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: range,
    });

    const rows = res.data.values || [];
    const rowIndex = rows.findIndex(r => r[0] === String(id));

    if (rowIndex === -1) throw new Error("Donation not found");

    // 2. Resolve numeric sheetId for Hard Delete
    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const sheetObj = spreadsheet.data.sheets.find(s => s.properties.title === sheetName);
    if (!sheetObj) throw new Error(`Google Sheet tab '${sheetName}' not found`);

    const sheetId = sheetObj.properties.sheetId;

    // 3. Hard Delete (remove the row completely)
    // Note: Since range is A2:O, rowIndex 0 is row 2, which requires startIndex=1 in the API (0-based)
    await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: {
            requests: [
                {
                    deleteDimension: {
                        range: {
                            sheetId: sheetId,
                            dimension: "ROWS",
                            startIndex: rowIndex + 1,
                            endIndex: rowIndex + 2,
                        }
                    }
                }
            ]
        }
    });

    console.log(`Hard deleted donation ${id} from ${sheetName} at row ${rowIndex + 2}`);
}
// =====================
// ASSETS
// =====================
export async function getAssets() {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Assets!A2:O",
    });
    return res.data.values || [];
}

export async function addAsset(row) {
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Assets!A:N",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [row] },
    });
}

export async function updateAsset(id, updatedRow) {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Assets!A:A",
    });
    const rows = res.data.values || [];
    const rowIndex = rows.findIndex((r) => r[0] == id);
    if (rowIndex === -1) throw new Error("Asset not found");
    const sheetRowNumber = rowIndex + 1;
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `Assets!A${sheetRowNumber}:N${sheetRowNumber}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [updatedRow] },
    });
}

export async function deleteAsset(id) {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Assets!A:A",
    });
    const rows = res.data.values || [];
    const rowIndex = rows.findIndex((r) => r[0] == id);
    if (rowIndex === -1) throw new Error("Asset not found");
    const sheetRowNumber = rowIndex + 1;

    // To delete a row in Google Sheets API v4, we use batchUpdate with deleteDimension
    // However, a simpler way often used in these scripts is to clear the row or use batchUpdate
    // Let's use batchUpdate to actually release the space
    const sheetRes = await sheets.spreadsheets.get({
        spreadsheetId: SPREADSHEET_ID,
    });
    const assetSheet = sheetRes.data.sheets.find(s => s.properties.title === "Assets");
    const sheetId = assetSheet.properties.sheetId;

    await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: {
            requests: [
                {
                    deleteDimension: {
                        range: {
                            sheetId: sheetId,
                            dimension: "ROWS",
                            startIndex: rowIndex,
                            endIndex: rowIndex + 1,
                        },
                    },
                },
            ],
        },
    });
}

// =======================================================
// MEDICAL TEAM
// Sheet: Medical_Team
// =======================================================

export async function getMedicalTeam() {
    const response = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Medical_Team!A2:N",
    });

    const data = (response.data.values || []).map(row => {
        const padded = [...row];
        while (padded.length < 14) padded.push("");
        return padded;
    });
    console.log("Fetched Medical Team Row Count:", data.length);
    return data;
}

export async function addMedicalTeamMember(row) {
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Medical_Team!A:N",
        valueInputOption: "USER_ENTERED",
        requestBody: {
            values: [row],
        },
    });
}
export async function updateMedicalTeamMember(id, updatedRow) {
    // 1. Get all IDs to find the row index
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Medical_Team!A:A",
    });

    const rows = res.data.values || [];
    const rowIndex = rows.findIndex((r) => r[0] == id); // Index 0 is the ID

    if (rowIndex === -1) throw new Error("Member not found");

    const sheetRowNumber = rowIndex + 1; // 1-indexed

    console.log(`Updating Medical Member ID: ${id} at row ${sheetRowNumber}`);
    console.log("Updated Row Data length:", updatedRow.length);
    console.log("Image URL being saved:", updatedRow[13]);

    // 2. Update the specific row
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `Medical_Team!A${sheetRowNumber}:N${sheetRowNumber}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
            values: [updatedRow],
        },
    });
}

// =======================================================
// INVENTORY
// Sheet: Inventory
// =======================================================

export async function getInventory() {
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Inventory!A2:G",
        });
        return res.data.values || [];
    } catch (e) {
        console.error("Error fetching inventory:", e.message);
        return [];
    }
}

export async function updateBranchInventory(branch, inventoryObj) {
    let rows = [];
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Inventory!A:G",
        });
        rows = res.data.values || [];
    } catch (e) {
        console.error("Inventory check error:", e.message);
    }

    const rowIndex = rows.findIndex(r => r[0] === branch);

    const rowToSave = [
        branch,
        inventoryObj["كراسي معاقين"] || 0,
        inventoryObj["ووكر متحرك"] || 0,
        inventoryObj["فرشات هوا"] || 0,
        inventoryObj["تخوت مرضى"] || 0,
        inventoryObj["جهاز أوكسجين"] || 0,
        inventoryObj["عكازات"] || 0
    ];

    if (rowIndex === -1) {
        // Appending new branch
        await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ID,
            range: "Inventory!A:G",
            valueInputOption: "USER_ENTERED",
            requestBody: { values: [rowToSave] },
        });
    } else {
        // Updating existing branch
        const sheetRowNumber = rowIndex + 1;
        await sheets.spreadsheets.values.update({
            spreadsheetId: SPREADSHEET_ID,
            range: `Inventory!A${sheetRowNumber}:G${sheetRowNumber}`,
            valueInputOption: "USER_ENTERED",
            requestBody: { values: [rowToSave] },
        });
    }
}

// =======================================================
// ATTENDANCE
// Sheet: Attendance
// Columns: [Timestamp, Date, Branch, Shift, MedicName, Status, RecordedBy, RecordedAt]
// =======================================================

export async function getAttendance() {
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Attendance!A2:H",
        });
        return res.data.values || [];
    } catch (e) {
        console.error("Error fetching attendance:", e.message);
        return [];
    }
}

export async function addAttendanceRecord(row) {
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Attendance!A:H",
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [row] },
    });
}

// =======================================================
// SCHEDULES
// Sheet: Schedules
// Columns: [Branch, Schedule JSON, Supervisors JSON]
// =======================================================

export async function getSchedule(branch) {
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Schedules!A2:D",
        });
        const rows = res.data.values || [];
        const rowIndex = rows.findIndex((r) => r[0] === branch);
        if (rowIndex !== -1) {
            const row = rows[rowIndex];
            return {
                schedule: JSON.parse(row[1] || "{}"),
                supervisors: JSON.parse(row[2] || "{}"),
                shifts: row[3] ? JSON.parse(row[3]) : null
            };
        }
        return { schedule: {}, supervisors: {}, shifts: null };
    } catch (e) {
        console.error("Error fetching schedule:", e.message);
        return { schedule: {}, supervisors: {}, shifts: null };
    }
}

export async function updateSchedule(branch, scheduleObj, supervisorsObj, shiftsArr) {
    let rows = [];
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Schedules!A:D",
        });
        rows = res.data.values || [];
    } catch (e) {
        console.error("Schedule check error:", e.message);
    }

    const rowIndex = rows.findIndex(r => r[0] === branch);

    const rowToSave = [
        branch,
        JSON.stringify(scheduleObj),
        JSON.stringify(supervisorsObj),
        shiftsArr ? JSON.stringify(shiftsArr) : ""
    ];

    if (rowIndex === -1) {
        // Appending new branch schedule
        await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ID,
            range: "Schedules!A:D",
            valueInputOption: "USER_ENTERED",
            requestBody: { values: [rowToSave] },
        });
    } else {
        // Updating existing branch schedule
        const sheetRowNumber = rowIndex + 1;
        await sheets.spreadsheets.values.update({
            spreadsheetId: SPREADSHEET_ID,
            range: `Schedules!A${sheetRowNumber}:D${sheetRowNumber}`,
            valueInputOption: "USER_ENTERED",
            requestBody: { values: [rowToSave] },
        });
    }
}

// =====================
// LOGS
// =====================
export async function getLogs() {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: "Logs!A:G",
  });
  // Filter out any rows that don't have a valid ISO timestamp in the first column
  const rows = res.data.values || [];
  return rows.filter(row => row[0] && !isNaN(Date.parse(row[0])));
}

export async function addLog(row) {
  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: "Logs!A:G",
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [row] },
  });
}


// =======================================================
// MEDIC EVALUATIONS (exam results)
// Sheet: Evaluations — created automatically on first write.
// Columns: [AttemptId, SubmittedAt, MedicName, Branch, MedicId, Exam, Correct,
//           Total, Percent, Result, StartedAt, DurationMin, SubmitMode, AnswersJSON,
//           Notes, TopicsJSON]
// =======================================================
const EVALUATIONS_HEADERS = [
    "رقم المحاولة", "تاريخ التسليم", "اسم المسعف", "الفرع", "معرف المسعف", "الامتحان",
    "العلامة", "عدد الأسئلة", "النسبة %", "النتيجة", "وقت البدء", "المدة (دقيقة)", "طريقة التسليم", "الإجابات",
    "ملاحظات", "تفصيل المحاور",
];
let evaluationsSheetReady = false;

async function getEvaluationsSheetId() {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const sheet = meta.data.sheets.find((s) => s.properties.title === "Evaluations");
    return sheet ? sheet.properties.sheetId : null;
}

async function ensureEvaluationsSheet() {
    if (evaluationsSheetReady) return;
    if ((await getEvaluationsSheetId()) === null) {
        await sheets.spreadsheets.batchUpdate({
            spreadsheetId: SPREADSHEET_ID,
            requestBody: { requests: [{ addSheet: { properties: { title: "Evaluations" } } }] },
        });
    }
    // Idempotent: also adds the newer header columns to a tab created by an earlier version
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: "Evaluations!A1:P1",
        valueInputOption: "RAW",
        requestBody: { values: [EVALUATIONS_HEADERS] },
    });
    evaluationsSheetReady = true;
}

export async function getEvaluations() {
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Evaluations!A2:P",
        });
        return res.data.values || [];
    } catch (e) {
        // Sheet not created yet (no submissions) → empty list
        console.error("Error fetching evaluations:", e.message);
        return [];
    }
}

export async function addEvaluation(row) {
    await ensureEvaluationsSheet();
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Evaluations!A:P",
        // RAW: names and answers are user-controlled — never let Sheets evaluate them as formulas
        valueInputOption: "RAW",
        requestBody: { values: [row] },
    });
}

async function findEvaluationRowIndex(attemptId) {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Evaluations!A:A",
    });
    const rows = res.data.values || [];
    // index 0 is the header row; never match it
    const idx = rows.findIndex((r, i) => i > 0 && r[0] === attemptId);
    if (idx === -1) throw new Error("Evaluation not found");
    return idx;
}

export async function updateEvaluation(attemptId, row) {
    await ensureEvaluationsSheet();
    const idx = await findEvaluationRowIndex(attemptId);
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `Evaluations!A${idx + 1}:P${idx + 1}`,
        valueInputOption: "RAW",
        requestBody: { values: [row] },
    });
}

export async function deleteEvaluation(attemptId) {
    const idx = await findEvaluationRowIndex(attemptId);
    const sheetId = await getEvaluationsSheetId();
    await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: {
            requests: [{
                deleteDimension: {
                    range: { sheetId, dimension: "ROWS", startIndex: idx, endIndex: idx + 1 },
                },
            }],
        },
    });
}

// =======================================================
// TRIPS (vehicle missions: start → end, odometer, duration)
// Sheet: Trips — created automatically on first write.
// Columns: [TripId, Branch, Date, Day, Shift, MissionType, CaseRef, CarNumber,
//           CarName, Driver, Team, StartAt, StartKm, StartPhoto, EndAt, EndKm,
//           EndPhoto, DurationMin, DistanceKm, Status, Notes, RecordedBy]
// =======================================================
const TRIPS_HEADERS = [
    "رقم المهمة", "الفرع", "التاريخ", "اليوم", "الدوام", "نوع المهمة", "الحالة / الوجهة", "رقم السيارة",
    "السيارة", "السائق", "الفريق", "وقت الانطلاق", "عداد الانطلاق (كم)", "صورة عداد الانطلاق", "وقت العودة", "عداد العودة (كم)",
    "صورة عداد العودة", "المدة (دقيقة)", "المسافة (كم)", "الوضع", "ملاحظات", "سجّلها",
];
let tripsSheetReady = false;

async function getTripsSheetId() {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const sheet = meta.data.sheets.find((s) => s.properties.title === "Trips");
    return sheet ? sheet.properties.sheetId : null;
}

async function ensureTripsSheet() {
    if (tripsSheetReady) return;
    if ((await getTripsSheetId()) === null) {
        await sheets.spreadsheets.batchUpdate({
            spreadsheetId: SPREADSHEET_ID,
            requestBody: { requests: [{ addSheet: { properties: { title: "Trips" } } }] },
        });
    }
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: "Trips!A1:V1",
        valueInputOption: "RAW",
        requestBody: { values: [TRIPS_HEADERS] },
    });
    tripsSheetReady = true;
}

export async function getTrips() {
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: SPREADSHEET_ID,
            range: "Trips!A2:V",
        });
        return res.data.values || [];
    } catch (e) {
        // Sheet not created yet (no trips) → empty list
        console.error("Error fetching trips:", e.message);
        return [];
    }
}

export async function addTrip(row) {
    await ensureTripsSheet();
    await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID,
        range: "Trips!A:V",
        // RAW: names/notes come from a public form — never let Sheets evaluate them as formulas
        valueInputOption: "RAW",
        requestBody: { values: [row] },
    });
}

async function findTripRowIndex(tripId) {
    const res = await sheets.spreadsheets.values.get({
        spreadsheetId: SPREADSHEET_ID,
        range: "Trips!A:A",
    });
    const rows = res.data.values || [];
    const idx = rows.findIndex((r, i) => i > 0 && r[0] === tripId);
    if (idx === -1) throw new Error("Trip not found");
    return idx;
}

export async function updateTrip(tripId, row) {
    await ensureTripsSheet();
    const idx = await findTripRowIndex(tripId);
    await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `Trips!A${idx + 1}:V${idx + 1}`,
        valueInputOption: "RAW",
        requestBody: { values: [row] },
    });
}

export async function deleteTrip(tripId) {
    const idx = await findTripRowIndex(tripId);
    const sheetId = await getTripsSheetId();
    await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: {
            requests: [{
                deleteDimension: {
                    range: { sheetId, dimension: "ROWS", startIndex: idx, endIndex: idx + 1 },
                },
            }],
        },
    });
}

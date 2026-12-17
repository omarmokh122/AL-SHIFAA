import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

/* ===== Pages ===== */
import LoginPage from "./pages/LoginPage";
import Dashboard from "./pages/Dashboard";
import Cases from "./pages/Cases";
import Financial from "./pages/Financial";
import Assets from "./pages/Assets";
import MedicalTeam from "./pages/MedicalTeam";
import Donations from "./pages/Donations";
import MonthlyCasesReport from "./pages/MonthlyCasesReport";
import MonthlyDonationsReport from "./pages/MonthlyDonationsReport";
import MonthlyFinancialReport from "./pages/MonthlyFinancialReport";
import MedicalProfile from "./pages/MedicalProfile";
import BorrowedAssets from "./pages/BorrowedAssets";
import BorrowedAssetsReport from "./pages/BorrowedAssetsReport";
import MedicSchedules from "./pages/MedicSchedules";
import AttendanceTracker from "./pages/AttendanceTracker";
import AttendanceForm from "./pages/AttendanceForm";
import MonthlyAttendanceReport from "./pages/MonthlyAttendanceReport";
import ActivityLogs from "./pages/ActivityLogs";
import MedicEvaluation from "./pages/MedicEvaluation";
import MedicExam from "./pages/MedicExam";
import AssetForm from "./pages/AssetForm";
import LoanForm from "./pages/LoanForm";
import TripForm from "./pages/TripForm";
import Trips from "./pages/Trips";


/* ===== Layout & Guards ===== */
import MainLayout from "./components/MainLayout";
import ProtectedRoute from "./components/ProtectedRoute";

function App() {
  return (
    <BrowserRouter>
      <Routes>

        {/* ===== Login ===== */}
        <Route path="/login" element={<LoginPage />} />

        {/* ===== Public Attendance Form (QR Code Access) ===== */}
        <Route path="/attendance" element={<AttendanceForm />} />

        {/* ===== Public Medic Evaluation Exam (shared link) ===== */}
        <Route path="/exam" element={<MedicExam />} />

        {/* ===== Public Asset Forms (shared links) ===== */}
        <Route path="/assets-form" element={<AssetForm />} />
        <Route path="/loan-form" element={<LoanForm />} />

        {/* ===== Public Vehicle Mission Form (QR in each ambulance) ===== */}
        <Route path="/trip-form" element={<TripForm />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          {/* Dashboard */}
          <Route index element={<Dashboard />} />
          <Route path="dashboard" element={<Dashboard />} />

          {/* Core Modules */}
          <Route path="cases" element={<Cases />} />
          <Route path="reports/monthly-cases" element={<MonthlyCasesReport />} />
          <Route
            path="reports/monthly-donations"
            element={<MonthlyDonationsReport />}
          />
          <Route
            path="reports/monthly-financial"
            element={<MonthlyFinancialReport />}
          />
          <Route path="financial" element={<Financial />} />
          <Route path="assets" element={<Assets />} />
          <Route path="borrowed-assets" element={<BorrowedAssets />} />
          <Route path="trips" element={<Trips />} />
          <Route
            path="reports/borrowed-assets"
            element={<BorrowedAssetsReport />}
          />
          <Route path="medical-team" element={<MedicalTeam />} />
          <Route path="medical-profile" element={<MedicalProfile />} />
          <Route path="donations" element={<Donations />} />
          <Route path="medic-schedules" element={<MedicSchedules />} />
          <Route path="attendance-tracker" element={<AttendanceTracker />} />
          <Route path="reports/monthly-attendance" element={<MonthlyAttendanceReport />} />
          <Route path="activity-logs" element={<ActivityLogs />} />
          <Route path="medic-evaluation" element={<MedicEvaluation />} />
        </Route>

        {/* ===== Fallback ===== */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;


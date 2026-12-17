import {
    LayoutDashboard,
    Ambulance,
    Wallet,
    Package,
    Users,
    HandHeart,
    CalendarDays,
    UserCheck,
    ClipboardCheck,
    History,
    Car,
} from "lucide-react";

/**
 * Sidebar navigation — single source of truth for links, icons and who sees them.
 * Visibility rules are unchanged from the previous sidebar.
 * `also`: sub-pages that should highlight this item (e.g. reports, detail pages).
 */
const isAdminOrSuper = (u) => u?.role === "admin" || u?.role === "super";
const canSeeLogs = (u) => u?.role === "super" && u?.canViewLogs !== false;

export function navGroups(user) {
    return [
        {
            label: "الرئيسية",
            items: [
                { to: "/dashboard", label: "لوحة التحكم", icon: LayoutDashboard },
                { to: "/cases", label: "الحالات", icon: Ambulance, also: ["/reports/monthly-cases"] },
                ...(isAdminOrSuper(user)
                    ? [
                        { to: "/financial", label: "المصاريف", icon: Wallet, also: ["/reports/monthly-financial"] },
                        { to: "/assets", label: "الأصول", icon: Package, also: ["/borrowed-assets", "/reports/borrowed-assets"] },
                        { to: "/trips", label: "المهمات والسيارات", icon: Car },
                    ]
                    : []),
                { to: "/medical-team", label: "الفرق الطبية", icon: Users, also: ["/medical-profile"] },
                { to: "/donations", label: "التبرعات", icon: HandHeart, also: ["/reports/monthly-donations"] },
            ],
        },
        ...(isAdminOrSuper(user)
            ? [{
                label: "إدارة الدوامات",
                items: [
                    { to: "/medic-schedules", label: "دوامات المسعفين", icon: CalendarDays },
                    { to: "/attendance-tracker", label: "حضور المسعفين", icon: UserCheck, also: ["/reports/monthly-attendance"] },
                    { to: "/medic-evaluation", label: "تقييم المسعفين", icon: ClipboardCheck },
                ],
            }]
            : []),
        ...(canSeeLogs(user)
            ? [{
                label: "إدارة النظام",
                items: [{ to: "/activity-logs", label: "سجل النشاطات", icon: History }],
            }]
            : []),
    ];
}

/** Header title for each URL segment */
export const PAGE_TITLES = {
    dashboard: "لوحة التحكم",
    cases: "الحالات",
    financial: "المصاريف",
    assets: "الأصول",
    "medical-team": "الفرق الطبية",
    donations: "التبرعات",
    reports: "التقارير",
    "monthly-cases": "تقرير الحالات الشهري",
    "monthly-financial": "التقرير المالي الشهري",
    "monthly-donations": "تقرير التبرعات الشهري",
    "medical-profile": "ملف عضو طبي",
    "medic-schedules": "جدول الدوامات",
    "attendance-tracker": "سجل الحضور",
    "monthly-attendance": "تقرير الحضور الشهري",
    "borrowed-assets": "الأصول المعارة",
    "medic-evaluation": "تقييم المسعفين",
    "activity-logs": "سجل النشاطات",
    trips: "المهمات والسيارات",
};

export const roleLabel = (user) => (user?.role === "super" ? "مدير النظام" : user?.role === "admin" ? "مسؤول فرع" : "مستخدم");
export const branchLabel = (user) => (user?.role === "super" ? "جميع الفروع" : user?.branch || "");

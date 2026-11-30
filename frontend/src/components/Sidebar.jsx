import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { LogOut, X } from "lucide-react";
import subLogo from "../assets/sub-logo.png";
import { navGroups, roleLabel, branchLabel } from "../navigation";

export default function Sidebar({ isOpen, onClose, isMobile }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = JSON.parse(localStorage.getItem("user"));

  function logout() {
    localStorage.removeItem("user");
    navigate("/login");
  }

  const displayName = user?.name || user?.username || "";
  const initial = displayName.trim().charAt(0) || "؟";

  // Item is active on its own route and on its sub-pages (reports, detail pages)
  const isActive = (item) =>
    location.pathname === item.to ||
    location.pathname.startsWith(item.to + "/") ||
    (item.also || []).some((p) => location.pathname === p || location.pathname.startsWith(p + "/"));

  return (
    <aside
      className={`sidebar sidebar-mobile ${isOpen ? "open" : ""}`}
      style={{ boxShadow: isMobile && isOpen ? "var(--shadow-lg)" : "none" }}
      aria-label="القائمة الرئيسية"
    >
      {/* ===== BRAND ===== */}
      <div className="sidebar__brand">
        <img src={subLogo} alt="Al Shifaa" className="sidebar__logo" />
        <div className="sidebar__brand-text">
          <div className="sidebar__org">جمعية الشفاء</div>
          <div className="sidebar__sub">للخدمات الطبية والإنسانية</div>
        </div>
        {isMobile && (
          <button onClick={onClose} className="btn btn-ghost btn-icon sidebar__close" aria-label="إغلاق القائمة">
            <X size={20} />
          </button>
        )}
      </div>

      {/* ===== NAV ===== */}
      <nav className="sidebar__nav">
        {navGroups(user).map((group) => (
          <div key={group.label} className="nav-group">
            <div className="nav-group__label">{group.label}</div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`nav-link${active ? " is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={18} strokeWidth={2} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* ===== USER + LOGOUT ===== */}
      <div className="sidebar__footer">
        <div className="user-chip">
          <div className="avatar" aria-hidden="true">{initial}</div>
          <div className="user-chip__text">
            <div className="user-chip__name">{displayName}</div>
            <div className="user-chip__meta">
              {roleLabel(user)}
              {branchLabel(user) ? ` · ${branchLabel(user)}` : ""}
            </div>
          </div>
          <button onClick={logout} className="btn btn-ghost btn-icon" title="تسجيل الخروج" aria-label="تسجيل الخروج">
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}

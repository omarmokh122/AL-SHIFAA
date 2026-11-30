import { useLocation } from "react-router-dom";
import { Menu, CalendarDays, MapPin } from "lucide-react";
import { PAGE_TITLES, branchLabel } from "../navigation";

export default function Header({ onMenuClick, isMobile }) {
  const user = JSON.parse(localStorage.getItem("user"));
  const location = useLocation();

  const today = new Date().toLocaleDateString("ar-LB", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const crumbs = location.pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => PAGE_TITLES[segment] || segment);
  const title = crumbs[crumbs.length - 1] || "لوحة التحكم";
  const parents = crumbs.slice(0, -1);

  return (
    <header className="topbar header-mobile">
      <div className="topbar__start">
        {isMobile && (
          <button onClick={onMenuClick} className="btn btn-ghost btn-icon" aria-label="فتح القائمة">
            <Menu size={22} />
          </button>
        )}
        <nav className="topbar__crumbs" aria-label="مسار الصفحة">
          <span className="topbar__home">AL SHIFAA</span>
          {parents.map((p) => (
            <span key={p}>
              <span className="topbar__sep" aria-hidden="true">/</span>
              {p}
            </span>
          ))}
          <span>
            <span className="topbar__sep" aria-hidden="true">/</span>
            <span className="topbar__current" aria-current="page">{title}</span>
          </span>
        </nav>
      </div>

      <div className="topbar__end">
        {branchLabel(user) && (
          <span className="chip" title="الفرع">
            <MapPin size={14} aria-hidden="true" />
            {branchLabel(user)}
          </span>
        )}
        {!isMobile && (
          <span className="chip" title="التاريخ">
            <CalendarDays size={14} aria-hidden="true" />
            {today}
          </span>
        )}
      </div>
    </header>
  );
}

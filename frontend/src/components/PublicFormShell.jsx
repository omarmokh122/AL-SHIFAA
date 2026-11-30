import logo from "../assets/main_logo.png";

/**
 * Frame for public (no-login) forms opened from a shared link:
 * logo, form title, optional branch chip, then the form card(s).
 */
export default function PublicFormShell({ icon: Icon, title, subtitle, branch, children }) {
    return (
        <div className="public-page" dir="rtl">
            <div className="public-page__inner">
                <header className="public-head">
                    <img src={logo} alt="جمعية الشفاء" className="public-head__logo" />
                    <div className="public-head__org">جمعية الشفاء للخدمات الطبية والإنسانية</div>
                </header>

                <div className="public-title">
                    {Icon && (
                        <span className="page-header__icon" aria-hidden="true">
                            <Icon size={22} />
                        </span>
                    )}
                    <div style={{ minWidth: 0 }}>
                        <h1>{title}</h1>
                        {subtitle && <p>{subtitle}</p>}
                    </div>
                </div>

                {branch && (
                    <div className="public-branch">
                        الفرع: <strong>{branch}</strong>
                    </div>
                )}

                {children}

                <footer className="public-foot">AL SHIFAA • نموذج داخلي — يُرجى إدخال معلومات صحيحة</footer>
            </div>
        </div>
    );
}

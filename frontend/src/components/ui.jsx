/**
 * Shared UI building blocks (styles live in index.css).
 * Keep these thin: layout + tokens only, no business logic.
 */

/** Page title row: icon, title, optional description, actions on the left (RTL end). */
export function PageHeader({ icon: Icon, title, description, actions }) {
    return (
        <div className="page-header">
            <div className="page-header__title">
                {Icon && (
                    <span className="page-header__icon" aria-hidden="true">
                        <Icon size={22} />
                    </span>
                )}
                <div style={{ minWidth: 0 }}>
                    <h1>{title}</h1>
                    {description && <p>{description}</p>}
                </div>
            </div>
            {actions && <div className="page-header__actions">{actions}</div>}
        </div>
    );
}

/**
 * KPI tile. tone: brand | success | info | warning | neutral.
 * If onClick is given it renders as a button (keyboard accessible).
 */
export function StatCard({ icon: Icon, label, value, hint, tone = "neutral", onClick, title }) {
    const long = String(value ?? "").length > 10;
    const content = (
        <>
            <span className="stat__top">
                <span className="stat__label">{label}</span>
                {Icon && (
                    <span className={`stat__icon stat__icon--${tone}`} aria-hidden="true">
                        <Icon size={18} />
                    </span>
                )}
            </span>
            <span className={`stat__value${long ? " stat__value--long" : ""}`}>{value}</span>
            {hint && <span className="stat__hint">{hint}</span>}
        </>
    );
    return onClick ? (
        <button type="button" className="stat" onClick={onClick} title={title}>
            {content}
        </button>
    ) : (
        <div className="stat" title={title}>{content}</div>
    );
}

/** Card with optional header (title, subtitle, actions). */
export function Card({ title, subtitle, actions, children, style, bodyStyle }) {
    return (
        <section className="card" style={style}>
            {(title || actions) && (
                <div className="card__header">
                    <div>
                        {title && <h3 className="card__title">{title}</h3>}
                        {subtitle && <p className="card__subtitle">{subtitle}</p>}
                    </div>
                    {actions && <div style={{ display: "flex", gap: 8 }}>{actions}</div>}
                </div>
            )}
            <div style={bodyStyle}>{children}</div>
        </section>
    );
}

export function EmptyState({ icon: Icon, children }) {
    return (
        <div className="empty-state">
            {Icon && <Icon size={28} aria-hidden="true" />}
            <div>{children}</div>
        </div>
    );
}

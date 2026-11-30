import { useState } from "react";
import { Link2, Copy, Check, ExternalLink } from "lucide-react";

const BRANCHES = ["البقاع الأوسط", "بعلبك"];

/**
 * Copyable public-form links, one per branch (branch admins only see their own).
 * path: e.g. "/assets-form"
 */
export default function FormLinks({ path, title, hint }) {
    const user = JSON.parse(localStorage.getItem("user") || "{}");
    const branches = user.role === "super" ? BRANCHES : BRANCHES.filter((b) => b === user.branch);
    const [copied, setCopied] = useState("");

    const linkFor = (b) => `${window.location.origin}${path}?branch=${encodeURIComponent(b)}`;
    const copy = async (b) => {
        try {
            await navigator.clipboard.writeText(linkFor(b));
            setCopied(b);
            setTimeout(() => setCopied(""), 1800);
        } catch {
            window.prompt("انسخ الرابط:", linkFor(b));
        }
    };

    if (!branches.length) return null;
    return (
        <section className="card" style={{ marginBottom: 16 }}>
            <div className="card__header" style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Link2 size={18} style={{ color: "var(--brand-600)" }} aria-hidden="true" />
                    <h3 className="card__title">{title}</h3>
                </div>
            </div>
            {hint && <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>{hint}</p>}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {branches.map((b) => (
                    <div key={b} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="badge badge--brand" style={{ minWidth: 96, justifyContent: "center" }}>{b}</span>
                        <code style={{ flex: 1, minWidth: 180, direction: "ltr", textAlign: "left", background: "var(--surface-2)", border: "1px solid var(--hairline)", borderRadius: 6, padding: "6px 10px", fontSize: 12, overflowX: "auto", whiteSpace: "nowrap" }}>
                            {decodeURI(linkFor(b))}
                        </code>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(b)}>
                            {copied === b ? <><Check size={15} /> تم النسخ</> : <><Copy size={15} /> نسخ</>}
                        </button>
                        <a className="btn btn-ghost btn-sm" href={linkFor(b)} target="_blank" rel="noreferrer">
                            <ExternalLink size={15} /> فتح
                        </a>
                    </div>
                ))}
            </div>
        </section>
    );
}

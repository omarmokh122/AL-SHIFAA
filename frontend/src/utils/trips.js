/** Shared formatting for vehicle missions (TripForm + Trips page). */

/** ms → "HH:MM:SS" live timer */
export function formatElapsed(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return [h, m, sec].map((n) => String(n).padStart(2, "0")).join(":");
}

/** minutes → "2 س 15 د" */
export function formatMinutes(min) {
    const n = Number(min) || 0;
    const h = Math.floor(n / 60), m = n % 60;
    return h ? `${h} س ${m} د` : `${m} د`;
}

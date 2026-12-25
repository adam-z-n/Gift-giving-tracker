// Calendar-date helpers. Dates are 'YYYY-MM-DD' strings in local time, never Date objects,
// so a birthday can't slip a day across time zones. Works in the browser (window.Dates)
// and in Node for tests.
(function (root) {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parse(ymd) {
    // Also accepts a timestamp like '2026-12-22T05:00:00.000Z' (its date part), so one odd value
    // from the sheet can't break the app.
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(ymd || '');
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function fmt(y, m, d) { return `${y}-${pad(m)}-${pad(d)}`; }

  function today(now = new Date()) { return fmt(now.getFullYear(), now.getMonth() + 1, now.getDate()); }

  function dayNumber(ymd) {
    const p = parse(ymd);
    return p ? Date.UTC(p.y, p.m - 1, p.d) / 86400000 : NaN;
  }

  function daysBetween(fromYmd, toYmd) { return dayNumber(toYmd) - dayNumber(fromYmd); }

  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  // ----- Jewish calendar (for Hanukkah and other holidays that move each year) -----
  let hebrewFmt = null;
  function hebrewDay(ymd) {
    const p = parse(ymd);
    try {
      hebrewFmt = hebrewFmt || new Intl.DateTimeFormat('en-u-ca-hebrew', { month: 'long', day: 'numeric', timeZone: 'UTC' });
      const parts = hebrewFmt.formatToParts(new Date(Date.UTC(p.y, p.m - 1, p.d, 12)));
      const get = (t) => (parts.find((x) => x.type === t) || {}).value;
      return `${get('month')} ${get('day')}`;
    } catch (e) { return null; }
  }
  function addDays(ymd, n) {
    const d = new Date((dayNumber(ymd) + n) * 86400000);
    return fmt(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const hebrewCache = new Map();
  /** The next day on or after todayYmd with the same Jewish-calendar month and day as ymd. */
  function nextHebrew(ymd, todayYmd) {
    const key = `${ymd}|${todayYmd}`;
    if (hebrewCache.has(key)) return hebrewCache.get(key);
    const want = hebrewDay(ymd);
    let found = null;
    if (want) {
      for (let i = 0; i < 400 && !found; i++) {
        const day = addDays(todayYmd, i);
        if (hebrewDay(day) === want) found = day;
      }
    }
    // Without Jewish-calendar support, fall back to the same Gregorian day each year.
    if (!found) found = nextOccurrence(ymd, 'yearly', todayYmd);
    hebrewCache.set(key, found);
    return found;
  }

  /**
   * The next time a date comes around, on or after todayYmd.
   * Yearly dates roll to next year once passed (Feb 29 falls on Feb 28 in other years).
   * 'hebrew' dates repeat on the same Jewish-calendar day (Hanukkah's first night moves each year).
   * One-time dates stay put, even when past.
   */
  function nextOccurrence(ymd, repeats, todayYmd) {
    const p = parse(ymd);
    if (!p) return null;
    if (repeats === 'hebrew') return nextHebrew(ymd, todayYmd);
    if (repeats !== 'yearly') return ymd;
    const t = parse(todayYmd);
    if (!t) return null;
    for (const y of [t.y, t.y + 1]) {
      const d = p.m === 2 && p.d === 29 && !isLeap(y) ? 28 : p.d;
      const candidate = fmt(y, p.m, d);
      if (daysBetween(todayYmd, candidate) >= 0) return candidate;
    }
    return null;
  }

  /** The latest time a date came around, on or before todayYmd, or null if it hasn't yet. */
  function lastOccurrence(ymd, repeats, todayYmd) {
    const p = parse(ymd);
    const t = parse(todayYmd);
    if (!p || !t) return null;
    if (repeats === 'hebrew') {
      const want = hebrewDay(ymd);
      for (let i = 0; want && i < 400; i++) {
        const day = addDays(todayYmd, -i);
        if (hebrewDay(day) === want) return day;
      }
    } else if (repeats !== 'yearly') return daysBetween(ymd, todayYmd) >= 0 ? ymd : null;
    const thisYear = nextOccurrence(ymd, 'yearly', `${t.y}-01-01`);
    return daysBetween(thisYear, todayYmd) >= 0 ? thisYear : nextOccurrence(ymd, 'yearly', `${t.y - 1}-01-01`);
  }

  /** 'Jan 18' for dates in the coming ~10 months or this year; otherwise with the year, like 'Jun 12, 2028'. */
  function label(ymd, todayYmd) {
    const p = parse(ymd);
    if (!p) return '';
    const t = parse(todayYmd);
    const base = `${MONTHS[p.m - 1]} ${p.d}`;
    if (!t || p.y === t.y) return base;
    const days = daysBetween(todayYmd, ymd);
    return days >= 0 && days <= 300 ? base : `${base}, ${p.y}`;
  }

  /** 'today', 'tomorrow', 'in 43 days', 'yesterday', '3 days ago'. */
  function countdown(days) {
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days > 1) return `in ${days} days`;
    if (days === -1) return 'yesterday';
    return `${-days} days ago`;
  }

  const api = { parse, today, daysBetween, nextOccurrence, lastOccurrence, label, countdown, hebrewDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Dates = api;
})(this);

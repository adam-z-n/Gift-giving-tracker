// Works out occasions for the Buy now tab: which dates are coming up, and how shortlisted
// items group under them. Pure functions over plain data, so they run in Node tests too.
// data = { people, dates, lists, items, purchases } as returned by the server.
(function (root) {
  const D = typeof module !== 'undefined' && module.exports ? require('./dates.js') : root.Dates;

  const BOUGHT_ANYTIME_DAYS = 30;

  function byId(rows) { const m = {}; rows.forEach((r) => { m[r.id] = r; }); return m; }

  function possessive(name) { return /s$/i.test(name) ? `${name}’` : `${name}’s`; }

  /** A running list's dates: all of its person's dates. */
  function personDates(list, idx) {
    return Object.values(idx.dates).filter((d) => d.person_id === list.person_id);
  }

  /**
   * The occasion a list belongs to: a profile date, the list's own date, or "anytime".
   * A running list (date_id 'all') belongs to whichever of its person's dates comes next.
   */
  function occasionForList(list, idx, today) {
    if (list.date_id === 'all') {
      const next = personDates(list, idx)
        .map((d) => ({ d, ymd: D.nextOccurrence(d.date, d.repeats, today) }))
        .filter((x) => x.ymd && D.daysBetween(today, x.ymd) >= 0)
        .sort((a, b) => a.ymd.localeCompare(b.ymd))[0];
      if (!next) return { key: 'anytime', title: 'Anytime', ymd: null, days: null, date: null };
      const occ = occasionForList({ date_id: next.d.id }, idx, today);
      return Object.assign(occ, { dates: personDates(list, idx) });
    }
    if (list.date_id && idx.dates[list.date_id]) {
      const d = idx.dates[list.date_id];
      const p = idx.people[d.person_id];
      const ymd = D.nextOccurrence(d.date, d.repeats, today);
      return { key: `date:${d.id}`, title: p ? `${possessive(p.name)} ${d.label}` : d.label, ymd,
        days: D.daysBetween(today, ymd), date: d };
    }
    if (list.date) {
      return { key: `list:${list.id}`, title: list.date_label || list.name, ymd: list.date,
        days: D.daysBetween(today, list.date), date: { date: list.date, repeats: 'once' } };
    }
    return { key: 'anytime', title: 'Anytime', ymd: null, days: null, date: null };
  }

  /** Does a bought item still count towards its occasion ("1 done", "Spent")? Until the occasion passes. */
  function stillShowBought(occasion, purchase, today) {
    const boughtOn = (purchase && purchase.purchased_at) || today;
    if (!occasion.date) return D.daysBetween(boughtOn, today) <= BOUGHT_ANYTIME_DAYS;
    if (occasion.dates) {
      // Running list: shown until the first of the person's dates after it was bought.
      const dues = occasion.dates.map((d) => D.nextOccurrence(d.date, d.repeats, boughtOn)).filter(Boolean).sort();
      return !!dues[0] && D.daysBetween(today, dues[0]) >= 0;
    }
    const due = D.nextOccurrence(occasion.date.date, occasion.date.repeats, boughtOn);
    return !!due && D.daysBetween(today, due) >= 0;
  }

  function build(data, today) {
    const idx = { people: byId(data.people), dates: byId(data.dates), lists: byId(data.lists) };
    const purchaseFor = {};
    (data.purchases || []).forEach((p) => { purchaseFor[p.item_id] = p; });
    return { idx, purchaseFor };
  }

  /**
   * Shortlisted items grouped by occasion: soonest first, then "Anytime", then occasions already passed.
   * Items leave the shortlist once bought: they're only counted, in bought and spent.
   * Each group: { key, title, ymd, days, items: [{ item, list }], toBuy, bought, spent }
   */
  function buyNowGroups(data, today) {
    const { idx, purchaseFor } = build(data, today);
    const groups = {};
    data.items.filter((i) => i.on_buy_now === true || i.on_buy_now === 'true').forEach((item) => {
      const list = idx.lists[item.list_id];
      if (!list) return;
      const occ = occasionForList(list, idx, today);
      const bought = item.status === 'bought';
      const purchase = purchaseFor[item.id] || null;
      if (bought && !stillShowBought(occ, purchase, today)) return;
      const g = groups[occ.key] || (groups[occ.key] = Object.assign({ items: [], toBuy: 0, bought: 0, spent: 0 }, occ));
      // "Spent" counts what we paid; gifts paid for by someone else (paid_by is a name, not one of our emails) are left out.
      const ours = purchase && String(purchase.paid_by || '').includes('@');
      if (bought) { g.bought++; if (ours) g.spent += Number(purchase.price_paid) || 0; } else { g.toBuy++; g.items.push({ item, list }); }
    });
    const rank = (g) => (g.key === 'anytime' ? [1, 0] : g.days >= 0 ? [0, g.days] : [2, -g.days]);
    return Object.values(groups)
      .map((g) => Object.assign(g, { items: g.items.sort((a, b) => a.item.name.localeCompare(b.item.name)) }))
      .sort((a, b) => { const ra = rank(a), rb = rank(b); return ra[0] - rb[0] || ra[1] - rb[1]; });
  }

  /**
   * The next n upcoming dates, from profiles and from lists' own dates, with how many
   * shortlisted items are to buy and done for each.
   */
  function upcoming(data, today, n = 2) {
    const { idx } = build(data, today);
    const seen = {};
    data.dates.forEach((d) => {
      const occ = occasionForList({ date_id: d.id }, idx, today);
      seen[occ.key] = occ;
    });
    data.lists.forEach((l) => {
      if (!l.date_id && l.date) { const occ = occasionForList(l, idx, today); seen[occ.key] = occ; }
    });
    const groups = {};
    buyNowGroups(data, today).forEach((g) => { groups[g.key] = g; });
    return Object.values(seen)
      .filter((o) => o.days !== null && o.days >= 0)
      .sort((a, b) => a.days - b.days || a.title.localeCompare(b.title))
      .slice(0, n)
      .map((o) => Object.assign({}, o, { toBuy: groups[o.key] ? groups[o.key].toBuy : 0, bought: groups[o.key] ? groups[o.key].bought : 0 }));
  }

  const api = { occasionForList, stillShowBought, buyNowGroups, upcoming, possessive };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Occasions = api;
})(this);

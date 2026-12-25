// Holds everything the signed-in user can see, and saves changes.
// Changes appear on screen at once and save in the background; if a save fails,
// the user is told and the data is reloaded from the server.
(function () {
  const state = { loaded: false, me: null, users: [], people: [], dates: [], lists: [], archivedLists: [], items: [], purchases: [], sources: [], links: [],
    priceSearch: { configured: false, used: 0, limit: 250 } };
  const listeners = new Set();
  let pending = 0;
  let refreshing = false;
  // The last data loaded is kept on the phone, so the app can show it at once on opening
  // while fresh data loads in the background.
  const CACHE = 'giftlist.cache.v1';
  // Saves of an item still on their way, so a purchase right after a save reaches the server second.
  const itemSaves = new Map();
  const afterItemSave = (id) => itemSaves.get(id) || Promise.resolve();
  const noop = () => {};

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  const SAVED_KEYS = ['me', 'users', 'people', 'dates', 'lists', 'archivedLists', 'items', 'purchases', 'sources', 'links', 'priceSearch'];
  let cacheTimer = null;
  function saveCache() {
    if (!state.loaded || !state.me) return;
    clearTimeout(cacheTimer);
    cacheTimer = setTimeout(() => {
      const d = {};
      SAVED_KEYS.forEach((k) => { d[k] = state[k]; });
      try { localStorage.setItem(CACHE, JSON.stringify(d)); } catch (e) { /* storage full or blocked: fine */ }
    }, 300);
  }
  function emit() { listeners.forEach((fn) => fn(state)); saveCache(); }
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  async function load() {
    refreshing = true; emit();
    try {
      const d = await Api.call('bootstrap');
      // An older backend doesn't send archivedLists.
      Object.assign(state, { archivedLists: [] }, d, { loaded: true });
      return state;
    } finally {
      refreshing = false; emit();
    }
  }

  /** Shows the data saved on this phone last time, if it belongs to this account. Returns true if it did. */
  function loadCached(email) {
    try {
      const d = JSON.parse(localStorage.getItem(CACHE) || 'null');
      if (!d || !d.me || !email || d.me.email !== String(email).toLowerCase()) return false;
      Object.assign(state, d, { loaded: true });
      emit();
      return true;
    } catch (e) { return false; }
  }
  function clearCache() { clearTimeout(cacheTimer); try { localStorage.removeItem(CACHE); } catch (e) { /* ignore */ } }

  function upsert(kind, row) {
    const arr = state[kind];
    const i = arr.findIndex((r) => r.id === row.id);
    if (i === -1) arr.push(row); else arr[i] = Object.assign({}, arr[i], row);
  }
  function drop(kind, pred) { state[kind] = state[kind].filter((r) => !pred(r)); }

  /** Runs a server call after a local change. On failure: tell the user, reload, and rethrow. */
  async function commit(action, payload, afterSuccess) {
    pending++; emit();
    try {
      const data = await Api.call(action, payload);
      if (afterSuccess) afterSuccess(data);
      return data;
    } catch (e) {
      UI.toast(`Couldn’t save: ${e.message}`);
      load().catch(noop);
      throw e;
    } finally {
      pending--; emit();
    }
  }

  // ----- lookups -----
  const byId = (kind, id) => state[kind].find((r) => r.id === id) || null;
  const person = (id) => byId('people', id);
  const list = (id) => byId('lists', id) || byId('archivedLists', id);
  const item = (id) => byId('items', id);
  const date = (id) => byId('dates', id);
  const datesFor = (personId) => state.dates.filter((d) => d.person_id === personId);
  const listsFor = (personId) => state.lists.filter((l) => l.person_id === personId);
  const archivedFor = (personId) => state.archivedLists.filter((l) => l.person_id === personId);
  const itemsIn = (listId) => state.items.filter((i) => i.list_id === listId);
  const isMine = (row) => !!row && !!state.me && row.owner_email === state.me.email;
  const purchaseFor = (itemId) => state.purchases.find((p) => p.item_id === itemId) || null;
  const priced = (x) => Number(x.current_price) > 0;
  /** Every watched price for an item (stores found by search and our own links), cheapest first; unpriced last. */
  const sourcesFor = (itemId) => state.sources.filter((x) => x.item_id === itemId)
    .sort((a, b) => (priced(b) - priced(a)) || Number(a.current_price) - Number(b.current_price));
  /** The cheapest watched price for an item, or null. */
  const bestSource = (itemId) => sourcesFor(itemId).filter(priced)[0] || null;
  const linksFor = (itemId) => state.links.filter((l) => l.item_id === itemId)
    .sort((a, b) => Number(a.position) - Number(b.position));
  /** The price watch on one of our links, or null. */
  const linkSource = (linkId) => state.sources.find((x) => x.link_id === linkId && x.kind === 'page') || null;
  const shoppingSourcesFor = (itemId) => sourcesFor(itemId).filter((x) => x.kind !== 'page');
  const otherUsers = () => state.users.filter((u) => state.me && u.email !== state.me.email);

  /** A display name for an email; text that isn't an email (someone else's name) is shown as is. */
  function nameOf(email) {
    if (!email) return '';
    if (!String(email).includes('@')) return email;
    const u = state.users.find((x) => x.email === email);
    return (u && u.name) || email.split('@')[0];
  }

  /** A date's next occurrence: { ymd, days, label } or null. */
  function occurrence(ymd, repeats, labelText) {
    const t = Dates.today();
    const next = Dates.nextOccurrence(ymd, repeats, t);
    if (!next) return null;
    return { ymd: next, days: Dates.daysBetween(t, next), label: labelText || '', repeats };
  }

  /** The date a list is for: its linked profile date, its own date, or for a running list its person's next date. */
  function listDate(l) {
    if (l.date_id === 'all') {
      const next = personNextDate(l.person_id);
      return next ? Object.assign({}, next, { running: true }) : null;
    }
    if (l.date_id) {
      const d = date(l.date_id);
      return d ? occurrence(d.date, d.repeats, d.label) : null;
    }
    return l.date ? occurrence(l.date, 'once', l.date_label) : null;
  }

  /** A person's soonest upcoming date. */
  function personNextDate(personId) {
    return datesFor(personId)
      .map((d) => occurrence(d.date, d.repeats, d.label))
      .filter((o) => o && o.days >= 0)
      .sort((a, b) => a.days - b.days)[0] || null;
  }

  /**
   * The latest day a list was for that has come (its birthday this year, say), or null.
   * Repeating dates from before the list was made don't count.
   */
  function listLastDate(l) {
    const t = Dates.today();
    if (!l.date_id) return l.date ? Dates.lastOccurrence(l.date, 'once', t) : null;
    const running = l.date_id === 'all';
    const made = l.created_at ? String(l.created_at).slice(0, 10) : t;
    return (running ? datesFor(l.person_id) : [date(l.date_id)].filter(Boolean))
      .map((d) => ({ ymd: Dates.lastOccurrence(d.date, d.repeats, t), once: d.repeats === 'once' }))
      .filter((o) => o.ymd && ((o.once && !running) || o.ymd >= made))
      .map((o) => o.ymd).sort().pop() || null;
  }

  // ----- changes -----
  async function savePerson(fields) {
    const isNew = !fields.id;
    const row = Object.assign({}, fields, { id: fields.id || uuid() });
    if (isNew) Object.assign(row, { owner_email: state.me.email, created_by: state.me.email });
    const before = person(row.id);
    upsert('people', row);
    const goingPrivate = before && before.visibility !== 'private' && row.visibility === 'private';
    if (goingPrivate) listsFor(row.id).forEach((l) => Object.assign(l, { visibility: 'private', owner_email: before.owner_email }));
    emit();
    commit('savePerson', row, (d) => { upsert('people', d.person); emit(); if (goingPrivate) load().catch(noop); }).catch(noop);
    return row;
  }

  async function deletePerson(id) {
    const listIds = listsFor(id).concat(archivedFor(id)).map((l) => l.id);
    const itemIds = state.items.filter((i) => listIds.includes(i.list_id)).map((i) => i.id);
    drop('purchases', (p) => itemIds.includes(p.item_id));
    drop('sources', (x) => itemIds.includes(x.item_id));
    drop('links', (x) => itemIds.includes(x.item_id));
    drop('items', (i) => listIds.includes(i.list_id));
    drop('lists', (l) => l.person_id === id);
    drop('archivedLists', (l) => l.person_id === id);
    drop('dates', (d) => d.person_id === id);
    drop('people', (p) => p.id === id);
    emit();
    return commit('deletePerson', { id });
  }

  async function saveDate(fields) {
    const row = Object.assign({}, fields, { id: fields.id || uuid() });
    upsert('dates', row); emit();
    commit('saveDate', row, (d) => { upsert('dates', d.date); emit(); }).catch(noop);
    return row;
  }

  async function deleteDate(id) {
    state.lists.filter((l) => l.date_id === id).forEach((l) => Object.assign(l, { date_id: '', date: '', date_label: '' }));
    drop('dates', (d) => d.id === id);
    emit();
    return commit('deleteDate', { id });
  }

  /** Files a list row under lists or archivedLists, whichever it belongs in now. */
  function putList(row) {
    const full = Object.assign({}, list(row.id), row);
    const to = full.archived === true ? 'archivedLists' : 'lists';
    drop(to === 'lists' ? 'archivedLists' : 'lists', (l) => l.id === row.id);
    upsert(to, full);
  }

  /** Puts a list away under the day it was for, or brings it back. */
  function archiveList(id, on) {
    const l = list(id);
    if (!l) return;
    const next = l.date_id === 'all' ? null : listDate(l);
    const day = on ? listLastDate(l) || (next && next.ymd) || Dates.today() : '';
    putList({ id, archived: on, archived_date: day }); emit();
    commit('archiveList', { id, archived: on, archived_date: day }, (d) => { putList(d.list); emit(); }).catch(noop);
  }

  /** fields: { id?, name, person_id, visibility, date_id?, date?, date_label?, new_date? } */
  async function saveList(fields) {
    const isNew = !fields.id;
    const row = Object.assign({ date_id: '', date: '', date_label: '' }, fields, { id: fields.id || uuid() });
    const p = row.person_id ? person(row.person_id) : null;
    if (p && p.visibility === 'private') row.visibility = 'private';
    if (isNew) Object.assign(row, { owner_email: state.me.email, created_by: state.me.email });
    if (row.new_date) {
      // Show the new profile date right away; the server confirms its id.
      const tempDate = Object.assign({ id: uuid(), person_id: row.person_id }, row.new_date);
      upsert('dates', tempDate);
      row.date_id = tempDate.id;
      row.date_label = tempDate.label;
      const payload = Object.assign({}, row, { date_id: '' });
      delete row.new_date;
      putList(row); emit();
      commit('saveList', payload, (d) => {
        drop('dates', (x) => x.id === tempDate.id);
        d.dates.forEach((x) => upsert('dates', x));
        putList(d.list); emit();
      }).catch(noop);
      return row;
    }
    putList(row); emit();
    commit('saveList', row, (d) => { d.dates.forEach((x) => upsert('dates', x)); putList(d.list); emit(); }).catch(noop);
    return row;
  }

  async function deleteList(id) {
    const itemIds = itemsIn(id).map((i) => i.id);
    drop('purchases', (p) => itemIds.includes(p.item_id));
    drop('sources', (x) => itemIds.includes(x.item_id));
    drop('links', (x) => itemIds.includes(x.item_id));
    drop('items', (i) => i.list_id === id);
    drop('lists', (l) => l.id === id);
    drop('archivedLists', (l) => l.id === id);
    emit();
    return commit('deleteList', { id });
  }

  /**
   * fields may include links (all of the item's links, in order: [{ id, url, store, track, price?, price_note? }])
   * and sources (the stores found by search to watch: [{ store, title, price, product_id, url }]).
   * Leaving either out keeps it as it is. Returns the item row at once; `saved` resolves when the server confirms.
   */
  async function saveItem(fields) {
    const isNew = !fields.id;
    const row = Object.assign({}, fields, { id: fields.id || uuid() });
    if (isNew) Object.assign(row, { added_by: state.me.email, created_at: new Date().toISOString(), status: 'open' });
    const payload = Object.assign({}, row);
    delete row.sources; delete row.links;
    if (Array.isArray(fields.links)) {
      drop('links', (l) => l.item_id === row.id);
      fields.links.forEach((l, n) => state.links.push({ id: l.id, item_id: row.id, url: l.url, store: l.store, position: n }));
      row.url = fields.links.length ? fields.links[0].url : '';
      const kept = new Set(fields.links.filter((l) => l.track).map((l) => l.id));
      drop('sources', (x) => x.item_id === row.id && x.kind === 'page' && !kept.has(x.link_id));
    }
    if (Array.isArray(fields.sources)) {
      // Show the chosen stores right away; the server's rows replace these.
      const keep = shoppingSourcesFor(row.id);
      drop('sources', (x) => x.item_id === row.id && x.kind !== 'page');
      fields.sources.forEach((o) => {
        const old = keep.find((k) => k.store === o.store && (k.product_id || k.title) === (o.product_id || o.title));
        state.sources.push(old || { id: uuid(), item_id: row.id, kind: 'shopping', store: o.store, title: o.title, url: o.url, product_id: o.product_id,
          current_price: o.price, lowest_price: o.price, first_price: o.price, last_checked: new Date().toISOString() });
      });
    }
    upsert('items', row); emit();
    const saving = commit('saveItem', payload, (d) => {
      upsert('items', d.item);
      if (d.sources) { drop('sources', (x) => x.item_id === row.id); d.sources.forEach((x) => state.sources.push(x)); }
      if (d.links) { drop('links', (x) => x.item_id === row.id); d.links.forEach((x) => state.links.push(x)); }
      emit();
    }).catch(noop).finally(() => { if (itemSaves.get(row.id) === saving) itemSaves.delete(row.id); });
    itemSaves.set(row.id, saving);
    return row;
  }

  /** Reads the price on one of our saved links again. Returns { found, price, source }. Not optimistic. */
  async function checkLinkPrice(linkId) {
    const d = await Api.call('checkLinkPrice', { link_id: linkId });
    if (d.source) { upsert('sources', d.source); emit(); }
    return d;
  }

  /** Sets a saved link's price by hand. */
  async function setLinkPrice(linkId, price) {
    const d = await Api.call('setLinkPrice', { link_id: linkId, price });
    upsert('sources', d.source); emit();
    return d.source;
  }

  /** Reads a link's product name and price on the server (no searches used). Returns { title, finalUrl, price }. */
  function lookupLink(url) { return Api.call('lookupLink', { url }); }

  /** Runs a store search. Not optimistic: waits for the server. */
  async function searchPrices(query) {
    const d = await Api.call('searchPrices', { query });
    if (d.usage) state.priceSearch = d.usage;
    emit();
    return d;
  }

  /** Deletes an item and returns an undo function that puts it back. */
  async function deleteItem(id) {
    const old = item(id);
    const oldSources = shoppingSourcesFor(id).map((x) => ({ store: x.store, title: x.title, price: x.current_price, product_id: x.product_id, url: x.url }));
    const oldLinks = linksFor(id).map((l) => {
      const src = linkSource(l.id);
      return { id: l.id, url: l.url, store: l.store, track: !!src, price: src && priced(src) ? src.current_price : '', price_note: src ? src.price_note : '' };
    });
    drop('purchases', (p) => p.item_id === id);
    drop('sources', (x) => x.item_id === id);
    drop('links', (x) => x.item_id === id);
    drop('items', (i) => i.id === id); emit();
    commit('deleteItem', { id }).catch(noop);
    return () => saveItem(Object.assign({}, old, { status: 'open', links: oldLinks }, oldSources.length ? { sources: oldSources } : {}));
  }

  function setBuyNow(id, on) {
    const it = item(id);
    if (!it) return;
    it.on_buy_now = on; emit();
    commit('setBuyNow', { id, on }, (d) => { upsert('items', d.item); emit(); }).catch(noop);
  }

  /** fields: { paid_by, price_paid, store, going_to, gift_from, purchased_at }, all optional (a quick purchase sends none). */
  function markBought(itemId, fields) {
    const it = item(itemId);
    if (!it) return;
    const existing = purchaseFor(itemId);
    const row = Object.assign({ id: existing ? existing.id : uuid(), item_id: itemId, purchased_at: Dates.today() }, fields);
    if (row.price_paid !== '' && row.price_paid != null) row.price_paid = Number(String(row.price_paid).replace(/[$,\s]/g, '')) || 0;
    drop('purchases', (p) => p.item_id === itemId);
    state.purchases.push(row);
    Object.assign(it, { status: 'bought', watch: false });
    if (row.paid_by === undefined) row.paid_by = '';
    emit();
    afterItemSave(itemId).then(() => commit('markBought', Object.assign({}, fields, { id: row.id, item_id: itemId }), (d) => {
      drop('purchases', (p) => p.item_id === itemId);
      state.purchases.push(d.purchase);
      upsert('items', d.item); emit();
    })).catch(noop);
  }

  function unmarkBought(itemId) {
    const it = item(itemId);
    if (!it) return;
    drop('purchases', (p) => p.item_id === itemId);
    it.status = 'open';
    it.watch = state.sources.some((x) => x.item_id === itemId);
    emit();
    afterItemSave(itemId).then(() => commit('unmarkBought', { item_id: itemId }, (d) => { upsert('items', d.item); emit(); })).catch(noop);
  }

  window.Store = {
    state, subscribe, load, loadCached, clearCache, uuid,
    isSaving: () => pending > 0,
    isRefreshing: () => refreshing,
    person, list, item, date, datesFor, listsFor, archivedFor, itemsIn, isMine, nameOf, listDate, listLastDate, personNextDate,
    purchaseFor, otherUsers, sourcesFor, bestSource, linksFor, linkSource, shoppingSourcesFor, searchPrices, lookupLink,
    checkLinkPrice, setLinkPrice,
    savePerson, deletePerson, saveDate, deleteDate, saveList, archiveList, deleteList, saveItem, deleteItem,
    setBuyNow, markBought, unmarkBought
  };
})();

/**
 * What the app can ask the server to do. Each action gets (payload, user) where user
 * is { email, name }, and returns plain data. Sharing is checked on every call.
 */

/** Reads every data tab. opts.noHistory skips PriceHistory, which grows the most and isn't needed to open the app. */
/** Lists.date_id for a running list that follows all of its person's dates. */
var ALL_DATES = 'all';

function loadAll_(opts) {
  return {
    People: readAll_('People'),
    Dates: readAll_('Dates'),
    Lists: readAll_('Lists'),
    Items: readAll_('Items'),
    Purchases: readAll_('Purchases'),
    Sources: readAll_('Sources'),
    PriceHistory: opts && opts.noHistory ? [] : readAll_('PriceHistory'),
    Links: readAll_('Links')
  };
}

function isPageSource_(s) { return s.kind === 'page'; }

/** Starts (or updates) watching the price of one of our links. price may be '' when unknown yet. */
function upsertPageSource_(db, item, link, price, note, email) {
  var src = db.Sources.filter(function (s) { return s.link_id === link.id && isPageSource_(s); })[0];
  var now = new Date().toISOString();
  if (!src) {
    src = insert_('Sources', { item_id: item.id, kind: 'page', link_id: link.id, store: link.store || hostName_(link.url), url: link.url,
      current_price: price, lowest_price: price, first_price: price, last_checked: price !== '' ? now : '', price_note: price !== '' ? note : '' }, email);
    db.Sources.push(src);
    if (price !== '') insert_('PriceHistory', { source_id: src.id, price: price, checked_at: now }, email);
    return src;
  }
  var fields = { url: link.url, store: link.store || src.store };
  if (price !== '' && Number(price) !== Number(src.current_price)) {
    var low = Number(src.lowest_price);
    Object.assign(fields, { current_price: price, lowest_price: low > 0 ? Math.min(low, price) : price,
      first_price: Number(src.first_price) > 0 ? src.first_price : price, last_checked: now, price_note: note });
    insert_('PriceHistory', { source_id: src.id, price: price, checked_at: now }, email);
  } else if (price !== '') {
    Object.assign(fields, { last_checked: now, price_note: note });
  }
  return update_('Sources', src.id, fields);
}

function removeSourcesDeep_(db, sourceIds) {
  if (!sourceIds.length) return;
  removeIds_('PriceHistory', db.PriceHistory.filter(function (h) { return sourceIds.indexOf(h.source_id) !== -1; }).map(function (h) { return h.id; }));
  removeIds_('Sources', sourceIds);
}

function hostName_(url) {
  var host = (String(url).match(/^https?:\/\/(?:www\d?\.)?([^\/?#]+)/i) || [])[1] || '';
  var base = host.split('.').slice(-2)[0] || host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/**
 * Makes an item's links match `wanted` (cleaned links, in order). Links that are dropped lose their
 * price watching; tracked links get a page Source. Returns the item's links afterwards.
 */
function replaceLinks_(db, item, wanted, email) {
  var existing = db.Links.filter(function (l) { return l.item_id === item.id; });
  var keepIds = wanted.map(function (w) { return w.id; }).filter(Boolean);
  var gone = existing.filter(function (l) { return keepIds.indexOf(l.id) === -1; }).map(function (l) { return l.id; });
  removeSourcesDeep_(db, db.Sources.filter(function (s) { return gone.indexOf(s.link_id) !== -1; }).map(function (s) { return s.id; }));
  removeIds_('Links', gone);
  wanted.forEach(function (w, n) {
    var old = existing.filter(function (l) { return l.id === w.id; })[0];
    var link = old
      ? update_('Links', old.id, { url: w.url, store: w.store || old.store, position: n })
      : insert_('Links', { id: w.id || undefined, item_id: item.id, url: w.url, store: w.store || hostName_(w.url), position: n }, email);
    var src = db.Sources.filter(function (s) { return s.link_id === link.id && isPageSource_(s); })[0];
    if (w.track) upsertPageSource_(db, item, link, w.price, w.price_note, email);
    else if (src) removeSourcesDeep_(db, [src.id]);
  });
  return readAll_('Links').filter(function (l) { return l.item_id === item.id; })
    .sort(function (a, b) { return Number(a.position) - Number(b.position); }).map(clean_);
}

/** Deletes items and everything hanging off them: purchases, watched stores and their price history. */
function removeItemsDeep_(db, itemIds) {
  if (!itemIds.length) return;
  var sourceIds = db.Sources.filter(function (s) { return itemIds.indexOf(s.item_id) !== -1; }).map(function (s) { return s.id; });
  removeIds_('PriceHistory', db.PriceHistory.filter(function (h) { return sourceIds.indexOf(h.source_id) !== -1; }).map(function (h) { return h.id; }));
  removeIds_('Sources', sourceIds);
  removeIds_('Purchases', purchaseIdsFor_(db, itemIds));
  removeIds_('Links', db.Links.filter(function (l) { return itemIds.indexOf(l.item_id) !== -1; }).map(function (l) { return l.id; }));
  removeIds_('Items', itemIds);
}

/**
 * Makes an item's watched stores match `wanted` (cleaned offers). Stores already watched
 * (same store and product) keep their row and history; new ones start with today's price.
 * Returns the item's sources afterwards.
 */
function replaceSources_(db, item, wanted, email) {
  var existing = db.Sources.filter(function (s) { return s.item_id === item.id && !isPageSource_(s); });
  var keyOf = function (s) { return (String(s.store) + '|' + String(s.product_id || s.title || s.url)).toLowerCase(); };
  var wantedKeys = wanted.map(keyOf);
  var drop = existing.filter(function (s) { return wantedKeys.indexOf(keyOf(s)) === -1; }).map(function (s) { return s.id; });
  removeIds_('PriceHistory', db.PriceHistory.filter(function (h) { return drop.indexOf(h.source_id) !== -1; }).map(function (h) { return h.id; }));
  removeIds_('Sources', drop);
  var now = new Date().toISOString();
  var kept = existing.filter(function (s) { return drop.indexOf(s.id) === -1; }).map(keyOf);
  wanted.forEach(function (w) {
    if (kept.indexOf(keyOf(w)) !== -1) return;
    var src = insert_('Sources', { item_id: item.id, kind: 'shopping', store: w.store, title: w.title, url: w.url, product_id: w.product_id,
      current_price: w.price, lowest_price: w.price, first_price: w.price, last_checked: now }, email);
    insert_('PriceHistory', { source_id: src.id, price: w.price, checked_at: now }, email);
  });
  return readAll_('Sources').filter(function (s) { return s.item_id === item.id; }).map(clean_);
}

function todayYmd_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Ids of purchases belonging to these items. */
function purchaseIdsFor_(db, itemIds) {
  return db.Purchases.filter(function (p) { return itemIds.indexOf(p.item_id) !== -1; }).map(function (p) { return p.id; });
}

function findVisibleItem_(db, id, email) {
  var item = db.Items.filter(function (r) { return r.id === id; })[0];
  if (!item) throw notFound_('item');
  findVisibleList_(db, item.list_id, email);
  return item;
}

function notFound_(what) { return new AppError('not_found', 'That ' + what + ' no longer exists, or isn’t shared with you.'); }

function findVisiblePerson_(db, id, email) {
  var p = db.People.filter(function (r) { return r.id === id; })[0];
  if (!canSeePerson_(p, email)) throw notFound_('person');
  return p;
}

function findVisibleList_(db, id, email) {
  var l = db.Lists.filter(function (r) { return r.id === id; })[0];
  if (!canSeeList_(l, indexById_(db.People), email)) throw notFound_('list');
  return l;
}

/** Remembers each user's display name (their Google first name). */
function recordUser_(user, usersRows) {
  var rows = usersRows ? usersRows.slice() : readAll_('Users');
  var mine = rows.filter(function (r) { return r.email === user.email; })[0];
  if (!mine) {
    insert_('Users', { email: user.email, name: user.name }, user.email);
    rows.push({ email: user.email, name: user.name });
  } else if (user.name && mine.name !== user.name) {
    update_('Users', mine.id, { name: user.name });
    mine.name = user.name;
  }
  return rows.map(function (r) { return { email: r.email, name: r.name }; });
}

var DATA_ACTIONS = {
  /** Everything the signed-in user can see, in one call. */
  bootstrap: function (payload, user) {
    // Read from the snapshot (see Db.js), which is much quicker than reading every tab.
    var db = snapshot_();
    db.PriceHistory = [];
    var users = recordUser_(user, db.Users);
    var v = visibleData_(db, user.email);
    return {
      me: { email: user.email, name: user.name },
      users: users,
      people: v.people.map(clean_),
      dates: v.dates.map(clean_),
      lists: v.lists.map(clean_),
      archivedLists: v.archivedLists.map(clean_),
      items: v.items.map(clean_),
      purchases: v.purchases.map(clean_),
      sources: v.sources.map(clean_),
      links: v.links.map(clean_),
      priceSearch: serpUsage_(db.Settings),
      serverTime: new Date().toISOString()
    };
  },

  savePerson: function (p, user) {
    var fields = cleanPerson_(p);
    var db = loadAll_();
    var existing = p.id ? db.People.filter(function (r) { return r.id === p.id; })[0] : null;
    if (!existing) {
      fields.owner_email = user.email;
      return { person: clean_(insert_('People', Object.assign({ id: p.id }, fields), user.email)) };
    }
    if (!canSeePerson_(existing, user.email)) throw notFound_('person');
    if (fields.visibility !== existing.visibility && existing.owner_email !== user.email) {
      throw new AppError('forbidden', 'Only the person who added ' + existing.name + ' can change their sharing.');
    }
    var saved = update_('People', existing.id, fields);
    if (fields.visibility === 'private') {
      // Lists for an "Only me" person become "Only me" too, owned by the person's owner.
      db.Lists.filter(function (l) { return l.person_id === existing.id; }).forEach(function (l) {
        if (l.visibility !== 'private' || l.owner_email !== existing.owner_email) {
          update_('Lists', l.id, { visibility: 'private', owner_email: existing.owner_email });
        }
      });
    }
    return { person: clean_(saved) };
  },

  deletePerson: function (p, user) {
    var db = loadAll_();
    var person = findVisiblePerson_(db, p.id, user.email);
    var listIds = db.Lists.filter(function (l) { return l.person_id === person.id; }).map(function (l) { return l.id; });
    removeItemsDeep_(db, db.Items.filter(function (i) { return listIds.indexOf(i.list_id) !== -1; }).map(function (i) { return i.id; }));
    removeIds_('Lists', listIds);
    removeIds_('Dates', db.Dates.filter(function (d) { return d.person_id === person.id; }).map(function (d) { return d.id; }));
    removeIds_('People', [person.id]);
    return { deleted: person.id };
  },

  saveDate: function (d, user) {
    var fields = cleanDate_(d);
    var db = loadAll_();
    var existing = d.id ? db.Dates.filter(function (r) { return r.id === d.id; })[0] : null;
    var personId = existing ? existing.person_id : d.person_id;
    findVisiblePerson_(db, personId, user.email);
    if (!existing) {
      return { date: clean_(insert_('Dates', Object.assign({ id: d.id, person_id: personId }, fields), user.email)) };
    }
    return { date: clean_(update_('Dates', existing.id, fields)) };
  },

  deleteDate: function (d, user) {
    var db = loadAll_();
    var date = db.Dates.filter(function (r) { return r.id === d.id; })[0];
    if (!date) throw notFound_('date');
    findVisiblePerson_(db, date.person_id, user.email);
    // Lists that used this date keep no date rather than pointing at nothing.
    db.Lists.filter(function (l) { return l.date_id === date.id; }).forEach(function (l) {
      update_('Lists', l.id, { date_id: '', date: '', date_label: '' });
    });
    removeIds_('Dates', [date.id]);
    return { deleted: date.id };
  },

  /**
   * Payload: { id?, name, person_id, visibility, date_id?, date?, date_label?, new_date? }
   * new_date { label, date, repeats } is saved to the person's profile and linked to the list.
   */
  saveList: function (l, user) {
    var name = text_(l.name, 'List name', 80, true);
    var db = loadAll_();
    var existing = l.id ? db.Lists.filter(function (r) { return r.id === l.id; })[0] : null;
    if (existing && !canSeeList_(existing, indexById_(db.People), user.email)) throw notFound_('list');

    var personId = l.person_id ? String(l.person_id) : '';
    var person = personId ? findVisiblePerson_(db, personId, user.email) : null;

    var sharing = effectiveListSharing_(l.visibility, person, user.email);
    if (existing) {
      if (sharing.visibility !== existing.visibility && existing.owner_email !== user.email && !(person && !isShared_(person))) {
        throw new AppError('forbidden', 'Only the person who made this list can change its sharing.');
      }
      if (!(person && !isShared_(person))) sharing.owner_email = existing.owner_email;
    }

    var fields = { name: name, person_id: personId, visibility: sharing.visibility, owner_email: sharing.owner_email,
      date_id: '', date: '', date_label: '' };

    if (l.new_date && person) {
      var nd = cleanDate_(l.new_date);
      var created = insert_('Dates', Object.assign({ person_id: person.id }, nd), user.email);
      fields.date_id = created.id;
      fields.date_label = nd.label;
    } else if (l.date_id === ALL_DATES && person) {
      // A running list: it follows whichever of the person's dates comes next.
      fields.date_id = ALL_DATES;
      fields.date_label = '';
    } else if (l.date_id && person) {
      var linked = db.Dates.filter(function (d) { return d.id === l.date_id && d.person_id === person.id; })[0];
      if (!linked) throw new AppError('invalid', 'That date isn’t on ' + person.name + '’s profile.');
      fields.date_id = linked.id;
      fields.date_label = linked.label;
    } else if (l.date) {
      fields.date = ymd_(l.date, 'Date', true);
      fields.date_label = text_(l.date_label, 'Date name', 60, false);
    }

    var saved = existing
      ? update_('Lists', existing.id, fields)
      : insert_('Lists', Object.assign({ id: l.id, archived: false }, fields), user.email);
    var dates = fields.date_id ? readAll_('Dates').filter(function (d) { return d.id === fields.date_id; }).map(clean_) : [];
    return { list: clean_(saved), dates: dates };
  },

  /**
   * Puts a list away, or brings it back. Its items and purchases stay as they are.
   * Payload: { id, archived, archived_date? } (archived_date: the day the list was for; today if left out)
   */
  archiveList: function (l, user) {
    var on = l.archived === true;
    var day = on ? ymd_(l.archived_date, 'Date', false) || todayYmd_() : '';
    var list = findVisibleList_(loadAll_(), l.id, user.email);
    return { list: clean_(update_('Lists', list.id, { archived: on, archived_date: day })) };
  },

  deleteList: function (l, user) {
    var db = loadAll_();
    var list = findVisibleList_(db, l.id, user.email);
    removeItemsDeep_(db, db.Items.filter(function (i) { return i.list_id === list.id; }).map(function (i) { return i.id; }));
    removeIds_('Lists', [list.id]);
    return { deleted: list.id };
  },

  /**
   * Payload: { id?, list_id, name, description, assignee?, on_buy_now?, target_price?, search_query?, links?, sources? }
   * links (optional): all of the item's links in order, [{ id?, url, store, track, price?, price_note? }].
   *   A tracked link's price is watched; price is what its page showed or what was typed in.
   * sources (optional): the stores found by search to watch, [{ store, title, price, product_id, url }].
   * Leaving links or sources out keeps them as they are; sending [] removes them.
   */
  saveItem: function (i, user) {
    var fields = cleanItem_(i);
    var wantedSources = Array.isArray(i.sources) ? i.sources.slice(0, 20).map(cleanSource_) : null;
    var wantedLinks = Array.isArray(i.links) ? i.links.slice(0, 12).map(cleanLink_) : null;
    if (wantedLinks) fields.url = wantedLinks.length ? wantedLinks[0].url : '';
    var db = loadAll_();
    var existing = i.id ? db.Items.filter(function (r) { return r.id === i.id; })[0] : null;
    var listId = i.list_id || (existing && existing.list_id);
    findVisibleList_(db, listId, user.email);
    var saved;
    if (existing) {
      findVisibleList_(db, existing.list_id, user.email);
      fields.list_id = listId;
      saved = update_('Items', existing.id, fields);
    } else {
      saved = insert_('Items', Object.assign({
        id: i.id, list_id: listId, watch: false, on_buy_now: false, status: 'open', added_by: user.email
      }, fields), user.email);
    }
    var links = null;
    if (wantedLinks) links = replaceLinks_(db, saved, wantedLinks, user.email);
    if (wantedSources) replaceSources_(db, saved, wantedSources, user.email);
    var sources = readAll_('Sources').filter(function (x) { return x.item_id === saved.id; }).map(clean_);
    if (wantedLinks || wantedSources) {
      saved = update_('Items', saved.id, { watch: sources.length > 0 && saved.status !== 'bought' });
    }
    return { item: clean_(saved), sources: sources, links: links };
  },

  /** Re-reads the price on one of our tracked links now. Payload: { link_id }. Returns { found, price, source }. */
  checkLinkPrice: function (p, user) {
    var db = loadAll_();
    var link = db.Links.filter(function (l) { return l.id === p.link_id; })[0];
    if (!link) throw notFound_('link');
    var item = findVisibleItem_(db, link.item_id, user.email);
    var got = pagePrice_(link.url);
    if (!got.price) {
      var src = db.Sources.filter(function (s) { return s.link_id === link.id && isPageSource_(s); })[0];
      return { found: false, price: null, source: src ? clean_(src) : null };
    }
    return { found: true, price: got.price, source: clean_(upsertPageSource_(db, item, link, got.price, 'page', user.email)) };
  },

  /** Sets a tracked link's price by hand (when its page won't say). Payload: { link_id, price }. */
  setLinkPrice: function (p, user) {
    var price = money_(p.price, 'Price');
    if (!(price > 0)) throw new AppError('invalid', 'Type the price you see, like 42.99');
    var db = loadAll_();
    var link = db.Links.filter(function (l) { return l.id === p.link_id; })[0];
    if (!link) throw notFound_('link');
    var item = findVisibleItem_(db, link.item_id, user.email);
    return { source: clean_(upsertPageSource_(db, item, link, price, 'entered', user.email)) };
  },

  /** Reads a pasted link's product name (once; cached). Payload: { url }. Returns { title, finalUrl }. */
  lookupLink: function (p) {
    return lookupLink_(p.url);
  },

  /** Store search for an item. Payload: { query }. */
  searchPrices: function (p) {
    return searchPrices_(p.query);
  },

  deleteItem: function (i, user) {
    var db = loadAll_();
    var item = db.Items.filter(function (r) { return r.id === i.id; })[0];
    if (!item) return { deleted: i.id };
    findVisibleList_(db, item.list_id, user.email);
    removeItemsDeep_(db, [item.id]);
    return { deleted: item.id };
  },

  /** Puts an item on, or takes it off, the Buy now shortlist. */
  setBuyNow: function (p, user) {
    var db = loadAll_();
    var item = findVisibleItem_(db, p.id, user.email);
    return { item: clean_(update_('Items', item.id, { on_buy_now: p.on === true })) };
  },

  /**
   * Records a purchase (or replaces the existing one) and marks the item bought.
   * Payload: { item_id, paid_by, price_paid, store, going_to, gift_from, purchased_at }
   */
  markBought: function (p, user) {
    var fields = cleanPurchase_(p, todayYmd_());
    var db = loadAll_();
    var item = findVisibleItem_(db, p.item_id, user.email);
    var existing = db.Purchases.filter(function (r) { return r.item_id === item.id; });
    var purchase;
    if (existing.length) {
      purchase = update_('Purchases', existing[0].id, fields);
      removeIds_('Purchases', existing.slice(1).map(function (r) { return r.id; }));
    } else {
      purchase = insert_('Purchases', Object.assign({ id: p.id, item_id: item.id }, fields), user.email);
    }
    // Bought items stop being price-watched.
    var saved = update_('Items', item.id, { status: 'bought', watch: false });
    return { item: clean_(saved), purchase: clean_(purchase) };
  },

  /** "Not bought after all": clears the purchase and puts the item back to open. */
  unmarkBought: function (p, user) {
    var db = loadAll_();
    var item = findVisibleItem_(db, p.item_id, user.email);
    removeIds_('Purchases', purchaseIdsFor_(db, [item.id]));
    var watched = db.Sources.some(function (s) { return s.item_id === item.id; });
    return { item: clean_(update_('Items', item.id, { status: 'open', watch: watched })) };
  }
};

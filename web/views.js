// The app's screens. Each view returns { html, bind(root, rerender) }.
// Every screen has the same shape: a tinted header, then section labels over full-width bands of rows.
(function () {
  const { esc, safeUrl, ICONS, toast } = UI;
  const S = Store;

  // ---------- small pieces ----------
  function money(n) {
    if (n === '' || n === null || n === undefined || isNaN(Number(n))) return '';
    return '$' + Number(n).toFixed(2).replace(/\.00$/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;

  const SVG = {
    chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    watch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
    tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>'
  };

  /** The tinted header every screen starts with. title is HTML. */
  function header(title, opts = {}) {
    return `<header class="hdr">
      ${opts.crumb || ''}
      <div class="hdr-top"><h1>${title}</h1>${opts.right || ''}</div>
      ${opts.meta ? `<p class="hdr-meta">${opts.meta}</p>` : ''}${opts.extra || ''}
    </header>`;
  }
  function formHeader(title, cancelHref, sub) {
    return header(esc(title), { right: `<a class="hdr-link" href="${esc(cancelHref)}">Cancel</a>`, meta: sub ? esc(sub) : '' });
  }
  function section(title, right = '') {
    return `<div class="sec"><h2>${title}</h2>${right}</div>`;
  }
  function band(rows, empty) {
    return `<div class="band">${rows.length ? rows.join('') : `<div class="r empty-row">${empty || ''}</div>`}</div>`;
  }
  /** One row: a link with a title and a line under it, plus anything on the right. */
  function row(o) {
    return `<div class="r">${o.left || ''}
      <a class="r-main" href="${esc(o.href)}"><span class="r-title">${o.title}</span>${o.sub ? `<span class="r-sub">${o.sub}</span>` : ''}</a>${o.right || ''}</div>`;
  }
  function sharingWord(r) {
    return r && r.visibility === 'shared' ? '<span class="r-end" style="color:var(--blue);font-size:13px">Shared</span>'
      : '<span class="r-end" style="color:var(--muted);font-size:13px">Only me</span>';
  }

  /** "Our kid • Christmas", or just "Teacher gifts". */
  function listName(l, opts = {}) {
    const p = l && l.person_id ? S.person(l.person_id) : null;
    if (!l) return '';
    if (!p) return esc(l.name);
    return opts.plain ? `${esc(p.name)} • ${esc(l.name)}` : `<span class="pre">${esc(p.name)} •</span> ${esc(l.name)}`;
  }

  /** Someone's name as shown: "You" for me. */
  function who(emailOrName) {
    if (!emailOrName) return '';
    return S.state.me && emailOrName === S.state.me.email ? 'You' : S.nameOf(emailOrName);
  }
  function gettingIt(i) {
    if (!i.assignee) return '';
    const n = who(i.assignee);
    return n === 'You' ? 'You’re getting it' : `${esc(Occasions.possessive(n))} getting it`;
  }

  /** The price-watch tag, only when a price is being watched. */
  function watchTag(i) {
    if (i.status === 'bought' || !S.sourcesFor(i.id).length) return '';
    const best = S.bestSource(i.id);
    if (!best) return `<span class="watch">${SVG.watch}Watching</span>`;
    const drop = Number(best.first_price) - Number(best.current_price);
    return `<span class="watch">${SVG.watch}${esc(money(best.current_price))}<span class="visually-hidden"> best price, at ${esc(best.store)}</span></span>`
      + (drop >= 0.5 ? ` <strong class="good-text">down ${esc(money(drop))}</strong>` : '');
  }

  function purchasedLine(i) {
    const p = S.purchaseFor(i.id);
    const payer = p && p.paid_by ? who(p.paid_by) : (i.assignee ? who(i.assignee) : '');
    return ['<span class="purchased">Purchased</span>', esc(payer), p && p.price_paid !== '' ? esc(money(p.price_paid)) : '']
      .filter(Boolean).join(' · ');
  }

  /** The status line under an item: who's getting it, or purchased, and its price watch. */
  function statusLine(i, opts = {}) {
    if (i.status === 'bought') return [opts.prefix, purchasedLine(i)].filter(Boolean).join(' · ');
    return [opts.prefix, opts.showUnassigned && !i.assignee ? 'Not assigned' : gettingIt(i), watchTag(i)].filter(Boolean).join(' · ');
  }

  function starButton(i) {
    const on = i.on_buy_now === true;
    return `<button type="button" class="star" data-star="${esc(i.id)}" aria-pressed="${on}" aria-label="Buy now: ${esc(i.name)}">${SVG.star}</button>`;
  }
  function tickButton(i) {
    const done = i.status === 'bought';
    return `<button type="button" class="tick" data-tick="${esc(i.id)}" aria-pressed="${done}" aria-label="Purchased: ${esc(i.name)}"><span>${done ? SVG.tick : ''}</span></button>`;
  }

  /** What a quick purchase records: who it's going to (the list's person) and who it's from (who's getting it, if not us). */
  function quickPurchase(it, listId) {
    const l = S.list(listId || it.list_id);
    const p = l && l.person_id ? S.person(l.person_id) : null;
    const f = {};
    if (p) f.going_to = p.name;
    if (it.assignee && !it.assignee.includes('@')) f.gift_from = it.assignee;
    return f;
  }

  /**
   * One tap on the round check marks an item purchased (nothing else needed), or undoes it.
   * opts.undo: offer Undo, for screens the item disappears from.
   */
  function bindRowActions(root, opts = {}) {
    root.querySelectorAll('[data-star]').forEach((b) => b.addEventListener('click', () => {
      const it = S.item(b.dataset.star);
      if (it) S.setBuyNow(it.id, !(it.on_buy_now === true));
    }));
    root.querySelectorAll('[data-tick]').forEach((b) => b.addEventListener('click', () => {
      const it = S.item(b.dataset.tick);
      if (!it) return;
      if (it.status !== 'bought') {
        S.markBought(it.id, quickPurchase(it));
        if (opts.undo) toast(`“${it.name}” purchased.`, { label: 'Undo', run: () => S.unmarkBought(it.id) });
        return;
      }
      const pur = S.purchaseFor(it.id);
      const hasDetails = pur && (pur.paid_by || pur.price_paid !== '' || pur.store);
      if (hasDetails && !confirm(`Mark “${it.name}” as not purchased? Its purchase details will be cleared.`)) return;
      S.unmarkBought(it.id);
    }));
  }

  function field(id, label, value, opts = {}) {
    const tag = opts.textarea
      ? `<textarea id="${id}" name="${id}" rows="${opts.rows || 2}" ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ''}>${esc(value)}</textarea>`
      : `<input id="${id}" name="${id}" type="${opts.type || 'text'}" value="${esc(value)}" ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ''} ${opts.required ? 'required' : ''} ${opts.inputmode ? `inputmode="${opts.inputmode}"` : ''} autocomplete="off">`;
    return `<div class="field"><label for="${id}">${esc(label)}${opts.optional ? ' <span class="optional">(optional)</span>' : ''}</label>${tag}${opts.hint ? `<p class="hint">${esc(opts.hint)}</p>` : ''}</div>`;
  }

  function sharingSwitch(id, on, opts = {}) {
    return `<label class="switch-row ${opts.disabled ? 'is-disabled' : ''}" for="${id}">
      <span class="switch-text"><strong>Share with your partner</strong><span class="hint">${esc(opts.hint || (on ? 'You both can see and edit this.' : 'Only you can see this.'))}</span></span>
      <span class="switch"><input type="checkbox" role="switch" id="${id}" ${on ? 'checked' : ''} ${opts.disabled ? 'disabled' : ''}><span></span></span>
    </label>`;
  }

  function formError() { return '<p class="message" role="alert" data-error></p>'; }
  function showError(root, msg) { const el = root.querySelector('[data-error]'); if (el) el.textContent = msg; }

  function notFound(what) {
    return { html: `${header(`That ${esc(what)} isn’t here`, { meta: 'It may have been deleted, or isn’t shared with you.' })}
      <a class="button wide primary" href="#lists">Go to your lists</a>` };
  }

  function listCounts(l) {
    const items = S.itemsIn(l.id);
    const open = items.filter((i) => i.status !== 'bought').length;
    const bought = items.length - open;
    return [plural(open, 'idea'), bought ? `${bought} purchased` : ''].filter(Boolean);
  }
  function dateBits(d) {
    if (!d) return [];
    return [`${d.running ? `Next: ${esc(d.label || 'date')} ` : ''}${esc(Dates.label(d.ymd, Dates.today()))}`, d.days >= 0 ? esc(Dates.countdown(d.days)) : ''].filter(Boolean);
  }

  // ---------- Lists tab: every list, soonest date first ----------
  function listsTab() {
    const lists = [...S.state.lists].sort((a, b) => {
      const da = S.listDate(a), db = S.listDate(b);
      const ka = da && da.days >= 0 ? da.days : 1e9, kb = db && db.days >= 0 ? db.days : 1e9;
      return ka - kb || listName(a, { plain: true }).localeCompare(listName(b, { plain: true }));
    });
    const html = header('Lists', { meta: plural(lists.length, 'list'), right: '<a class="hdr-link" href="#list/new">+ New list</a>' })
      + section('Soonest first')
      + band(lists.map((l) => row({ href: `#list/${l.id}`, title: listName(l),
        sub: dateBits(S.listDate(l)).concat(listCounts(l)).join(' · '), right: sharingWord(l) + SVG.chev })),
      'A list can be for a person (like a birthday) or for anything (like teacher gifts).')
      + archivedLink(S.state.archivedLists);
    return { html };
  }

  // ---------- Archived lists: put away once their day has passed, by year ----------
  const fullDate = (ymd) => (Dates.parse(ymd) ? `${Dates.label(ymd, ymd)}, ${ymd.slice(0, 4)}` : '');

  /** The way in to archived lists, shown only when there are some. */
  function archivedLink(lists, personId) {
    if (!lists.length) return '';
    return `<div style="margin-top:24px">${band([row({ href: `#archived${personId ? `?person=${personId}` : ''}`, title: 'Archived lists',
      sub: plural(lists.length, 'list'), right: SVG.chev })])}</div>`;
  }

  function archivedView(query) {
    const p = query.person ? S.person(query.person) : null;
    const lists = [...(p ? S.archivedFor(p.id) : S.state.archivedLists)]
      .sort((a, b) => String(b.archived_date).localeCompare(String(a.archived_date)) || a.name.localeCompare(b.name));
    const years = [...new Set(lists.map((l) => String(l.archived_date).slice(0, 4)))];
    const html = header(p ? `${esc(p.name)}: archived lists` : 'Archived lists', { meta: plural(lists.length, 'list'),
      right: `<a class="hdr-link" href="${p ? `#person/${esc(p.id)}` : '#lists'}">Close</a>` })
      + (lists.length ? years.map((y) => section(esc(y) || 'No date') + band(lists.filter((l) => String(l.archived_date).slice(0, 4) === y)
        .map((l) => row({ href: `#list/${l.id}`, title: p ? esc(l.name) : listName(l),
          sub: [esc(Dates.label(l.archived_date, l.archived_date))].concat(listCounts(l)).filter(Boolean).join(' · '), right: SVG.chev })))).join('')
        : band([], 'Nothing archived yet. Open a list and tap Edit to archive it.'));
    return { html };
  }

  /** An archived list: what was purchased, then what wasn't. Items still open, for the details. */
  function archivedListView(l) {
    const p = l.person_id ? S.person(l.person_id) : null;
    const all = S.itemsIn(l.id).sort((a, b) => a.name.localeCompare(b.name));
    const bought = all.filter((i) => i.status === 'bought');
    const rest = all.filter((i) => i.status !== 'bought');
    const itemRow = (i) => row({ href: `#item/${i.id}`, title: esc(i.name), sub: statusLine(i), right: SVG.chev });
    const html = header(listName(l), { meta: ['Archived', esc(fullDate(l.archived_date)), l.visibility === 'shared' ? 'Shared' : 'Only me'].filter(Boolean).join(' · '),
      right: `<a class="hdr-link" href="#archived${p ? `?person=${esc(p.id)}` : ''}">Close</a>` })
      + section(`Purchased · ${bought.length}`) + (bought.length ? band(bought.map(itemRow)) : '')
      + (rest.length ? section(`Not purchased · ${rest.length}`) + band(rest.map(itemRow)) : '')
      + '<div class="body"><button class="button secondary wide" type="button" data-restore>Move back to Lists</button></div>';
    const bind = (root) => root.querySelector('[data-restore]').addEventListener('click', () => {
      S.archiveList(l.id, false);
      toast(`“${l.name}” is back in Lists.`);
    });
    return { html, bind };
  }

  function archiveWithUndo(l) {
    S.archiveList(l.id, true);
    toast(`“${l.name}” archived.`, { label: 'Undo', run: () => S.archiveList(l.id, false) });
    location.hash = '#lists';
  }

  // ---------- People tab: shared, then only me, each A to Z ----------
  function peopleTab() {
    const people = [...S.state.people].sort((a, b) => a.name.localeCompare(b.name));
    const personSub = (p) => {
      const next = S.personNextDate(p.id);
      const n = S.listsFor(p.id).length;
      return [next ? `Next: ${esc(next.label || 'date')} ${esc(Dates.label(next.ymd, Dates.today()))}` : 'No dates yet', plural(n, 'list')].join(' · ');
    };
    const personRow = (p) => row({ href: `#person/${p.id}`, title: esc(p.name), sub: personSub(p), right: SVG.chev });
    const shared = people.filter((p) => p.visibility === 'shared');
    const mine = people.filter((p) => p.visibility !== 'shared');
    const html = header('People', { meta: plural(people.length, 'person', 'people'), right: '<a class="hdr-link" href="#person/new">+ Add person</a>' })
      + section(`Shared · ${shared.length}`)
      + band(shared.map(personRow), people.length ? 'No shared people yet.' : 'Add the people you buy for, with their birthdays and what they like.')
      + (mine.length ? section(`Only me · ${mine.length}`) + band(mine.map(personRow)) : '');
    return { html };
  }

  // ---------- Person profile ----------
  function personView(id) {
    const p = S.person(id);
    if (!p) return notFound('person');
    const today = Dates.today();
    const dates = S.datesFor(id).map((d) => ({ d, o: Dates.nextOccurrence(d.date, d.repeats, today) }))
      .sort((a, b) => (a.o || '9999').localeCompare(b.o || '9999'));
    const lists = S.listsFor(id);
    const about = [['Likes', p.likes], ['Sizes', p.sizes], ['Has', p.has], ['Avoid', p.avoid]].filter(([, v]) => v);
    const next = S.personNextDate(id);
    const meta = [p.visibility === 'shared' ? 'Shared' : 'Only me',
      next ? `Next: ${esc(next.label || 'date')}, ${esc(Dates.label(next.ymd, today))} (${esc(Dates.countdown(next.days))})` : '',
      S.isMine(p) ? '' : `Added by ${esc(S.nameOf(p.owner_email))}`].filter(Boolean).join(' · ');
    const html = header(esc(p.name), { meta, right: `<a class="hdr-link" href="#person/${esc(id)}/edit">Edit</a>` })
      + section('Dates', `<a href="#date/new?person=${esc(id)}">+ Add date</a>`)
      + band(dates.map(({ d, o }) => row({ href: `#date/${d.id}/edit`, title: esc(d.label),
        sub: ({ yearly: 'Every year', hebrew: 'Every year, Jewish calendar' }[d.repeats] || 'One time') + (o ? ` · ${esc(Dates.countdown(Dates.daysBetween(today, o)))}` : ''),
        right: `<span class="r-end">${esc(Dates.label(o || d.date, today))}</span>` })), 'Add a birthday or another date to see it coming up.')
      + section('About them')
      + (about.length ? `<dl class="band">${about.map(([k, v]) => `<div class="about-row"><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
        : band([], `<a href="#person/${esc(id)}/edit">Add what they like, sizes, what they have and what to avoid</a>`))
      + section('Lists', `<a href="#list/new?person=${esc(id)}">+ New list</a>`)
      + band(lists.map((l) => row({ href: `#list/${l.id}`, title: esc(l.name), sub: dateBits(S.listDate(l)).slice(0, 1).concat(listCounts(l)).join(' · '), right: SVG.chev })),
        `No lists for ${esc(p.name)} yet.`)
      + archivedLink(S.archivedFor(id), id)
      + `<button class="button secondary wide primary" type="button" disabled aria-describedby="ideas-later">Get ideas for ${esc(p.name)}</button>
         <p class="hint center" id="ideas-later">Gift ideas arrive in a later update.</p>`;
    return { html };
  }

  // ---------- Person form ----------
  function personForm(id, query) {
    const p = id ? S.person(id) : null;
    if (id && !p) return notFound('person');
    const v = p || { name: '', likes: '', sizes: '', has: '', avoid: '', visibility: 'shared' };
    const canShare = !p || S.isMine(p);
    const html = `
      ${formHeader(p ? `Edit ${p.name}` : 'Add a person', p ? `#person/${p.id}` : (query.then === 'list' ? '#list/new' : '#people'))}
      <form class="form body" novalidate>
        ${field('name', 'Name', v.name, { required: true, placeholder: 'e.g. Grandma' })}
        ${field('likes', 'Likes', v.likes, { textarea: true, optional: true, placeholder: 'Building, space, sports' })}
        ${field('sizes', 'Sizes', v.sizes, { optional: true, placeholder: 'Shirt youth M, shoe 4' })}
        ${field('has', 'Already has', v.has, { textarea: true, optional: true })}
        ${field('avoid', 'Avoid', v.avoid, { textarea: true, optional: true })}
        ${canShare ? sharingSwitch('visibility', v.visibility === 'shared') : ''}
        ${formError()}
        <button class="button wide" type="submit">${p ? 'Save' : 'Add person'}</button>
        ${p ? '<button class="button danger wide" type="button" data-delete>Delete person</button>' : ''}
      </form>`;

    function bind(root) {
      const form = root.querySelector('form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) { showError(root, 'Please add a name.'); form.name.focus(); return; }
        const sw = form.querySelector('#visibility');
        if (p && sw && !sw.checked && p.visibility === 'shared' && S.listsFor(p.id).length &&
            !confirm(`Make ${p.name} “Only me”? Their ${S.listsFor(p.id).length} list(s) will become “Only me” too.`)) return;
        const row = await S.savePerson(Object.assign({}, p || {}, {
          name, likes: fd.get('likes'), sizes: fd.get('sizes'), has: fd.get('has'), avoid: fd.get('avoid'),
          visibility: sw ? (sw.checked ? 'shared' : 'private') : v.visibility
        }));
        location.hash = query.then === 'list' ? `#list/new?person=${row.id}` : `#person/${row.id}`;
      });
      const del = root.querySelector('[data-delete]');
      if (del) del.addEventListener('click', () => {
        const lists = S.listsFor(p.id).concat(S.archivedFor(p.id));
        const items = lists.reduce((n, l) => n + S.itemsIn(l.id).length, 0);
        const parts = [`${S.datesFor(p.id).length} date(s)`, `${lists.length} list(s)`, `${items} item(s)`];
        if (!confirm(`Delete ${p.name}? This also deletes their ${parts.join(', ')}. This can’t be undone.`)) return;
        S.deletePerson(p.id).catch(() => {});
        toast(`${p.name} deleted.`);
        location.hash = '#people';
      });
    }
    return { html, bind };
  }

  // ---------- Date form ----------
  // Quick picks for a date's name. md: a fixed month-day the date is set to.
  const DATE_SUGGESTIONS = [{ label: 'Birthday' }, { label: 'Anniversary' }, { label: 'Graduation' },
    { label: 'Christmas', md: '12-25' }, { label: 'Chrismukkah', md: '12-01' }, { label: 'Hanukkah', hebrew: '24 Kislev' }];
  // Hanukkah's first candle is lit on the evening of 24 Kislev.
  function nextHebrewDay(target) {
    const t = Dates.today();
    for (let i = 0; i < 400; i++) {
      const d = new Date(Date.parse(`${t}T12:00:00Z`) + i * 86400000).toISOString().slice(0, 10);
      if (Dates.hebrewDay(d) === target.replace(/^(\d+) (\w+)$/, '$2 $1')) return d;
    }
    return '';
  }
  function dateForm(id, query) {
    const d = id ? S.date(id) : null;
    if (id && !d) return notFound('date');
    const personId = d ? d.person_id : query.person;
    const p = S.person(personId);
    if (!p) return notFound('person');
    const v = d || { label: '', date: '', repeats: 'yearly' };
    const html = `
      ${formHeader(d ? 'Edit date' : `Add a date for ${p.name}`, `#person/${p.id}`)}
      <form class="form body" novalidate>
        ${field('label', 'What’s the date?', v.label, { required: true, placeholder: 'e.g. Birthday' })}
        <div class="chips" role="group" aria-label="Suggestions">
          ${DATE_SUGGESTIONS.map((x) => `<button type="button" class="chip" data-label="${x.label}" data-md="${x.md || ''}" data-hebrew="${x.hebrew || ''}">${x.label}</button>`).join('')}
        </div>
        ${field('date', 'Date', v.date, { type: 'date', required: true })}
        <fieldset class="radios"><legend>Repeats</legend>
          <label><input type="radio" name="repeats" value="yearly" ${v.repeats === 'yearly' ? 'checked' : ''}> Every year</label>
          <label><input type="radio" name="repeats" value="hebrew" ${v.repeats === 'hebrew' ? 'checked' : ''}> Every year, by the Jewish calendar</label>
          <label><input type="radio" name="repeats" value="once" ${v.repeats === 'once' ? 'checked' : ''}> One time</label>
        </fieldset>
        ${formError()}
        <button class="button wide" type="submit">${d ? 'Save' : 'Add date'}</button>
        ${d ? '<button class="button danger wide" type="button" data-delete>Delete date</button>' : ''}
      </form>`;

    function bind(root) {
      const form = root.querySelector('form');
      root.querySelectorAll('[data-label]').forEach((b) => b.addEventListener('click', () => {
        form.label.value = b.dataset.label;
        // Holidays fill in their date (this year's) and repeat every year.
        if (b.dataset.md) {
          form.date.value = `${Dates.today().slice(0, 4)}-${b.dataset.md}`;
          form.querySelector('[value=yearly]').checked = true;
        }
        if (b.dataset.hebrew) {
          const d = nextHebrewDay(b.dataset.hebrew);
          if (d) { form.date.value = d; form.querySelector('[value=hebrew]').checked = true; }
        }
        if (b.dataset.label === 'Graduation') form.querySelector('[value=once]').checked = true;
      }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const label = form.label.value.trim();
        const date = form.date.value;
        if (!label) { showError(root, 'Please name the date.'); return; }
        if (!Dates.parse(date)) { showError(root, 'Please pick a date.'); return; }
        S.saveDate(Object.assign({}, d || {}, { person_id: p.id, label, date, repeats: form.repeats.value }));
        location.hash = `#person/${p.id}`;
      });
      const del = root.querySelector('[data-delete]');
      if (del) del.addEventListener('click', () => {
        const used = S.state.lists.filter((l) => l.date_id === d.id).length;
        if (!confirm(`Delete “${d.label}”?${used ? ` ${used} list(s) using it will have no date.` : ''}`)) return;
        S.deleteDate(d.id).catch(() => {});
        location.hash = `#person/${p.id}`;
      });
    }
    return { html, bind };
  }

  // ---------- List form (new list / edit list) ----------
  let listDraft = null; // keeps typed values while the form re-renders

  function listForm(id, query) {
    const l = id ? S.list(id) : null;
    if (id && !l) return notFound('list');
    const key = id || `new:${query.person || ''}`;
    if (!listDraft || listDraft.key !== key) {
      listDraft = { key, name: l ? l.name : '', person_id: l ? l.person_id : (query.person || ''),
        choice: l ? (l.date_id === 'all' ? 'all' : l.date_id ? `date:${l.date_id}` : (l.date ? 'custom' : 'none')) : null,
        custom: { date: l && !l.date_id ? l.date : '', label: l && !l.date_id ? l.date_label : '', yearly: false },
        visibility: l ? l.visibility : null };
    }
    const dr = listDraft;
    const p = dr.person_id ? S.person(dr.person_id) : null;
    const pDates = p ? S.datesFor(p.id) : [];
    if (!dr.choice) dr.choice = pDates.length ? `date:${pDates[0].id}` : 'none';
    if (dr.choice.startsWith('date:') && !pDates.some((x) => `date:${x.id}` === dr.choice)) dr.choice = 'none';
    if (dr.choice === 'all' && !pDates.length) dr.choice = 'none';
    const pNext = p ? S.personNextDate(p.id) : null;
    const personPrivate = p && p.visibility === 'private';
    const shared = personPrivate ? false : (dr.visibility ? dr.visibility === 'shared' : (p ? p.visibility === 'shared' : true));
    const canChangeSharing = !l || S.isMine(l);
    const people = [...S.state.people].sort((a, b) => a.name.localeCompare(b.name));

    const html = `
      ${formHeader(l ? 'Edit list' : 'New list', l ? `#list/${l.id}` : (p ? `#person/${p.id}` : '#lists'))}
      <form class="form body" novalidate>
        ${field('name', 'Name', dr.name, { required: true, placeholder: 'e.g. Birthday' })}
        <fieldset class="chips-field"><legend>For</legend>
          <div class="chips">
            ${people.map((x) => `<button type="button" class="chip" data-person="${esc(x.id)}" aria-pressed="${x.id === dr.person_id}">${esc(x.name)}</button>`).join('')}
            <button type="button" class="chip" data-person="" aria-pressed="${!dr.person_id}">No person</button>
            <a class="chip dashed" href="#person/new?then=list">+ New person</a>
          </div>
        </fieldset>
        <fieldset class="radios"><legend>${p ? `Date · use one of ${esc(p.name)}’s dates` : 'Date'}</legend>
          ${pDates.length ? `<label><input type="radio" name="choice" value="all" ${dr.choice === 'all' ? 'checked' : ''}>
            <span class="radio-main">Whichever date is next<span class="hint" style="display:block;font-weight:400">One running list for all of ${esc(p.name)}’s dates</span></span>
            ${pNext ? `<span class="radio-end">${esc(Dates.label(pNext.ymd, Dates.today()))}</span>` : ''}</label>` : ''}
          ${pDates.map((x) => `<label><input type="radio" name="choice" value="date:${esc(x.id)}" ${dr.choice === `date:${x.id}` ? 'checked' : ''}>
            <span class="radio-main">${esc(x.label)}</span><span class="radio-end">${esc(Dates.label(Dates.nextOccurrence(x.date, x.repeats, Dates.today()), Dates.today()))}</span></label>`).join('')}
          <label><input type="radio" name="choice" value="custom" ${dr.choice === 'custom' ? 'checked' : ''}><span class="radio-main">${p ? 'A different date' : 'Pick a date'}</span></label>
          ${dr.choice === 'custom' ? `<div class="nested">
            ${field('custom-date', 'Date', dr.custom.date, { type: 'date' })}
            ${field('custom-label', 'What’s the date?', dr.custom.label, { optional: !p, placeholder: p ? 'e.g. Graduation' : 'e.g. Last day of school' })}
            ${p ? `<label class="check"><input type="checkbox" id="custom-yearly" ${dr.custom.yearly ? 'checked' : ''}> Every year</label>
                   <p class="hint">This date is also saved to ${esc(p.name)}’s profile.</p>` : ''}
          </div>` : ''}
          <label><input type="radio" name="choice" value="none" ${dr.choice === 'none' ? 'checked' : ''}><span class="radio-main">No date</span></label>
        </fieldset>
        ${sharingSwitch('visibility', shared, {
          disabled: personPrivate || !canChangeSharing,
          hint: personPrivate ? `Only me, because ${p.name} is “Only me”.`
            : !canChangeSharing ? `Only ${S.nameOf(l.owner_email)} can change this list’s sharing.`
            : p ? `Starts the same as ${p.name}’s profile.` : (shared ? 'You both can see and edit this.' : 'Only you can see this.') })}
        ${formError()}
        <button class="button wide" type="submit">${l ? 'Save' : 'Create list'}</button>
        ${l && !l.archived ? `<button class="button secondary wide" type="button" data-archive>Archive list</button>
          <p class="hint center">Puts it away with its items and purchases. Find it later under Archived lists.</p>` : ''}
        ${l ? '<button class="button danger wide" type="button" data-delete>Delete list</button>' : ''}
      </form>`;

    function readInputs(root) {
      const f = root.querySelector('form');
      dr.name = f.name.value;
      const c = f.querySelector('input[name=choice]:checked'); if (c) dr.choice = c.value;
      const cd = f.querySelector('#custom-date'); if (cd) dr.custom.date = cd.value;
      const cl = f.querySelector('#custom-label'); if (cl) dr.custom.label = cl.value;
      const cy = f.querySelector('#custom-yearly'); if (cy) dr.custom.yearly = cy.checked;
      const sw = f.querySelector('#visibility'); if (sw && !sw.disabled) dr.visibility = sw.checked ? 'shared' : 'private';
    }

    function bind(root, rerender) {
      const form = root.querySelector('form');
      root.querySelectorAll('[data-person]').forEach((b) => b.addEventListener('click', () => {
        readInputs(root);
        dr.person_id = b.dataset.person; dr.choice = null; dr.visibility = null;
        rerender();
      }));
      form.querySelectorAll('input[name=choice]').forEach((r) => r.addEventListener('change', () => { readInputs(root); rerender(); }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        readInputs(root);
        const name = dr.name.trim();
        if (!name) { showError(root, 'Please name the list.'); form.name.focus(); return; }
        const visibility = personPrivate ? 'private' : (dr.visibility || (shared ? 'shared' : 'private'));
        const payload = { name, person_id: dr.person_id || '', visibility };
        if (l) Object.assign(payload, { id: l.id });
        if (dr.choice === 'all') payload.date_id = 'all';
        else if (dr.choice && dr.choice.startsWith('date:')) payload.date_id = dr.choice.slice(5);
        else if (dr.choice === 'custom') {
          if (!Dates.parse(dr.custom.date)) { showError(root, 'Please pick a date, or choose “No date”.'); return; }
          if (p) {
            const label = dr.custom.label.trim();
            if (!label) { showError(root, `Please name the date. It’s saved to ${p.name}’s profile.`); return; }
            payload.new_date = { label, date: dr.custom.date, repeats: dr.custom.yearly ? 'yearly' : 'once' };
          } else {
            payload.date = dr.custom.date;
            payload.date_label = dr.custom.label.trim();
          }
        }
        listDraft = null;
        S.saveList(payload).then((row) => { location.hash = `#list/${row.id}`; });
      });
      const arch = root.querySelector('[data-archive]');
      if (arch) arch.addEventListener('click', () => { listDraft = null; archiveWithUndo(l); });
      const del = root.querySelector('[data-delete]');
      if (del) del.addEventListener('click', () => {
        const n = S.itemsIn(l.id).length;
        if (!confirm(`Delete “${l.name}”?${n ? ` Its ${n} item(s) will be deleted too.` : ''} This can’t be undone.`)) return;
        listDraft = null;
        S.deleteList(l.id).catch(() => {});
        toast(`“${l.name}” deleted.`);
        location.hash = l.person_id ? `#person/${l.person_id}` : '#lists';
      });
    }
    return { html, bind };
  }

  // ---------- A list ----------
  function listView(id) {
    const l = S.list(id);
    if (!l) return notFound('list');
    if (l.archived === true) return archivedListView(l);
    const p = l.person_id ? S.person(l.person_id) : null;
    const d = S.listDate(l);
    // Once the day has passed, offer to put the list away (for 60 days if the date repeats). Running lists carry on.
    const last = l.date_id === 'all' ? null : S.listLastDate(l);
    const ago = last ? Dates.daysBetween(last, Dates.today()) : 0;
    const passed = ago > 0 && (ago <= 60 || !d || d.days < 0);
    const all = S.itemsIn(id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const ideas = all.filter((i) => i.status !== 'bought' && !i.assignee);
    const getting = all.filter((i) => i.status !== 'bought' && i.assignee);
    const bought = all.filter((i) => i.status === 'bought');
    const title = (p ? `<a href="#person/${esc(p.id)}">${esc(p.name)}</a> <span class="dot" aria-hidden="true">•</span><span class="visually-hidden">, </span> ` : '') + esc(l.name);
    const when = d ? `${d.running ? `Next: ${esc(d.label || 'date')}, ` : ''}${esc(Dates.label(d.ymd, Dates.today()))}${d.days >= 0 ? ` · <strong>${esc(Dates.countdown(d.days))}</strong>` : ''}`
      : l.date_id === 'all' ? 'No upcoming dates' : 'No date';
    const itemRow = (i) => row({ href: `#item/${i.id}`, title: esc(i.name), sub: statusLine(i),
      right: (i.status === 'bought' ? '' : starButton(i)) + tickButton(i) });
    const html = header(title, { meta: `${when} · ${l.visibility === 'shared' ? 'Shared' : 'Only me'}`,
      right: `<a class="hdr-link" href="#list/${esc(id)}/edit">Edit</a>` })
      + (passed ? `<div class="band"><div class="r"><span class="r-main"><span class="r-title">${esc(Dates.label(last, Dates.today()))} has passed</span><span class="r-sub">Put this list away? You can look back at it anytime.</span></span>
        <button class="button secondary slim" type="button" data-archive>Archive</button></div></div>` : '')
      // Empty groups keep just their title and a 0.
      + section(`Ideas · ${ideas.length}`) + (ideas.length ? band(ideas.map(itemRow)) : '')
      + section(`Someone’s getting it · ${getting.length}`) + (getting.length ? band(getting.map(itemRow)) : '')
      + (bought.length ? section(`Purchased · ${bought.length}`) + band(bought.map(itemRow)) : '')
      + `<a class="button wide sticky-bottom primary" href="#item/new?list=${esc(id)}">+ Add to ${esc(l.name)}</a>`;
    return { html, bind(root) {
      bindRowActions(root);
      const arch = root.querySelector('[data-archive]');
      if (arch) arch.addEventListener('click', () => archiveWithUndo(l));
    } };
  }

  // ---------- Purchase details ----------
  function boughtForm(itemId, query) {
    const it = S.item(itemId);
    if (!it) return notFound('item');
    const l = S.list(it.list_id);
    const p = l && l.person_id ? S.person(l.person_id) : null;
    const existing = S.purchaseFor(it.id);
    const me = S.state.me;
    const others = S.otherUsers();
    const back = query.from === 'buy' ? '#buy' : query.from === 'list' ? `#list/${it.list_id}` : `#item/${it.id}`;
    // Who's getting it is the starting guess for who paid and who it's from.
    const ours = [me.email].concat(others.map((u) => u.email));
    const paidBy = (existing && existing.paid_by) || it.assignee || '';
    const knownPayer = !paidBy || ours.includes(paidBy);
    const giftFrom = it.assignee ? (ours.includes(it.assignee) ? 'Both of us' : it.assignee) : 'Both of us';
    const v = Object.assign({ price_paid: '', store: '', going_to: p ? p.name : '', gift_from: giftFrom, purchased_at: Dates.today() }, existing || {});
    if (existing && !existing.gift_from) v.gift_from = giftFrom;
    const payers = [{ value: me.email, label: `${me.name || 'Me'} (you)` }]
      .concat(others.map((u) => ({ value: u.email, label: u.name || u.email.split('@')[0] })))
      .concat([{ value: 'other', label: 'Someone else' }]);
    const fromChips = ['Both of us', me.name].concat(others.map((u) => u.name)).filter(Boolean);
    const html = `
      ${formHeader('Purchase details', back, it.name)}
      <form class="form body" novalidate>
        <fieldset><legend>Who paid <span class="optional">(optional)</span></legend>
          <div class="segmented">
            ${payers.map((x) => `<label><input type="radio" name="payer" value="${esc(x.value)}" ${(x.value === 'other' ? !knownPayer : x.value === paidBy) ? 'checked' : ''}><span>${esc(x.label)}</span></label>`).join('')}
          </div>
          <div class="field" data-other ${knownPayer ? 'hidden' : ''}><label for="other-payer">Their name</label><input id="other-payer" type="text" value="${esc(knownPayer ? '' : paidBy)}" placeholder="e.g. Grandma" autocomplete="off"></div>
        </fieldset>
        <div class="two-up">
          ${field('price', 'Price paid', v.price_paid === '' ? '' : String(v.price_paid), { inputmode: 'decimal', optional: true, placeholder: '$0.00' })}
          ${field('store', 'Store', v.store, { optional: true, placeholder: 'e.g. Target' })}
        </div>
        <fieldset class="card-fieldset"><legend>The gift</legend>
          ${field('going', 'Going to', v.going_to, { optional: true, placeholder: 'Who will open it' })}
          ${field('from', 'Gift from', v.gift_from, { hint: 'Change this if you bought it for someone else to give.' })}
          <div class="chips" role="group" aria-label="Gift from suggestions">${fromChips.map((c) => `<button type="button" class="chip" data-from="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        </fieldset>
        ${field('when', 'Date bought', v.purchased_at, { type: 'date' })}
        ${formError()}
        <button class="button wide" type="submit">${existing ? 'Save' : 'Save · mark purchased'}</button>
        ${existing ? '<button class="button danger wide" type="button" data-unmark>Not purchased after all</button>' : ''}
      </form>`;

    function bind(root) {
      const form = root.querySelector('form');
      const other = root.querySelector('[data-other]');
      form.querySelectorAll('input[name=payer]').forEach((r) => r.addEventListener('change', () => {
        other.hidden = form.querySelector('input[name=payer]:checked').value !== 'other';
        if (!other.hidden) root.querySelector('#other-payer').focus();
      }));
      root.querySelectorAll('[data-from]').forEach((b) => b.addEventListener('click', () => { form.from.value = b.dataset.from; }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const picked = form.querySelector('input[name=payer]:checked');
        let payer = picked ? picked.value : '';
        if (payer === 'other') payer = root.querySelector('#other-payer').value.trim();
        const price = form.price.value.trim();
        if (price && !/^\$?\s*[\d,]+(\.\d{1,2})?$/.test(price)) { showError(root, 'Price should be an amount like 27.50'); form.price.focus(); return; }
        S.markBought(it.id, {
          paid_by: payer, price_paid: price, store: form.store.value.trim(), going_to: form.going.value.trim(),
          gift_from: form.from.value.trim() || 'Both of us', purchased_at: form.when.value || Dates.today()
        });
        toast(existing ? 'Purchase details saved.' : `“${it.name}” marked purchased.`);
        location.hash = back;
      });
      const un = root.querySelector('[data-unmark]');
      if (un) un.addEventListener('click', () => {
        if (!confirm(`Mark “${it.name}” as not purchased? The purchase details will be cleared.`)) return;
        S.unmarkBought(it.id);
        toast(`“${it.name}” is back on the list.`);
        location.hash = query.from === 'buy' ? '#buy' : `#item/${it.id}`;
      });
    }
    return { html, bind };
  }

  // ---------- Price helpers ----------
  function searchUsageLine() {
    const u = S.state.priceSearch || {};
    if (!u.configured) return '';
    const left = Math.max(0, (u.limit || 0) - (u.used || 0));
    const warn = left <= Math.ceil((u.limit || 250) * 0.1);
    return `<span class="${warn ? 'warn-text' : ''}">Uses 1 of ${left} searches left this month${warn ? '. Running low' : ''}</span>`;
  }
  const MONEY_RE = /^\$?\s*[\d,]+(\.\d{1,2})?$/;
  const toNumber = (v) => Number(String(v).replace(/[$,\s]/g, ''));
  function shortUrl(u) { return String(u).replace(/^https?:\/\/(www\.)?/i, ''); }
  function checkedWhen(iso) {
    if (!iso) return '';
    const d = String(iso).slice(0, 10);
    return d === Dates.today() ? 'checked today' : `checked ${Dates.label(d, Dates.today())}`;
  }

  // ---------- The item page: add, view and edit in one ----------
  function offerKey(o) { return `${o.store}|${o.product_id || o.title || o.url}`.toLowerCase(); }

  function itemPage(id, query) {
    const it = id ? S.item(id) : null;
    if (id && !it) return notFound('item');
    const home = it ? S.list(it.list_id) : null;
    const archived = !!home && home.archived === true;
    // Archived lists aren't offered, except the one this item is already on.
    const lists = S.state.lists.concat(archived ? [home] : []).sort((a, b) => a.name.localeCompare(b.name));
    if (!lists.length) {
      return { html: `${header('Add an item', { meta: 'Items live on a list. Make a list first.' })}
        <a class="button wide primary" href="#list/new">+ New list</a>` };
    }
    const listId = it ? it.list_id : (lists.some((x) => x.id === query.list) ? query.list : lists[0].id);
    const l = S.list(listId);
    const me = S.state.me;
    const others = S.otherUsers();
    const ours = [me.email].concat(others.map((u) => u.email));
    const bought = !!(it && it.status === 'bought');
    const configured = !!(S.state.priceSearch || {}).configured;

    // Working copy of the links. price/fresh: a price read or typed here, not yet saved.
    const links = it ? S.linksFor(it.id).map((x) => ({ id: x.id, url: x.url, store: x.store, track: !!S.linkSource(x.id), saved: true, price: '', fresh: false })) : [];
    // Stores found by search: the ones watched now first (ticked), then search results.
    const watched = it ? S.shoppingSourcesFor(it.id).map((x) => ({ store: x.store, title: x.title, price: Number(x.current_price), product_id: x.product_id, url: x.url, note: 'Watching now' })) : [];
    const offerState = { offers: watched.slice(), looser: [], showLooser: false, checked: new Set(watched.map(offerKey)),
      searched: !!watched.length, query: it ? (it.search_query || it.name) : '' };
    const assignee = it ? it.assignee || '' : '';
    const typedAssignee = assignee && !ours.includes(assignee) ? assignee : '';
    const whoChips = [{ v: me.email, t: `${me.name || 'Me'} (you)` }].concat(others.map((u) => ({ v: u.email, t: u.name || u.email.split('@')[0] })))
      .concat([{ v: 'other', t: 'Someone else…' }, { v: '', t: 'Not yet' }]);
    const pressed = (v) => (v === 'other' ? !!typedAssignee : v === assignee && !typedAssignee);
    const added = it && it.created_at ? Dates.label(String(it.created_at).slice(0, 10), Dates.today()) : '';
    const target = it && it.target_price !== '' && it.target_price != null ? String(it.target_price) : '';
    const openWatch = !!(watched.length || query.find);

    const html = `
      <header class="hdr">
        <div class="hdr-top"><a class="crumb" href="#list/${esc(listId)}">${it ? '' : 'Adding to '}${l.person_id && S.person(l.person_id) ? `${esc(S.person(l.person_id).name)}<span class="dot" aria-hidden="true">•</span><span class="visually-hidden">, </span>` : ''}${esc(l.name)}</a>
          <a class="hdr-link" href="#list/${esc(listId)}">${it ? 'Close' : 'Cancel'}</a></div>
        <h1 class="visually-hidden">${it ? esc(it.name) : 'New item'}</h1>
        <label class="visually-hidden" for="name">Item name</label>
        <textarea id="name" class="name-input" rows="1" placeholder="What is it?" autocomplete="off">${esc(it ? it.name : '')}</textarea>
        ${it ? `<p class="hint">Added by ${esc(who(it.added_by))}${added ? ` · ${esc(added)}` : ''}</p>` : ''}
      </header>
      <form class="form body" novalidate>
        <fieldset><legend>Who’s getting it</legend>
          <div class="chips">${whoChips.map((c) => `<button type="button" class="chip" data-who="${esc(c.v)}" aria-pressed="${pressed(c.v)}">${esc(c.t)}</button>`).join('')}</div>
          <div class="field" data-who-other ${typedAssignee ? '' : 'hidden'}><label for="who-other">Their name</label>
            <input id="who-other" type="text" value="${esc(typedAssignee)}" placeholder="e.g. Grandma" autocomplete="off"></div>
        </fieldset>
        ${field('notes', 'Notes', it ? it.description : '', { textarea: true, rows: 3, placeholder: 'Size, color, the exact set…' })}
      </form>
      <div class="band" style="margin-top:16px">
        <label class="r" for="buynow" ${archived || bought ? 'hidden' : ''}><span class="r-main"><span class="r-title">On Buy now</span><span class="r-sub">Shortlist it to buy soon</span></span>
          <span class="switch"><input type="checkbox" role="switch" id="buynow" ${it && it.on_buy_now === true ? 'checked' : ''}><span></span></span></label>
        <label class="r" for="purchased"><span class="r-main"><span class="r-title">Purchased</span><span class="r-sub">Stays on the list, checked off</span></span>
          <span class="switch"><input type="checkbox" role="switch" id="purchased" ${bought ? 'checked' : ''}><span></span></span></label>
        ${bought ? row({ href: `#bought/${it.id}`, title: 'Purchase details', sub: S.purchaseFor(it.id) && S.purchaseFor(it.id).paid_by ? purchasedLine(it) : 'Who paid, price, store (optional)', right: SVG.chev }) : ''}
      </div>
      ${section('Links')}
      <div class="body" style="padding-top:0">
        <div class="stack" data-links></div>
        <div class="field"><label for="newlink">+ Add a link</label>
          <div class="mini-form"><input id="newlink" type="url" inputmode="url" placeholder="Paste a store link" autocomplete="off">
            <button type="button" class="button secondary slim" data-paste>Paste</button></div>
          <p class="hint" data-link-status role="status" aria-live="polite"></p></div>
      </div>
      ${bought ? '' : `${section('Price watch')}
      <div class="body" style="padding-top:0">
        <details class="watchbox" ${openWatch ? 'open' : ''}>
          <summary><span class="r-main"><span class="r-title">Find it at other stores</span><span class="r-sub" data-usage>${configured ? searchUsageLine() : 'Not set up yet'}</span></span>${SVG.chev}</summary>
          <div class="watchbox-body">
            ${configured ? `
              <label for="query" class="small muted-strong">Search stores for</label>
              <textarea id="query" rows="2" autocomplete="off" placeholder="Product name">${esc(offerState.query)}</textarea>
              <button type="button" class="button secondary wide" data-search>${offerState.searched ? 'Search again' : 'Search stores'}</button>
              <div data-offers aria-live="polite"></div>
              <p class="hint">Ticked stores join your links in the price watch.</p>`
            : '<p class="hint">Store search needs a SerpApi key in Script Properties. You can still track prices on your own links.</p>'}
          </div>
        </details>
        <div data-target ${target || openWatch ? '' : 'hidden'}>
          ${field('target', 'Target price', target, { inputmode: 'decimal', optional: true, placeholder: '$0.00', hint: 'You’ll see when any watched price is at or below this.' })}
        </div>
      </div>`}
      <div class="body">
        ${formError()}
        <button class="button wide" type="button" data-save>Save item</button>
        <div class="field-row"><label for="list">On list</label>
          <select id="list">${lists.map((x) => `<option value="${esc(x.id)}" ${x.id === listId ? 'selected' : ''}>${listName(x, { plain: true })}</option>`).join('')}</select></div>
        ${it ? '<button class="link-button wide danger-link" type="button" data-delete>Delete item</button>' : ''}
      </div>`;

    function bind(root) {
      const $ = (sel) => root.querySelector(sel);
      const nameEl = $('#name');
      const queryEl = $('#query');
      const offersEl = $('[data-offers]');
      const searchBtn = $('[data-search]');
      const linksEl = $('[data-links]');
      const linkStatus = $('[data-link-status]');
      const targetBox = $('[data-target]');
      let nameIsAuto = !it, queryIsAuto = !it;
      let whoValue = typedAssignee ? 'other' : assignee;
      // The name box grows to fit long product names; Enter doesn't add a line.
      const fit = () => { nameEl.style.height = 'auto'; nameEl.style.height = `${nameEl.scrollHeight + 2}px`; };
      nameEl.addEventListener('input', fit);
      nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
      requestAnimationFrame(fit);

      function setName(v) { if (v && (nameIsAuto || !nameEl.value.trim())) { nameEl.value = v; nameIsAuto = true; fit(); } }
      function setQuery(v) { if (queryEl && v && (queryIsAuto || !queryEl.value.trim())) { queryEl.value = v; queryIsAuto = true; } }

      // ----- who's getting it -----
      root.querySelectorAll('[data-who]').forEach((b) => b.addEventListener('click', () => {
        whoValue = b.dataset.who;
        root.querySelectorAll('[data-who]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        const other = $('[data-who-other]');
        other.hidden = whoValue !== 'other';
        if (!other.hidden) $('#who-other').focus();
      }));

      // ----- links -----
      function priceInfo(k) {
        if (k.fresh) return { price: k.price, note: k.price_note === 'entered' ? 'typed in' : 'from the page just now' };
        const src = k.saved ? S.linkSource(k.id) : null;
        if (src && Number(src.current_price) > 0) {
          return { price: src.current_price, note: [src.price_note === 'entered' ? 'typed in' : 'price on this page', checkedWhen(src.last_checked)].filter(Boolean).join(' · ') };
        }
        return { price: '', note: '' };
      }

      function linkCard(k, n) {
        const url = safeUrl(k.url);
        const info = priceInfo(k);
        const showTyping = k.track && (!info.price || k.typing);
        return `<div class="lnk" data-link="${n}">
          <div class="lnk-top"><span class="lnk-main"><span class="lnk-store">${esc(k.store || 'Link')}</span><span class="lnk-url">${esc(shortUrl(k.url))}</span></span>
            ${url ? `<a class="lnk-open" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(k.store || 'link')}">Open${ICONS.external}</a>` : ''}
            <button type="button" class="lnk-remove" data-remove aria-label="Remove the ${esc(k.store || '')} link">×</button></div>
          ${bought ? '' : `<label class="r"><span class="r-main"><span class="r-title">Track price</span></span>
            <span class="switch"><input type="checkbox" role="switch" data-track ${k.track ? 'checked' : ''} aria-label="Track the price at ${esc(k.store || 'this link')}"><span></span></span></label>
          ${k.track ? `<div class="lnk-price">
            ${info.price ? `<div class="lnk-price-row"><span class="big">${esc(money(info.price))}<small>${esc(info.note)}</small></span>
              <button type="button" class="button secondary slim" data-check>Check price</button></div>`
              : `<div class="lnk-price-row"><span class="r-sub" style="flex:1">${k.checking ? 'Checking the page…' : 'No price yet.'}</span>
              <button type="button" class="button secondary slim" data-check ${k.checking ? 'disabled' : ''}>Check price</button></div>`}
            ${k.msg ? `<p class="hint" role="status">${esc(k.msg)}</p>` : ''}
            ${showTyping ? `<div class="mini-form"><label class="visually-hidden" for="typed-${n}">Price you see</label>
              <input id="typed-${n}" inputmode="decimal" placeholder="Type the price, like 42.99" data-typed autocomplete="off">
              <button type="button" class="button secondary slim" data-settyped>Use it</button></div>`
              : '<button type="button" class="link-button" data-typeit style="align-self:flex-start;padding:0">Type the price instead</button>'}
          </div>` : ''}`}
        </div>`;
      }

      function anyTracking() { return links.some((k) => k.track) || offerState.checked.size > 0; }
      function updateTarget() { if (targetBox && anyTracking()) targetBox.hidden = false; }

      function drawLinks() {
        linksEl.innerHTML = links.length ? links.map(linkCard).join('') : '<p class="hint" style="margin:0">No links yet. Paste one from a store’s page.</p>';
        linksEl.querySelectorAll('[data-link]').forEach((card) => {
          const k = links[Number(card.dataset.link)];
          card.querySelector('[data-remove]').addEventListener('click', () => { links.splice(links.indexOf(k), 1); drawLinks(); });
          const track = card.querySelector('[data-track]');
          if (track) track.addEventListener('change', () => {
            k.track = track.checked; k.msg = '';
            drawLinks(); updateTarget();
            if (k.track && !priceInfo(k).price) checkPrice(k);
          });
          const chk = card.querySelector('[data-check]');
          if (chk) chk.addEventListener('click', () => checkPrice(k));
          const typeit = card.querySelector('[data-typeit]');
          if (typeit) typeit.addEventListener('click', () => { k.typing = true; drawLinks(); const t = linksEl.querySelector(`[data-link="${links.indexOf(k)}"] [data-typed]`); if (t) t.focus(); });
          const typed = card.querySelector('[data-typed]');
          const use = card.querySelector('[data-settyped]');
          if (use) {
            const apply = () => setTyped(k, typed.value.trim());
            use.addEventListener('click', apply);
            typed.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
          }
        });
      }

      async function checkPrice(k) {
        k.checking = true; k.msg = ''; drawLinks();
        try {
          if (k.saved && !k.urlChanged) {
            const d = await S.checkLinkPrice(k.id);
            k.fresh = false;
            k.msg = d.found ? '' : 'The store didn’t share its price. Type the price you see.';
            if (!d.found) k.typing = true;
          } else {
            const d = await S.lookupLink(k.url);
            if (d.price) Object.assign(k, { price: d.price, price_note: 'page', fresh: true });
            else { k.msg = 'The store didn’t share its price. Type the price you see.'; k.typing = true; }
          }
        } catch (e) {
          k.msg = `Couldn’t check: ${e.message}`;
        }
        k.checking = false; drawLinks();
      }

      async function setTyped(k, raw) {
        if (!MONEY_RE.test(raw) || !(toNumber(raw) > 0)) { k.msg = 'Type an amount like 42.99'; drawLinks(); return; }
        const price = toNumber(raw);
        k.typing = false; k.msg = '';
        if (k.saved && !k.urlChanged) {
          Object.assign(k, { price, price_note: 'entered', fresh: true });
          drawLinks();
          try { await S.setLinkPrice(k.id, price); k.fresh = false; } catch (e) { k.msg = `Couldn’t save the price: ${e.message}`; }
          drawLinks();
        } else {
          Object.assign(k, { price, price_note: 'entered', fresh: true });
          drawLinks();
        }
      }

      let lookupFor = '';
      async function addLink(raw) {
        const m = String(raw || '').match(/https?:\/\/\S+/);
        if (!m) { linkStatus.textContent = 'That doesn’t look like a link. It should start with https://'; return; }
        const url = m[0];
        if (links.some((k) => k.url === url)) { linkStatus.textContent = 'That link is already here.'; $('#newlink').value = ''; return; }
        const store = Links.storeOf(url);
        const k = { id: S.uuid(), url, store: store ? store.name : '', track: false, saved: false, price: '', fresh: false };
        links.push(k);
        $('#newlink').value = '';
        drawLinks();
        const fromAddress = Links.nameFromUrl(url);
        setName(fromAddress); setQuery(nameEl.value.trim());
        lookupFor = url;
        linkStatus.textContent = 'Reading the link…';
        try {
          const d = await S.lookupLink(url);
          if (d.finalUrl && d.finalUrl !== url) { const st = Links.storeOf(d.finalUrl); if (st) k.store = st.name; }
          if (d.price) Object.assign(k, { price: d.price, price_note: 'page', fresh: true });
          const better = d.title || (!fromAddress && d.finalUrl ? Links.nameFromUrl(d.finalUrl) : '');
          if (better) { setName(better); setQuery(better); }
          if (lookupFor === url) {
            linkStatus.textContent = d.title ? `Found: ${d.title}${d.price ? ` · ${money(d.price)}` : ''}` : better || fromAddress
              ? 'The store didn’t share its page title, so the name comes from the link. Check it reads right.'
              : 'Couldn’t read this link. Type the product name.';
          }
        } catch (e) {
          if (lookupFor === url) linkStatus.textContent = fromAddress ? 'Name taken from the link. Check it reads right.' : 'Couldn’t read this link. Type the product name.';
        }
        drawLinks();
      }

      $('[data-paste]').addEventListener('click', async () => {
        try {
          const text = (await navigator.clipboard.readText()).trim();
          if (!/https?:\/\//.test(text)) { linkStatus.textContent = 'There’s no link on the clipboard. Copy one first.'; return; }
          addLink(text);
        } catch (e) {
          linkStatus.textContent = 'Couldn’t read the clipboard. Tap the box and paste instead.';
          $('#newlink').focus();
        }
      });
      const newlink = $('#newlink');
      newlink.addEventListener('paste', () => setTimeout(() => { if (newlink.value.trim()) addLink(newlink.value); }, 0));
      newlink.addEventListener('change', () => { if (newlink.value.trim()) addLink(newlink.value); });
      newlink.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (newlink.value.trim()) addLink(newlink.value); } });
      nameEl.addEventListener('input', () => { nameIsAuto = false; if (queryEl && (queryIsAuto || !queryEl.value.trim())) { setQuery(nameEl.value.trim()); queryIsAuto = true; } });

      // ----- store search -----
      function offerRow(o, n) {
        return `
              <label class="r offer">
                <input type="checkbox" data-offer="${n}" ${offerState.checked.has(offerKey(o)) ? 'checked' : ''}>
                <span class="r-main"><span class="r-title">${esc(o.store)}${o.yourLink ? ' <span class="badge">Your link</span>' : ''}</span>
                  <span class="r-sub clamp">${esc([o.note, o.title].filter(Boolean).join(' · '))}</span></span>
                <span class="r-end">${esc(money(o.price))}${o.old_price ? `<span class="was">was ${esc(money(o.old_price))}</span>` : ''}</span>
              </label>`;
      }
      function drawOffers() {
        if (!offersEl) return;
        if (searchBtn) searchBtn.textContent = offerState.searched ? 'Search again' : 'Search stores';
        if (!offerState.searched) { offersEl.innerHTML = ''; return; }
        const shown = offerState.showLooser ? offerState.offers.concat(offerState.looser) : offerState.offers;
        offersEl.innerHTML = (shown.length ? `
          <fieldset class="offers"><legend class="small muted-strong">Choose stores to watch</legend>
            <div class="band" style="border:1px solid var(--line);border-radius:14px;overflow:hidden">${shown.map(offerRow).join('')}</div>
          </fieldset>`
          : '<p class="hint">No close matches at stores. Try different search words.</p>')
          + (offerState.looser.length && !offerState.showLooser
            ? `<button type="button" class="link-button" data-looser>Show ${plural(offerState.looser.length, 'looser match', 'looser matches')}</button>` : '');
        offersEl.querySelectorAll('[data-offer]').forEach((cb) => cb.addEventListener('change', () => {
          const o = shown[Number(cb.dataset.offer)];
          if (cb.checked) offerState.checked.add(offerKey(o)); else offerState.checked.delete(offerKey(o));
          updateTarget();
        }));
        const more = offersEl.querySelector('[data-looser]');
        if (more) more.addEventListener('click', () => { offerState.showLooser = true; drawOffers(); });
      }

      async function runSearch() {
        const q = (queryEl.value || nameEl.value).trim();
        if (!q) { showError(root, 'Add a name or a link first, then search stores.'); nameEl.focus(); return; }
        showError(root, '');
        offersEl.innerHTML = '<p class="hint" role="status"><strong>Searching stores…</strong></p>';
        searchBtn.disabled = true;
        try {
          const d = await S.searchPrices(q);
          const keep = offerState.offers.concat(offerState.looser).filter((o) => offerState.checked.has(offerKey(o)));
          const seen = new Set(keep.map(offerKey));
          const ranked = Links.rankOffers(d.offers.filter((o) => !seen.has(offerKey(o))), q, links.length ? links[0].url : '', offerKey);
          offerState.offers = keep.concat(ranked.offers);
          offerState.looser = ranked.looser;
          offerState.showLooser = false;
          // A store that's already one of our links is watched there; don't tick it twice.
          const ourStores = links.filter((k) => k.track && k.store).map((k) => String(k.store).toLowerCase());
          const ours = (key) => ourStores.some((st) => key.split('|')[0].startsWith(st));
          if (!keep.length) ranked.suggested.forEach((k) => { if (!ours(k)) offerState.checked.add(k); });
          offerState.searched = true;
          offerState.query = d.query;
          queryEl.value = d.query;
          const usage = $('[data-usage]');
          if (usage) usage.innerHTML = searchUsageLine();
        } catch (e) {
          offersEl.innerHTML = '';
          showError(root, e.message);
        }
        searchBtn.disabled = false;
        drawOffers(); updateTarget();
      }
      if (queryEl) {
        queryEl.addEventListener('input', () => { queryIsAuto = false; });
        queryEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } });
      }
      if (searchBtn) searchBtn.addEventListener('click', runSearch);

      // ----- save / delete -----
      $('[data-save]').addEventListener('click', () => {
        const name = nameEl.value.trim();
        if (!name) { showError(root, 'Please give the item a name.'); nameEl.focus(); return; }
        let who = whoValue;
        if (who === 'other') who = $('#who-other').value.trim();
        const targetEl = $('#target');
        const target = targetEl ? targetEl.value.trim() : '';
        if (target && !MONEY_RE.test(target)) { showError(root, 'Target price should be an amount like 38 or 38.50'); targetEl.focus(); return; }
        const newList = $('#list').value;
        const fields = { list_id: newList, name, description: $('#notes').value.trim(), assignee: who,
          on_buy_now: $('#buynow').checked, target_price: target,
          links: links.map((k) => ({ id: k.id, url: k.url, store: k.store, track: !!k.track && !bought,
            price: k.fresh ? k.price : '', price_note: k.price_note || 'page' })) };
        if (!bought && (offerState.searched || watched.length)) {
          fields.sources = offerState.offers.concat(offerState.looser).filter((o) => offerState.checked.has(offerKey(o)))
            .map((o) => ({ store: o.store, title: o.title, price: o.price, product_id: o.product_id, url: o.url }));
          fields.search_query = offerState.query;
        }
        const wantBought = $('#purchased').checked;
        Promise.resolve(S.saveItem(Object.assign({}, it || {}, fields))).then((r) => {
          if (wantBought && !bought) {
            S.markBought(r.id, quickPurchase(r, newList));
          } else if (!wantBought && bought) {
            S.unmarkBought(r.id);
          }
          if (!it) toast(`Added to ${S.list(newList).name}.`);
          location.hash = `#list/${newList}`;
        });
      });
      $('#purchased').addEventListener('change', (e) => {
        if (e.target.checked || !bought) return;
        const pur = S.purchaseFor(it.id);
        if (pur && (pur.paid_by || pur.price_paid !== '' || pur.store) &&
            !confirm(`Mark “${it.name}” as not purchased? Its purchase details will be cleared when you save.`)) e.target.checked = true;
      });
      const del = $('[data-delete]');
      if (del) del.addEventListener('click', async () => {
        const backTo = it.list_id;
        const undo = await S.deleteItem(it.id);
        toast(`“${it.name}” deleted.`, { label: 'Undo', run: undo });
        location.hash = `#list/${backTo}`;
      });

      drawLinks();
      drawOffers();
      if (!it) nameEl.focus();
      if (query.find && searchBtn) runSearch();
    }
    return { html, bind };
  }

  // ---------- Buy now ----------
  function buyTab() {
    const today = Dates.today();
    const data = S.state;
    const cards = Occasions.upcoming(data, today, 2);
    const all = Occasions.buyNowGroups(data, today);
    const groups = all.filter((g) => g.items.length);
    const countdowns = cards.length ? `<div class="countdowns">${cards.map((c) => `
        <div class="countdown">
          <span class="countdown-when">${esc(Dates.countdown(c.days).replace(/^in /, 'In '))}</span>
          <span class="countdown-title">${esc(c.title)}</span>
          <span class="countdown-sub">${esc(Dates.label(c.ymd, today))} · ${c.toBuy || c.bought ? `${c.toBuy} to buy${c.bought ? ` · ${c.bought} done` : ''}` : 'nothing shortlisted'}</span>
        </div>`).join('')}</div>` : '';
    const html = header('Buy now', { meta: 'Your shortlist from every list', extra: countdowns })
      + (groups.length ? groups.map((g) => section(`${esc(g.title)}${g.ymd ? ` · ${esc(Dates.label(g.ymd, today))}` : ''}`,
        g.spent ? `<span class="sec-end">Spent ${esc(money(g.spent))}</span>` : (g.days !== null && g.days < 0 ? '<span class="sec-end">Passed</span>' : ''))
        + band(g.items.map(({ item, list }) => row({ href: `#item/${item.id}`, title: esc(item.name),
          sub: statusLine(item, { prefix: listName(list, { plain: true }), showUnassigned: true }),
          right: starButton(item) + tickButton(item) })))).join('')
        : section(all.length ? 'All purchased' : 'Nothing shortlisted yet') + band([], 'Open a list and tap the star on the items you want to buy soon.')
          + '<a class="button secondary wide primary" href="#lists">Go to your lists</a>');
    return { html, bind: (root) => bindRowActions(root, { undo: true }) };
  }

  // ---------- Ideas ----------
  function ideasTab() {
    const me = S.state.me || {};
    const html = header('Ideas', { meta: 'Ask when you want some' })
      + section('Ask for ideas')
      + band([], 'Coming in a later update: ideas for a person, a list, or just brainstorming.')
      + section('Account')
      + `<div class="band"><div class="r"><span class="r-main"><span class="r-title">${esc(me.name || '')}</span>
          <span class="r-sub">${esc(me.email || '')} · ${Auth.mode === 'device' ? 'This phone is set up with a setup link.' : 'Signed in with Google.'}</span></span></div>
        <div class="r"><button class="link-button" type="button" data-action="signout">${esc(Auth.signOutLabel)}</button></div></div>`;
    return { html };
  }

  window.Views = { listsTab, archivedView, peopleTab, personView, personForm, dateForm, listForm, listView, itemPage, boughtForm, buyTab, ideasTab };
})();

// The app's screens. Each view returns { html, bind(root) }.
(function () {
  const { esc, safeUrl, initials, ICONS, sharingLabel, backLink, toast } = UI;
  const S = Store;

  // ---------- small pieces ----------
  function money(n) {
    if (n === '' || n === null || n === undefined || isNaN(Number(n))) return '';
    return '$' + Number(n).toFixed(2).replace(/\.00$/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function boughtLine(i) {
    const p = S.purchaseFor(i.id);
    if (!p) return 'Bought';
    return ['Bought', `paid by ${esc(S.nameOf(p.paid_by))}`, p.price_paid !== '' ? esc(money(p.price_paid)) : '',
      p.store ? `at ${esc(p.store)}` : ''].filter(Boolean).join(' · ').replace('Bought · paid', 'Paid');
  }

  function buyNowButton(i) {
    const on = i.on_buy_now === true;
    return `<button type="button" class="pill-toggle" data-buynow="${esc(i.id)}" aria-pressed="${on}">${on ? '★ On Buy now' : '☆ Buy now'}</button>`;
  }
  function when(o) {
    if (!o) return '';
    return `${esc(Dates.label(o.ymd, Dates.today()))} · ${esc(Dates.countdown(o.days))}`;
  }

  function personLine(p) {
    const next = S.personNextDate(p.id);
    const n = S.listsFor(p.id).length;
    const parts = [next ? `Next: ${esc(next.label || 'date')} ${esc(Dates.label(next.ymd, Dates.today()))}` : 'No dates yet',
      `${n} list${n === 1 ? '' : 's'}`];
    return parts.join(' · ');
  }

  function listLine(l) {
    const p = l.person_id ? S.person(l.person_id) : null;
    const d = S.listDate(l);
    const n = S.itemsIn(l.id).filter((i) => i.status !== 'bought').length;
    return [p ? `For ${esc(p.name)}` : 'No person', d ? esc(Dates.label(d.ymd, Dates.today())) : '',
      `${n} idea${n === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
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
      <input type="checkbox" role="switch" id="${id}" ${on ? 'checked' : ''} ${opts.disabled ? 'disabled' : ''}>
    </label>`;
  }

  function formError() { return '<p class="message" role="alert" data-error></p>'; }
  function showError(root, msg) { const el = root.querySelector('[data-error]'); if (el) el.textContent = msg; }

  function notFound(what) {
    return { html: `${backLink('#lists', 'Lists')}<div class="card empty"><strong>That ${esc(what)} isn’t here</strong><span class="muted">It may have been deleted, or isn’t shared with you.</span></div>` };
  }

  // ---------- Lists tab ----------
  function listsTab() {
    const people = [...S.state.people].sort((a, b) => a.name.localeCompare(b.name));
    const lists = [...S.state.lists].sort((a, b) => {
      const da = S.listDate(a), db = S.listDate(b);
      const ka = da && da.days >= 0 ? da.days : 1e9, kb = db && db.days >= 0 ? db.days : 1e9;
      return ka - kb || a.name.localeCompare(b.name);
    });
    const html = `
      <div class="view-header"><h1>Lists</h1></div>
      <div class="section-head"><h2 class="section-label">People</h2><a href="#person/new">+ Add person</a></div>
      ${people.length ? `<div class="stack">${people.map((p) => `
        <a class="row-card" href="#person/${esc(p.id)}">
          <span class="avatar" aria-hidden="true">${esc(initials(p.name))}</span>
          <span class="row-main"><span class="row-title">${esc(p.name)}</span><span class="row-sub">${personLine(p)}</span></span>
          ${sharingLabel(p)}
        </a>`).join('')}</div>`
        : `<div class="card empty"><strong>No people yet</strong><span class="muted">Add the people you buy for, with their birthdays and what they like.</span></div>`}
      <div class="section-head"><h2 class="section-label">All lists</h2><a href="#list/new">+ New list</a></div>
      ${lists.length ? `<div class="group">${lists.map((l) => `
        <a class="group-row" href="#list/${esc(l.id)}">
          <span class="row-main"><span class="row-title">${esc(l.name)}</span><span class="row-sub">${listLine(l)}</span></span>
          ${sharingLabel(l)}
        </a>`).join('')}</div>`
        : `<div class="card empty"><strong>No lists yet</strong><span class="muted">A list can be for a person (like a birthday) or for anything (like teacher gifts).</span></div>`}`;
    return { html };
  }

  // ---------- Person profile ----------
  function personView(id) {
    const p = S.person(id);
    if (!p) return notFound('person');
    const dates = S.datesFor(id).map((d) => ({ d, o: Dates.nextOccurrence(d.date, d.repeats, Dates.today()) }))
      .sort((a, b) => (a.o || '').localeCompare(b.o || ''));
    const lists = S.listsFor(id);
    const about = [['Likes', p.likes], ['Sizes', p.sizes], ['Has', p.has], ['Avoid', p.avoid]].filter(([, v]) => v);
    const mine = S.isMine(p);
    const html = `
      <div class="view-header">${backLink('#lists', 'Lists')}<a class="text-link" href="#person/${esc(id)}/edit">Edit</a></div>
      <div class="person-head"><span class="avatar large" aria-hidden="true">${esc(initials(p.name))}</span><h1>${esc(p.name)}</h1></div>
      ${mine ? sharingSwitch('share-person', p.visibility === 'shared',
        { hint: p.visibility === 'shared' ? 'You both see this profile and its lists.' : 'Only you see this profile and its lists.' })
        : `<p class="muted">${sharingLabel(p)} · Added by ${esc(S.nameOf(p.owner_email))}</p>`}
      <div class="section-head"><h2 class="section-label">Dates</h2><a href="#date/new?person=${esc(id)}">+ Add date</a></div>
      ${dates.length ? `<div class="group">${dates.map(({ d, o }) => `
        <a class="group-row" href="#date/${esc(d.id)}/edit">
          <span class="row-main"><span class="row-title">${esc(d.label)}</span><span class="row-sub">${d.repeats === 'yearly' ? 'Every year' : 'One time'}${o ? ` · ${esc(Dates.countdown(Dates.daysBetween(Dates.today(), o)))}` : ''}</span></span>
          <span class="row-end">${esc(Dates.label(o || d.date, Dates.today()))}</span>
        </a>`).join('')}</div>`
        : `<div class="card empty"><span class="muted">Add a birthday or another date to see it coming up.</span></div>`}
      <h2 class="section-label">About them</h2>
      ${about.length ? `<dl class="about card">${about.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
        : `<div class="card empty"><span class="muted">Add what they like, sizes, what they already have and what to avoid. <a href="#person/${esc(id)}/edit">Add details</a></span></div>`}
      <div class="section-head"><h2 class="section-label">Lists for ${esc(p.name)}</h2><a href="#list/new?person=${esc(id)}">+ New list</a></div>
      ${lists.length ? `<div class="group">${lists.map((l) => `
        <a class="group-row" href="#list/${esc(l.id)}"><span class="row-main"><span class="row-title">${esc(l.name)}</span><span class="row-sub">${listLine(l)}</span></span>${sharingLabel(l)}</a>`).join('')}</div>`
        : `<div class="card empty"><span class="muted">No lists for ${esc(p.name)} yet.</span></div>`}
      <button class="button secondary wide" type="button" disabled aria-describedby="ideas-later">Get ideas for ${esc(p.name)}</button>
      <p class="hint center" id="ideas-later">Gift ideas arrive in a later update.</p>`;

    function bind(root) {
      const sw = root.querySelector('#share-person');
      if (sw) sw.addEventListener('change', () => {
        if (!sw.checked && S.listsFor(id).length &&
            !confirm(`Make ${p.name} “Only me”? Their ${S.listsFor(id).length} list(s) will become “Only me” too.`)) {
          sw.checked = true; return;
        }
        S.savePerson(Object.assign({}, p, { visibility: sw.checked ? 'shared' : 'private' }));
        toast(sw.checked ? `${p.name} is now shared.` : `${p.name} is now “Only me”.`);
      });
    }
    return { html, bind };
  }

  // ---------- Person form ----------
  function personForm(id, query) {
    const p = id ? S.person(id) : null;
    if (id && !p) return notFound('person');
    const v = p || { name: '', likes: '', sizes: '', has: '', avoid: '', visibility: 'shared' };
    const canShare = !p || S.isMine(p);
    const html = `
      <div class="view-header">${backLink(p ? `#person/${p.id}` : (query.then === 'list' ? '#list/new' : '#lists'), 'Cancel')}</div>
      <h1>${p ? `Edit ${esc(p.name)}` : 'Add a person'}</h1>
      <form class="form" novalidate>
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
        const row = await S.savePerson(Object.assign({}, p || {}, {
          name, likes: fd.get('likes'), sizes: fd.get('sizes'), has: fd.get('has'), avoid: fd.get('avoid'),
          visibility: sw ? (sw.checked ? 'shared' : 'private') : v.visibility
        }));
        location.hash = query.then === 'list' ? `#list/new?person=${row.id}` : `#person/${row.id}`;
      });
      const del = root.querySelector('[data-delete]');
      if (del) del.addEventListener('click', () => {
        const lists = S.listsFor(p.id);
        const items = lists.reduce((n, l) => n + S.itemsIn(l.id).length, 0);
        const parts = [`${S.datesFor(p.id).length} date(s)`, `${lists.length} list(s)`, `${items} item(s)`];
        if (!confirm(`Delete ${p.name}? This also deletes their ${parts.join(', ')}. This can’t be undone.`)) return;
        S.deletePerson(p.id).catch(() => {});
        toast(`${p.name} deleted.`);
        location.hash = '#lists';
      });
    }
    return { html, bind };
  }

  // ---------- Date form ----------
  function dateForm(id, query) {
    const d = id ? S.date(id) : null;
    if (id && !d) return notFound('date');
    const personId = d ? d.person_id : query.person;
    const p = S.person(personId);
    if (!p) return notFound('person');
    const v = d || { label: '', date: '', repeats: 'yearly' };
    const html = `
      <div class="view-header">${backLink(`#person/${p.id}`, 'Cancel')}</div>
      <h1>${d ? 'Edit date' : `Add a date for ${esc(p.name)}`}</h1>
      <form class="form" novalidate>
        ${field('label', 'What’s the date?', v.label, { required: true, placeholder: 'e.g. Birthday' })}
        <div class="chips" role="group" aria-label="Suggestions">
          ${['Birthday', 'Anniversary', 'Graduation', 'Name day'].map((s) => `<button type="button" class="chip" data-label="${s}">${s}</button>`).join('')}
        </div>
        ${field('date', 'Date', v.date, { type: 'date', required: true })}
        <fieldset class="radios"><legend>Repeats</legend>
          <label><input type="radio" name="repeats" value="yearly" ${v.repeats === 'yearly' ? 'checked' : ''}> Every year</label>
          <label><input type="radio" name="repeats" value="once" ${v.repeats !== 'yearly' ? 'checked' : ''}> One time</label>
        </fieldset>
        ${formError()}
        <button class="button wide" type="submit">${d ? 'Save' : 'Add date'}</button>
        ${d ? '<button class="button danger wide" type="button" data-delete>Delete date</button>' : ''}
      </form>`;

    function bind(root) {
      const form = root.querySelector('form');
      root.querySelectorAll('[data-label]').forEach((b) => b.addEventListener('click', () => {
        form.label.value = b.dataset.label;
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
        choice: l ? (l.date_id ? `date:${l.date_id}` : (l.date ? 'custom' : 'none')) : null,
        custom: { date: l && !l.date_id ? l.date : '', label: l && !l.date_id ? l.date_label : '', yearly: false },
        visibility: l ? l.visibility : null };
    }
    const dr = listDraft;
    const p = dr.person_id ? S.person(dr.person_id) : null;
    const pDates = p ? S.datesFor(p.id) : [];
    if (!dr.choice) dr.choice = pDates.length ? `date:${pDates[0].id}` : 'none';
    if (dr.choice.startsWith('date:') && !pDates.some((x) => `date:${x.id}` === dr.choice)) dr.choice = 'none';
    const personPrivate = p && p.visibility === 'private';
    const shared = personPrivate ? false : (dr.visibility ? dr.visibility === 'shared' : (p ? p.visibility === 'shared' : true));
    const canChangeSharing = !l || S.isMine(l);
    const people = [...S.state.people].sort((a, b) => a.name.localeCompare(b.name));

    const html = `
      <div class="view-header">${backLink(l ? `#list/${l.id}` : (p ? `#person/${p.id}` : '#lists'), 'Cancel')}</div>
      <h1>${l ? 'Edit list' : 'New list'}</h1>
      <form class="form" novalidate>
        ${field('name', 'Name', dr.name, { required: true, placeholder: 'e.g. Birthday' })}
        <fieldset class="chips-field"><legend>For</legend>
          <div class="chips">
            ${people.map((x) => `<button type="button" class="chip" data-person="${esc(x.id)}" aria-pressed="${x.id === dr.person_id}">${esc(x.name)}</button>`).join('')}
            <button type="button" class="chip" data-person="" aria-pressed="${!dr.person_id}">No person</button>
            <a class="chip dashed" href="#person/new?then=list">+ New person</a>
          </div>
        </fieldset>
        <fieldset class="radios"><legend>${p ? `Date · use one of ${esc(p.name)}’s dates` : 'Date'}</legend>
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
        if (dr.choice && dr.choice.startsWith('date:')) payload.date_id = dr.choice.slice(5);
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
  let listFilter = 'all';
  /** Called when arriving at a list from another screen, so it opens on "All". */
  function resetListFilter() { listFilter = 'all'; }

  function itemCard(i, from) {
    const bought = i.status === 'bought';
    const url = safeUrl(i.url);
    return `
        <div class="item-card ${bought ? 'is-bought' : ''}">
          <div class="item-top">
            <a class="item-main" href="#item/${esc(i.id)}/edit">
              <span class="row-title">${esc(i.name)}</span>
              ${i.description ? `<span class="row-sub clamp">${esc(i.description)}</span>` : ''}
              <span class="row-sub">${bought ? boughtLine(i) : `${url ? 'Link only' : 'No link'} · Added by ${esc(S.nameOf(i.added_by))}`}</span>
            </a>
            ${url ? `<a class="open-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="Open link for ${esc(i.name)}">Open${ICONS.external}</a>` : ''}
          </div>
          <div class="item-actions">
            ${bought ? `<a class="pill-toggle" href="#bought/${esc(i.id)}?from=${from}">Edit purchase</a>`
              : `${buyNowButton(i)}<a class="pill-toggle" href="#bought/${esc(i.id)}?from=${from}">Bought</a>`}
          </div>
        </div>`;
  }

  function bindItemActions(root) {
    root.querySelectorAll('[data-buynow]').forEach((b) => b.addEventListener('click', () => {
      const it = S.item(b.dataset.buynow);
      const on = !(it.on_buy_now === true);
      S.setBuyNow(it.id, on);
      toast(on ? `“${it.name}” is on Buy now.` : `“${it.name}” is off Buy now.`);
    }));
  }

  function listView(id) {
    const l = S.list(id);
    if (!l) return notFound('list');
    const p = l.person_id ? S.person(l.person_id) : null;
    const d = S.listDate(l);
    const all = S.itemsIn(id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const open = all.filter((i) => i.status !== 'bought');
    const bought = all.filter((i) => i.status === 'bought');
    const onBuyNow = open.filter((i) => i.on_buy_now === true);
    const shown = listFilter === 'bought' ? bought : listFilter === 'buynow' ? onBuyNow : open.concat(bought);
    const empty = { all: 'No ideas yet. Add the first one below.', buynow: 'Nothing from this list is on Buy now. Tap “☆ Buy now” on an item to shortlist it.', bought: 'Nothing bought yet.' }[listFilter];
    const html = `
      <div class="view-header">${backLink(p ? `#person/${p.id}` : '#lists', p ? p.name : 'Lists')}<a class="text-link" href="#list/${esc(id)}/edit">Edit</a></div>
      <h1>${esc(l.name)}</h1>
      <p class="muted">${p ? `For <a href="#person/${esc(p.id)}">${esc(p.name)}</a>` : 'No person'} · ${sharingLabel(l)} · ${open.length} idea${open.length === 1 ? '' : 's'}</p>
      <a class="date-button" href="#list/${esc(id)}/edit">${ICONS.calendar}${d ? `<span><strong>${esc(Dates.label(d.ymd, Dates.today()))}</strong> · ${esc(Dates.countdown(d.days))}${d.label ? ` · ${esc(d.label)}` : ''}</span><span class="text-link">Edit date</span>` : '<span>No date</span><span class="text-link">Add a date</span>'}</a>
      <div class="filters" role="group" aria-label="Show">
        <button type="button" data-filter="all" aria-pressed="${listFilter === 'all'}">All (${all.length})</button>
        <button type="button" data-filter="buynow" aria-pressed="${listFilter === 'buynow'}">Buy now (${onBuyNow.length})</button>
        <button type="button" data-filter="bought" aria-pressed="${listFilter === 'bought'}">Bought (${bought.length})</button>
      </div>
      ${shown.length ? `<div class="stack">${shown.map((i) => itemCard(i, 'list')).join('')}</div>`
        : `<div class="card empty"><span class="muted">${empty}</span></div>`}
      <a class="button wide sticky-bottom" href="#item/new?list=${esc(id)}">+ Add to ${esc(l.name)}</a>`;

    function bind(root, rerender) {
      root.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { listFilter = b.dataset.filter; rerender(); }));
      bindItemActions(root);
    }
    return { html, bind };
  }

  // ---------- Mark as bought ----------
  function boughtForm(itemId, query) {
    const it = S.item(itemId);
    if (!it) return notFound('item');
    const l = S.list(it.list_id);
    const p = l && l.person_id ? S.person(l.person_id) : null;
    const existing = S.purchaseFor(it.id);
    const me = S.state.me;
    const others = S.otherUsers();
    const back = query.from === 'buy' ? '#buy' : `#list/${it.list_id}`;
    const paidBy = existing ? existing.paid_by : me.email;
    const knownPayer = [me.email].concat(others.map((u) => u.email)).includes(paidBy);
    const v = existing || { price_paid: '', store: '', going_to: p ? p.name : '', gift_from: 'Both of us', purchased_at: Dates.today() };
    const payers = [{ value: me.email, label: `${me.name || 'Me'} (you)` }]
      .concat(others.map((u) => ({ value: u.email, label: u.name || u.email.split('@')[0] })))
      .concat([{ value: 'other', label: 'Someone else' }]);
    const fromChips = ['Both of us', me.name].concat(others.map((u) => u.name)).filter(Boolean);
    const html = `
      <div class="view-header">${backLink(back, 'Cancel')}<span class="muted small">From <strong>${esc(l ? l.name : '')}</strong></span></div>
      <h1>${existing ? 'Edit purchase' : 'Mark as bought'}</h1>
      <p class="lede">${esc(it.name)}</p>
      <form class="form" novalidate>
        <fieldset><legend>Who paid</legend>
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
        <button class="button wide" type="submit">${existing ? 'Save' : 'Save · stop watching price'}</button>
        ${existing ? '<button class="button danger wide" type="button" data-unmark>Not bought after all</button>' : ''}
      </form>`;

    function bind(root) {
      const form = root.querySelector('form');
      const other = root.querySelector('[data-other]');
      form.querySelectorAll('input[name=payer]').forEach((r) => r.addEventListener('change', () => {
        other.hidden = form.payer.value !== 'other';
        if (!other.hidden) root.querySelector('#other-payer').focus();
      }));
      root.querySelectorAll('[data-from]').forEach((b) => b.addEventListener('click', () => { form.from.value = b.dataset.from; }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        let payer = form.payer.value;
        if (payer === 'other') {
          payer = root.querySelector('#other-payer').value.trim();
          if (!payer) { showError(root, 'Please say who paid.'); return; }
        }
        const price = form.price.value.trim();
        if (price && !/^\$?\s*[\d,]+(\.\d{1,2})?$/.test(price)) { showError(root, 'Price should be an amount like 27.50'); form.price.focus(); return; }
        S.markBought(it.id, {
          paid_by: payer, price_paid: price, store: form.store.value.trim(), going_to: form.going.value.trim(),
          gift_from: form.from.value.trim() || 'Both of us', purchased_at: form.when.value || Dates.today()
        });
        toast(existing ? 'Purchase updated.' : `“${it.name}” marked bought.`);
        location.hash = back;
      });
      const un = root.querySelector('[data-unmark]');
      if (un) un.addEventListener('click', () => {
        if (!confirm(`Mark “${it.name}” as not bought? The purchase details will be cleared.`)) return;
        S.unmarkBought(it.id);
        toast(`“${it.name}” is back on the list.`);
        location.hash = back;
      });
    }
    return { html, bind };
  }

  // ---------- Item form ----------
  function nameFromUrl(url) {
    try {
      const u = new URL(url);
      const seg = u.pathname.split('/').filter((s) => s && !/^(dp|p|ip|product|products|item|gp|s)$/i.test(s) && !/^[A-Z0-9]{10}$/.test(s))
        .sort((a, b) => b.length - a.length)[0] || '';
      const words = decodeURIComponent(seg).replace(/\.[a-z]+$/i, '').replace(/[-_+]+/g, ' ').trim();
      return words && /[a-z]/i.test(words) ? words.charAt(0).toUpperCase() + words.slice(1, 80) : '';
    } catch (e) { return ''; }
  }

  function itemForm(id, query) {
    const it = id ? S.item(id) : null;
    if (id && !it) return notFound('item');
    const lists = [...S.state.lists].sort((a, b) => a.name.localeCompare(b.name));
    if (!lists.length) {
      return { html: `<div class="view-header">${backLink('#lists', 'Lists')}</div><h1>Add an item</h1>
        <div class="card empty"><strong>Make a list first</strong><span class="muted">Items live on a list.</span></div>
        <a class="button wide" href="#list/new">+ New list</a>` };
    }
    const listId = it ? it.list_id : (query.list || '');
    const l = listId ? S.list(listId) : null;
    const html = `
      <div class="view-header">${backLink(l ? `#list/${l.id}` : '#lists', 'Cancel')}${l ? `<span class="muted small">Adding to <strong>${esc(l.name)}</strong></span>` : ''}</div>
      <h1>${it ? 'Edit item' : 'Add an item'}</h1>
      <form class="form" novalidate>
        <div class="field"><label for="url">Link <span class="optional">(optional)</span></label>
          <div class="input-with-button">
            <input id="url" name="url" type="url" inputmode="url" value="${esc(it ? it.url : '')}" placeholder="https://…" autocomplete="off">
            <button type="button" class="paste" data-paste>Paste link</button>
          </div>
        </div>
        ${field('name', 'Name', it ? it.name : '', { required: true, placeholder: 'e.g. Wooden marble run' })}
        ${field('description', 'Description', it ? it.description : '', { textarea: true, optional: true, placeholder: 'The big set, not the starter kit' })}
        <div class="field"><label for="list">List</label>
          <select id="list" name="list">${lists.map((x) => `<option value="${esc(x.id)}" ${x.id === listId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        </div>
        <label class="check"><input type="checkbox" id="buynow" ${it && it.on_buy_now === true ? 'checked' : ''}> On Buy now <span class="hint inline">(shortlist it to buy soon)</span></label>
        ${it && it.status === 'bought' ? `<p class="hint">${boughtLine(it)} · <a href="#bought/${esc(it.id)}">Edit purchase</a></p>` : ''}
        <p class="hint">Price watching across stores arrives in a later update. For now, items are saved as links.</p>
        ${formError()}
        <button class="button wide" type="submit">${it ? 'Save' : 'Save item'}</button>
        ${it ? '<button class="button danger wide" type="button" data-delete>Delete item</button>' : ''}
      </form>`;

    function bind(root) {
      const form = root.querySelector('form');
      const fillName = () => { if (!form.name.value.trim()) form.name.value = nameFromUrl(form.url.value.trim()); };
      root.querySelector('[data-paste]').addEventListener('click', async () => {
        try {
          const text = (await navigator.clipboard.readText()).trim();
          const m = text.match(/https?:\/\/\S+/);
          if (!m) { showError(root, 'There’s no link on the clipboard. Copy one first.'); return; }
          form.url.value = m[0];
          showError(root, '');
          fillName();
          form.name.focus();
        } catch (e) {
          showError(root, 'Couldn’t read the clipboard. Tap the link box and paste instead.');
          form.url.focus();
        }
      });
      form.url.addEventListener('change', fillName);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const url = form.url.value.trim();
        const name = form.name.value.trim();
        if (url && !/^https?:\/\/\S+$/i.test(url)) { showError(root, 'The link should start with http:// or https://'); return; }
        if (!name) { showError(root, 'Please give the item a name.'); form.name.focus(); return; }
        const target = form.list.value;
        S.saveItem(Object.assign({}, it || {}, { list_id: target, name, url, description: form.description.value.trim(),
          on_buy_now: form.querySelector('#buynow').checked }));
        if (!it) toast(`Added to ${S.list(target).name}.`);
        location.hash = `#list/${target}`;
      });
      const del = root.querySelector('[data-delete]');
      if (del) del.addEventListener('click', async () => {
        const back = it.list_id;
        const undo = await S.deleteItem(it.id);
        toast(`“${it.name}” deleted.`, { label: 'Undo', run: undo });
        location.hash = `#list/${back}`;
      });
    }
    return { html, bind };
  }

  // ---------- Buy now ----------
  function buyTab() {
    const today = Dates.today();
    const data = S.state;
    const cards = Occasions.upcoming(data, today, 2);
    const groups = Occasions.buyNowGroups(data, today);
    const html = `
      <div class="view-header"><h1>Buy now</h1></div>
      <p class="muted">Your shortlist from every list.</p>
      ${cards.length ? `<div class="countdowns">${cards.map((c, n) => `
        <div class="countdown ${n === 0 ? 'first' : ''}">
          <span class="countdown-when">${esc(Dates.countdown(c.days).replace(/^in /, 'In '))}</span>
          <span class="countdown-title">${esc(c.title)}</span>
          <span class="countdown-sub">${esc(Dates.label(c.ymd, today))} · ${c.toBuy || c.bought ? `${c.toBuy} to buy${c.bought ? ` · ${c.bought} done` : ''}` : 'nothing shortlisted'}</span>
        </div>`).join('')}</div>` : ''}
      ${groups.length ? groups.map((g) => `
        <section class="occasion" aria-label="${esc(g.title)}">
          <div class="section-head"><h2 class="section-label">${esc(g.title)}${g.ymd ? ` · ${esc(Dates.label(g.ymd, today))}` : ''}</h2>
            <span class="muted small">${g.days !== null && g.days < 0 ? 'Passed' : g.days !== null ? esc(Dates.countdown(g.days)) : ''}</span></div>
          <div class="group">${g.items.map(({ item, list, bought }) => `
            <div class="group-row buy-row ${bought ? 'is-bought' : ''}">
              <a class="row-main" href="#item/${esc(item.id)}/edit">
                <span class="row-title">${esc(item.name)}</span>
                <span class="row-sub">${bought ? boughtLine(item) : `From ${esc(list.name)}${safeUrl(item.url) ? ' · Link only' : ''}`}</span>
              </a>
              ${bought ? '<span class="done-label">Done</span>' : `<a class="pill-toggle" href="#bought/${esc(item.id)}?from=buy">Bought</a>`}
            </div>`).join('')}</div>
          ${g.spent ? `<p class="hint right">Spent so far: ${esc(money(g.spent))}</p>` : ''}
        </section>`).join('')
        : `<div class="card empty"><strong>Nothing shortlisted yet</strong>
            <span class="muted">Open a list and tap “☆ Buy now” on the items you want to buy soon.</span></div>
           <a class="button secondary wide" href="#lists">Go to your lists</a>`}`;
    return { html };
  }

  function ideasTab() {
    const me = S.state.me || {};
    const html = `
      <div class="view-header"><h1>Ideas</h1></div>
      <p class="muted">Ask for gift ideas for a person, a list, or just to brainstorm.</p>
      <div class="card empty"><strong>Coming later</strong><span class="muted">Gift ideas arrive in a later update.</span></div>
      <h2 class="section-label">Account</h2>
      <div class="card"><span>Signed in as <strong>${esc(me.name || '')}</strong> (${esc(me.email || '')})</span>
        <span class="muted small">${Auth.mode === 'device' ? 'This phone is set up with a setup link.' : 'Signed in with Google.'}</span>
        <button class="link-button" type="button" data-action="signout">${esc(Auth.signOutLabel)}</button></div>`;
    return { html };
  }

  window.Views = { resetListFilter, listsTab, personView, personForm, dateForm, listForm, listView, itemForm, boughtForm, buyTab, ideasTab, _nameFromUrl: nameFromUrl };
})();

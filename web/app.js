// App shell: sign-in gate, routing between screens, refreshing, and picking up new versions.
(function () {
  const $ = (sel) => document.querySelector(sel);
  const signinEl = $('#signin');
  const appEl = $('#app');
  const viewEl = $('#view');
  const signinMsg = $('#signin-message');
  const statusEl = $('#status');

  // ---------- routing ----------
  // #buy  #lists  #people  #ideas  #person/new  #person/:id  #person/:id/edit  #date/new?person=  #date/:id/edit
  // #list/new?person=  #list/:id  #list/:id/edit  #item/new?list=  #item/:id (add, view and edit in one; ?find=1 searches stores)
  // #archived?person= (lists put away, by year)
  // #bought/:itemId?from=buy|list (purchase details)
  function route() {
    const raw = location.hash.replace(/^#/, '') || 'buy';
    const [path, qs] = raw.split('?');
    const query = Object.fromEntries(new URLSearchParams(qs || ''));
    const [kind, id, sub] = path.split('/');
    return { kind, id: id === 'new' ? null : id, isNew: id === 'new', sub, query, key: raw };
  }

  function tabFor(kind) {
    if (kind === 'bought') return route().query.from === 'buy' ? 'buy' : 'lists';
    if (['person', 'date', 'people'].includes(kind)) return 'people';
    return ['buy', 'ideas'].includes(kind) ? kind : 'lists';
  }

  // Forms aren't redrawn when data changes in the background, so typing isn't lost.
  const FORMS = new Set(['person/new', 'person/edit', 'date/new', 'date/edit', 'list/new', 'list/edit', 'item/new', 'item/edit']);
  function isForm(r) { return r.kind === 'bought' || r.kind === 'item' || FORMS.has(`${r.kind}/${r.isNew ? 'new' : r.sub}`); }

  function viewFor(r) {
    const V = Views;
    switch (r.kind) {
      case 'buy': return V.buyTab();
      case 'ideas': return V.ideasTab();
      case 'people': return V.peopleTab();
      case 'person': return r.isNew || r.sub === 'edit' ? V.personForm(r.id, r.query) : V.personView(r.id);
      case 'date': return V.dateForm(r.id, r.query);
      case 'list': return r.isNew || r.sub === 'edit' ? V.listForm(r.id, r.query) : V.listView(r.id);
      case 'archived': return V.archivedView(r.query);
      case 'item': return V.itemPage(r.id, r.query);
      case 'bought': return V.boughtForm(r.id, r.query);
      default: return V.listsTab();
    }
  }

  let lastKey = null;
  let showingLoading = false;
  function render() {
    const r = route();
    showingLoading = !Store.state.loaded;
    if (!Store.state.loaded) {
      viewEl.innerHTML = '<div class="card" role="status"><strong>Loading your lists…</strong></div>';
      return;
    }
    let v;
    try { v = viewFor(r); }
    catch (e) {
      // A screen that can't be drawn shows an error here, never the sign-in screen: the phone is still set up.
      console.error(e);
      viewEl.innerHTML = `<div class="card bad" role="alert"><strong>Something went wrong showing this screen</strong><span>${UI.esc(e.message)}</span>
        <button class="link-button" type="button" data-action="retry">Try again</button></div>`;
      lastKey = null;
      return;
    }
    const scroll = r.key === lastKey ? window.scrollY : 0;
    viewEl.innerHTML = v.html;
    if (v.bind) v.bind(viewEl, render);
    if (r.key !== lastKey) { window.scrollTo(0, 0); viewEl.focus({ preventScroll: true }); }
    else window.scrollTo(0, scroll);
    lastKey = r.key;
    const tab = tabFor(r.kind);
    document.querySelectorAll('.tabs a').forEach((a) => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  Store.subscribe(() => {
    statusEl.textContent = Store.isSaving() ? 'Saving…' : (Store.isRefreshing() && Store.state.loaded ? 'Updating…' : '');
    // A form opened before the data arrived still needs drawing once.
    if (!isForm(route()) || showingLoading) render();
  });

  // ---------- loading & refreshing ----------
  let loading = null;
  let loadedAt = 0;
  function refresh(quiet) {
    if (loading) return loading;
    loading = Store.load()
      .then((st) => { loadedAt = Date.now(); return st; })
      .catch((e) => {
        if (e.code === 'expired' || e.code === 'signed_out' || e.code === 'not_allowed') { Auth.rejected(e.message); return; }
        if (!quiet || !Store.state.loaded) showLoadError(e);
        else UI.toast(`Couldn’t refresh: ${e.message}`);
      })
      .finally(() => { loading = null; });
    return loading;
  }

  function showLoadError(e) {
    viewEl.innerHTML = `<div class="card bad" role="alert"><strong>Couldn’t load your lists</strong><span>${UI.esc(e.message)}</span>
      <button class="link-button" type="button" data-action="retry">Try again</button>
      <button class="link-button" type="button" data-action="signout">Sign in with a different account</button></div>`;
  }

  // Pull down from the top of the screen to refresh.
  (function pullToRefresh() {
    const ind = $('#pull');
    let startY = null, dist = 0;
    window.addEventListener('touchstart', (e) => {
      startY = window.scrollY <= 0 && !appEl.hidden ? e.touches[0].clientY : null; dist = 0;
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      dist = Math.max(0, e.touches[0].clientY - startY);
      ind.hidden = dist < 20;
      ind.textContent = dist > 80 ? 'Release to refresh' : 'Pull to refresh';
    }, { passive: true });
    window.addEventListener('touchend', () => {
      if (startY !== null && dist > 80) {
        ind.textContent = 'Refreshing…';
        refresh(true).finally(() => { ind.hidden = true; });
      } else ind.hidden = true;
      startY = null;
    });
  })();

  // ---------- new versions ----------
  // Each deploy stamps a version. If the server has a newer one, reload once with a fresh URL,
  // which skips the browser's cached copy of the app.
  async function checkVersion() {
    const current = document.querySelector('meta[name=app-version]').content;
    if (!current || current.startsWith('__')) return; // local development
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      const { v } = await res.json();
      if (v && v !== current && sessionStorage.getItem('giftlist.reloadedFor') !== v) {
        sessionStorage.setItem('giftlist.reloadedFor', v);
        location.replace(`${location.pathname}?v=${encodeURIComponent(v)}${location.hash}`);
      }
    } catch (e) { /* offline: try again next time */ }
  }

  // ---------- sign-in ----------
  function showApp() {
    signinEl.hidden = true;
    appEl.hidden = false;
    // Show last time's lists at once, then bring them up to date.
    const cached = !Store.state.loaded && Store.loadCached(Auth.email());
    render();
    refresh(cached || Store.state.loaded);
  }

  function showSignin(message) {
    appEl.hidden = true;
    signinEl.hidden = false;
    if (message !== undefined) signinMsg.textContent = message || '';
  }

  function onAuthChange() {
    if (Auth.currentToken()) showApp();
    else { Store.state.loaded = false; Store.clearCache(); showSignin(); }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'retry') refresh(false);
    if (btn.dataset.action === 'signout') Auth.signOut();
  });

  window.addEventListener('hashchange', () => {
    if (appEl.hidden) return;
    render();
    // Switching tabs picks up the other person's changes, at most every 30 seconds.
    const r = route();
    if (['buy', 'lists', 'people', 'ideas'].includes(r.kind) && Date.now() - loadedAt > 30000 && !Store.isSaving()) refresh(true);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    checkVersion();
    if (!Auth.currentToken()) { onAuthChange(); Auth.trySilent(); return; }
    if (!isForm(route())) refresh(true);
  });

  // A phone setup link (#setup/<code>): take the code out of the address bar right away.
  let setupCode = null;
  const m = location.hash.match(/^#setup\/([A-Za-z0-9_.-]+)/);
  if (m) { setupCode = m[1]; history.replaceState(null, '', `${location.pathname}${location.search}#buy`); }

  checkVersion();
  Auth.init($('#signin-button'), onAuthChange)
    .then(() => {
      if (setupCode && Auth.handleSetupLink(setupCode) === 'already') UI.toast('This phone is already set up.');
      onAuthChange();
      if (!Auth.currentToken()) Auth.trySilent();
    })
    .catch((e) => showSignin(e.message));
})();

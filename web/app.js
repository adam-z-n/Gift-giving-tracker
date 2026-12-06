// App shell: sign-in gate, the three tabs, and a backend connection check.
// Each tab's real screens arrive in later phases; for now they show what's coming.
(function () {
  const $ = (sel) => document.querySelector(sel);
  const signinEl = $('#signin');
  const appEl = $('#app');
  const viewEl = $('#view');
  const signinMsg = $('#signin-message');

  const TABS = ['buy', 'lists', 'ideas'];
  let connection = { state: 'checking', detail: '' };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function currentTab() {
    const t = location.hash.replace('#', '');
    return TABS.includes(t) ? t : 'buy';
  }

  function connectionCard() {
    if (connection.state === 'ok') {
      return `<div class="card good" role="status"><strong>Connected</strong><span>${esc(connection.detail)}</span></div>`;
    }
    if (connection.state === 'error') {
      return `<div class="card bad" role="alert"><strong>Not connected</strong><span>${esc(connection.detail)}</span>
        <button class="link-button" data-action="retry">Try again</button>
        <button class="link-button" data-action="signout">Sign in with a different account</button></div>`;
    }
    return `<div class="card" role="status"><strong>Checking the connection…</strong></div>`;
  }

  const VIEWS = {
    buy: () => `
      <div class="view-header"><h1>Buy now</h1></div>
      <p class="muted">Your shortlist from every list, with upcoming dates.</p>
      ${connectionCard()}
      <div class="card empty"><strong>Nothing here yet</strong>
        <span class="muted">Items you mark “On Buy now” will show up here, grouped by occasion.</span></div>`,
    lists: () => `
      <div class="view-header"><h1>Lists</h1></div>
      <p class="section-label">People</p>
      <div class="card empty"><strong>No people yet</strong><span class="muted">Coming next: add people with their dates and what they like.</span></div>
      <p class="section-label">All lists</p>
      <div class="card empty"><strong>No lists yet</strong><span class="muted">Coming next: lists for a person, or for anything.</span></div>`,
    ideas: () => `
      <div class="view-header"><h1>Ideas</h1></div>
      <p class="muted">Ask for gift ideas for a person, a list, or just to brainstorm.</p>
      <div class="card empty"><strong>Coming later</strong><span class="muted">Gift ideas arrive in a later version.</span></div>
      <p class="section-label">Account</p>
      <div class="card"><span>Signed in as <strong>${esc(Auth.email() || '')}</strong></span>
        <button class="link-button" data-action="signout">Sign out</button></div>`
  };

  function render() {
    const tab = currentTab();
    viewEl.innerHTML = VIEWS[tab]();
    document.querySelectorAll('.tabs a').forEach((a) => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  async function checkConnection() {
    connection = { state: 'checking', detail: '' };
    render();
    try {
      const d = await Api.call('ping');
      connection = { state: 'ok', detail: `Signed in as ${d.email}. Data: “${d.spreadsheet}”.` };
    } catch (e) {
      if (e.code === 'expired' || e.code === 'signed_out') { Auth.signOut(); return; }
      connection = { state: 'error', detail: e.message };
    }
    render();
  }

  function showApp() {
    signinEl.hidden = true;
    appEl.hidden = false;
    render();
    checkConnection();
  }

  function showSignin(message) {
    appEl.hidden = true;
    signinEl.hidden = false;
    signinMsg.textContent = message || '';
  }

  function onAuthChange() {
    if (Auth.currentToken()) showApp();
    else showSignin();
  }

  viewEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'retry') checkConnection();
    if (btn.dataset.action === 'signout') Auth.signOut();
  });

  window.addEventListener('hashchange', () => { if (!appEl.hidden) { render(); viewEl.focus(); } });

  // When the app comes back to the foreground, refresh an expired sign-in quietly.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !Auth.currentToken()) { onAuthChange(); Auth.trySilent(); }
  });

  Auth.init($('#signin-button'), onAuthChange)
    .then(() => { onAuthChange(); if (!Auth.currentToken()) Auth.trySilent(); })
    .catch((e) => showSignin(e.message));
})();

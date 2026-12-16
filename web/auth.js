// Signing in. Two interchangeable ways, chosen by AUTH_MODE in config.js:
//
//  'device' (default): each phone is set up once with a one-time setup link from the backend,
//           and keeps a device key. No Google sign-in in the app.
//  'google': Google sign-in (Google Identity Services). The ID token lasts about an hour.
//
// Both expose the same interface as window.Auth:
//   init(containerEl, onChange) -> Promise   draws the sign-in / setup UI and calls onChange when signed in or out
//   currentToken()                           what to send with API calls, or null
//   email()                                  the signed-in email, for display
//   signOut()                                the user chose to sign out / disconnect
//   rejected(message)                        the server refused our token: forget it and show why
//   trySilent()                              try to sign in again without a click (Google only)
//   handleSetupLink(code)                    a #setup/<code> link was opened (device only)
//   mode, signOutLabel
(function () {
  const cfg = window.APP_CONFIG || {};
  const MODE = cfg.AUTH_MODE === 'google' ? 'google' : 'device';
  const API_KEY = 'giftlist.apiUrl'; // set when a setup code names another family's backend
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const setMessage = (m) => { const el = document.getElementById('signin-message'); if (el) el.textContent = m || ''; };

  // Reads the claims inside a JWT. For display and expiry only: the server does the real check.
  function claimsOf(token) {
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(part))));
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------------------
  // Google sign-in (kept intact so we can switch back by setting AUTH_MODE: 'google')
  // ---------------------------------------------------------------------------
  const GoogleAuth = (function () {
    const KEY = 'giftlist.idToken';
    let onChange = () => {};
    let ready = false;

    function currentToken() {
      const token = localStorage.getItem(KEY);
      if (!token) return null;
      const c = claimsOf(token);
      // Treat tokens with under a minute left as expired.
      if (!c || !c.exp || c.exp * 1000 < Date.now() + 60_000) return null;
      return token;
    }

    function handleCredential(response) {
      localStorage.setItem(KEY, response.credential);
      onChange();
    }

    function signOut() {
      localStorage.removeItem(KEY);
      if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
      onChange();
    }

    function init(buttonEl, changed) {
      onChange = changed;
      const clientId = cfg.GOOGLE_CLIENT_ID;
      if (!clientId) return Promise.reject(new Error('GOOGLE_CLIENT_ID is not set in config.js.'));
      return new Promise((resolve, reject) => {
        const started = Date.now();
        (function wait() {
          if (window.google && google.accounts && google.accounts.id) {
            google.accounts.id.initialize({
              client_id: clientId, callback: handleCredential, auto_select: true,
              cancel_on_tap_outside: false, use_fedcm_for_prompt: true
            });
            google.accounts.id.renderButton(buttonEl, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
            ready = true;
            return resolve();
          }
          if (Date.now() - started > 10_000) return reject(new Error('Google sign-in did not load. Check your connection.'));
          setTimeout(wait, 100);
        })();
      });
    }

    function trySilent() { if (ready) google.accounts.id.prompt(); }

    return {
      mode: 'google', signOutLabel: 'Sign out', init, signOut, trySilent, currentToken,
      rejected(message) { signOut(); setMessage(message); },
      handleSetupLink() { setMessage('This app uses Google sign-in, so setup links aren’t needed.'); },
      email: () => { const t = currentToken(); const c = t && claimsOf(t); return c ? c.email : null; }
    };
  })();

  // ---------------------------------------------------------------------------
  // Device setup links
  // ---------------------------------------------------------------------------
  const DeviceAuth = (function () {
    const KEY = 'giftlist.deviceToken';
    const USER = 'giftlist.deviceUser';
    let onChange = () => {};
    let container = null;

    const isStandalone = () => window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

    function currentToken() { return localStorage.getItem(KEY); }

    function deviceLabel() {
      const ua = navigator.userAgent;
      const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : 'Computer';
      return `${kind}${isStandalone() ? ' (Home Screen app)' : ' (browser)'} · set up ${new Date().toISOString().slice(0, 10)}`;
    }

    /** A code can end in ".<backend address>" (from a family running their own backend). */
    function backendFrom(code) {
      const tail = String(code).replace(/^.*#setup\//, '').split('.')[1];
      if (!tail) return null;
      try {
        const url = atob(tail.replace(/-/g, '+').replace(/_/g, '/'));
        return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) ? url : null;
      } catch (e) { return null; }
    }

    async function redeem(code) {
      setMessage('');
      const backend = backendFrom(code);
      if (backend) localStorage.setItem(API_KEY, backend); else localStorage.removeItem(API_KEY);
      let data;
      try {
        data = await Api.call('redeemInvite', { code, label: deviceLabel() }, { public: true });
      } catch (e) { localStorage.removeItem(API_KEY); throw e; }
      localStorage.setItem(KEY, data.token);
      localStorage.setItem(USER, JSON.stringify(data.me));
      onChange();
    }

    function drawCodeForm() {
      container.innerHTML = `
        <form class="setup-form" novalidate>
          <label for="setup-code">Setup code or link</label>
          <div class="input-with-button">
            <input id="setup-code" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste it here">
            <button type="button" class="paste" data-paste-code>Paste</button>
          </div>
          <button class="button wide" type="submit">Set up this phone</button>
          <p class="hint">Each phone is set up once, with a one-time setup link from whoever runs Gift List.</p>
        </form>`;
      const form = container.querySelector('form');
      const input = container.querySelector('#setup-code');
      container.querySelector('[data-paste-code]').addEventListener('click', async () => {
        try { input.value = (await navigator.clipboard.readText()).trim(); }
        catch (e) { setMessage('Couldn’t read the clipboard. Tap the box and paste instead.'); input.focus(); }
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = input.value.trim();
        if (!code) { setMessage('Paste your setup code or link first.'); input.focus(); return; }
        const btn = form.querySelector('button[type=submit]');
        btn.disabled = true; btn.textContent = 'Setting up…';
        try { await redeem(code); }
        catch (err) { setMessage(err.message); btn.disabled = false; btn.textContent = 'Set up this phone'; }
      });
    }

    // A setup link opened in Safari: the Home Screen app keeps its own storage, so the code
    // should be used there. Show it with a Copy button, plus a way to use Safari instead.
    function drawLinkHelp(code) {
      container.innerHTML = `
        <div class="setup-steps">
          <p><strong>To use Gift List from your Home Screen:</strong></p>
          <ol>
            <li>Copy your setup code: <button type="button" class="button small" data-copy>Copy code</button></li>
            <li>If Gift List isn’t on your Home Screen yet: tap <strong>Share → Add to Home Screen</strong>.</li>
            <li>Open Gift List from your Home Screen, and paste the code.</li>
          </ol>
          <p class="hint">The code works once. Keep it private.</p>
          <button type="button" class="link-button" data-here>Use Gift List here in the browser instead</button>
        </div>`;
      container.querySelector('[data-copy]').addEventListener('click', async (e) => {
        try { await navigator.clipboard.writeText(code); e.target.textContent = 'Copied ✓'; }
        catch (err) { setMessage(`Couldn’t copy. Your code is: ${code}`); }
      });
      container.querySelector('[data-here]').addEventListener('click', async () => {
        try { await redeem(code); } catch (err) { setMessage(err.message); drawCodeForm(); }
      });
    }

    function init(el, changed) {
      container = el;
      onChange = changed;
      drawCodeForm();
      return Promise.resolve();
    }

    function handleSetupLink(code) {
      if (currentToken()) { setMessage(''); return 'already'; }
      if (isStandalone()) {
        redeem(code).catch((err) => { setMessage(err.message); drawCodeForm(); });
        return 'redeeming';
      }
      drawLinkHelp(code);
      return 'help';
    }

    function forget() {
      localStorage.removeItem(KEY);
      localStorage.removeItem(USER);
      localStorage.removeItem(API_KEY);
      if (container) drawCodeForm();
    }

    function signOut() {
      if (!confirm('Disconnect this phone from Gift List? You’ll need a new setup link to use it here again.')) return;
      forget();
      onChange();
    }

    return {
      mode: 'device', signOutLabel: 'Disconnect this phone', init, signOut, currentToken, handleSetupLink,
      trySilent() {},
      rejected(message) { forget(); onChange(); setMessage(message); },
      email: () => { try { return JSON.parse(localStorage.getItem(USER)).email; } catch (e) { return null; } }
    };
  })();

  window.Auth = MODE === 'google' ? GoogleAuth : DeviceAuth;
})();

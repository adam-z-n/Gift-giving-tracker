// Google sign-in (Google Identity Services).
// Google gives us an ID token (a signed JWT, valid about an hour). We keep it in
// localStorage and send it with every API call; the server checks it each time.
(function () {
  const KEY = 'giftlist.idToken';
  let onChange = () => {};
  let ready = false;

  // Reads the claims inside a JWT. For display and expiry only: the server does the real check.
  function claimsOf(token) {
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(part))));
    } catch (e) { return null; }
  }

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

  // Waits for the Google script, then sets up sign-in and draws the button.
  function init(buttonEl, changed) {
    onChange = changed;
    const clientId = (window.APP_CONFIG || {}).GOOGLE_CLIENT_ID;
    if (!clientId) return Promise.reject(new Error('GOOGLE_CLIENT_ID is not set in config.js.'));
    return new Promise((resolve, reject) => {
      const started = Date.now();
      (function wait() {
        if (window.google && google.accounts && google.accounts.id) {
          google.accounts.id.initialize({
            client_id: clientId,
            callback: handleCredential,
            auto_select: true,
            cancel_on_tap_outside: false,
            use_fedcm_for_prompt: true
          });
          google.accounts.id.renderButton(buttonEl, {
            theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 280
          });
          ready = true;
          return resolve();
        }
        if (Date.now() - started > 10_000) return reject(new Error('Google sign-in did not load. Check your connection.'));
        setTimeout(wait, 100);
      })();
    });
  }

  // Asks Google for a fresh token without a click, if it can (returning user).
  function trySilent() {
    if (ready) google.accounts.id.prompt();
  }

  window.Auth = {
    init, signOut, trySilent, currentToken,
    email: () => { const t = currentToken(); const c = t && claimsOf(t); return c ? c.email : null; }
  };
})();

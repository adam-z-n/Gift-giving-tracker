// Talks to the Apps Script backend.
// Bodies are sent as text/plain so the browser skips the CORS "preflight" request,
// which Apps Script can't answer. fetch follows Apps Script's redirect to the response.
(function () {
  class ApiError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }

  /** opts.public: send without a sign-in token (only for setting up a phone). */
  async function call(action, payload = {}, opts = {}) {
    // A phone set up with another family's code talks to that family's backend instead.
    let url = (window.APP_CONFIG || {}).API_URL;
    try { url = localStorage.getItem('giftlist.apiUrl') || url; } catch (e) { /* storage blocked */ }
    if (!url) throw new ApiError('not_configured', 'API_URL is not set in config.js.');
    const token = opts.public ? null : Auth.currentToken();
    if (!token && !opts.public) throw new ApiError('signed_out', 'Please sign in.');

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token, action, payload }),
        redirect: 'follow'
      });
    } catch (e) {
      throw new ApiError('network', 'Could not reach the server. Check your connection.');
    }
    let body;
    try { body = await res.json(); } catch (e) {
      throw new ApiError('bad_response', 'The server sent something unexpected. Is the web app deployed with access set to "Anyone"?');
    }
    if (!body.ok && body.error && body.error.code === 'unknown_action') {
      throw new ApiError('unknown_action', 'This needs the latest backend. Update Code.gs in Apps Script first.');
    }
    if (!body.ok) throw new ApiError(body.error && body.error.code, (body.error && body.error.message) || 'Request failed.');
    return body.data;
  }

  window.Api = { call, ApiError };
})();

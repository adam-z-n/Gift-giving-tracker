/**
 * The web app's entry points.
 *
 * Requests are POSTs with a text/plain body holding JSON:
 *   { "token": "<Google ID token>", "action": "bootstrap", "payload": { ... } }
 * Responses are always JSON with HTTP 200 (Apps Script can't set status codes):
 *   { "ok": true, "data": ... }   or   { "ok": false, "error": { "code": "...", "message": "..." } }
 */

/**
 * Actions the front end can call. Each gets (payload, user) and returns data.
 * Built on first use, because Apps Script may load the script files in any order.
 */
function actions_() {
  return Object.assign({
    ping: function (payload, user) {
      var ss = getSpreadsheet_(false);
      return {
        email: user.email,
        spreadsheet: ss.getName(),
        tabs: ss.getSheets().map(function (s) { return s.getName(); }),
        serverTime: new Date().toISOString()
      };
    }
  }, DATA_ACTIONS);
}

function doGet() {
  // A health check with no data in it, handy for testing the deployment URL in a browser.
  return json_({ ok: true, data: { service: 'gift-list', signInRequired: true } });
}

function doPost(e) {
  try {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      return json_({ ok: false, error: { code: 'bad_request', message: 'The request was not valid JSON.' } });
    }
    // Setting up a phone happens before it can sign in, so it's the one action without a token.
    if (body.action === 'redeemInvite') return json_({ ok: true, data: redeemInvite_(body.payload || {}) });

    var actions = actions_();
    var handler = Object.prototype.hasOwnProperty.call(actions, body.action) ? actions[body.action] : null;
    if (!handler) return json_({ ok: false, error: { code: 'unknown_action', message: 'Unknown action.' } });

    var user = requireAnyUser_(body.token);
    return json_({ ok: true, data: handler(body.payload || {}, user) });
  } catch (err) {
    if (err instanceof AuthError || err instanceof AppError) {
      return json_({ ok: false, error: { code: err.code, message: err.message } });
    }
    console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: { code: 'server_error', message: 'Something went wrong on the server.' } });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

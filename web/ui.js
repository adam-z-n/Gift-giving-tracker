// Small shared helpers for building screens.
(function () {
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /** Only http(s) links are ever put in an href. */
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }

  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  const ICONS = {
    shared: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5M15 15c3 0 6 1.5 6 4.5"/></svg>',
    private: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
  };

  function sharingLabel(row) {
    const shared = row && row.visibility === 'shared';
    return `<span class="sharing ${shared ? 'is-shared' : 'is-private'}">${shared ? ICONS.shared : ICONS.private}${shared ? 'Shared' : 'Only me'}</span>`;
  }

  function backLink(href, text) {
    return `<a class="back" href="${esc(href)}">${ICONS.back}${esc(text)}</a>`;
  }

  // ----- toast -----
  let toastTimer = null;
  function toast(message, action) {
    const el = document.getElementById('toast');
    if (!el) return;
    clearTimeout(toastTimer);
    el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button" class="toast-action">${esc(action.label)}</button>` : ''}`;
    el.hidden = false;
    if (action) {
      el.querySelector('.toast-action').onclick = () => { el.hidden = true; action.run(); };
    }
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 6000 : 4000);
  }

  window.UI = { esc, safeUrl, initials, ICONS, sharingLabel, backLink, toast };
})();

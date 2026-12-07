// ═══════════════════════════════════════════════════════════════
// BACK OFFICE PAGES — Inbox, Program Builder and Exercise Videos now live
// inside the back office (admin.html) as tabs. Each one is still its own
// file; the back office shows it in a frame.
//
// This script, included right after the <nav> on those pages:
//   • inside the back office → hides the page's own header and footer so
//     it sits cleanly under the back office tabs
//   • opened directly (old bookmark, typed URL) → sends you to the back
//     office with the right tab open, keeping any ?client=… link details
//
// To add another page as a back office tab: include this script on it,
// add it to PAGE_TABS below, and add a matching tab in admin.html.
// ═══════════════════════════════════════════════════════════════
(function () {
  const PAGE_TABS = {
    'admin-messages.html':         'inbox',
    'admin-program-builder.html':  'builder',
    'admin-exercise-catalog.html': 'videos',
  };

  const page = (location.pathname.split('/').pop() || '').toLowerCase();
  const tab = PAGE_TABS[page];
  let embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }

  if (!embedded && tab) {
    location.replace('admin.html#' + tab + (location.search || ''));
    return;
  }

  if (embedded) {
    const style = document.createElement('style');
    style.textContent = `
      body > nav, body > footer { display: none !important; }
      body { min-height: 0; }
      main { padding-top: 24px !important; padding-bottom: 48px !important; }
      main > div > .section-label:first-child,
      main > div > .section-label:first-child + .section-title { display: none; }
    `;
    document.head.appendChild(style);

    // Let the back office know when something here might change the
    // Inbox count (a thread opened, a reply sent, an inquiry marked read).
    const ping = () => { try { window.parent.postMessage({ type: 'backoffice-refresh-badge' }, location.origin); } catch (e) {} };
    document.addEventListener('click', () => setTimeout(ping, 1500), true);
  }
})();

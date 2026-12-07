// ═══════════════════════════════════════════════════════════════
// PREVIEW AS CLIENT — lets an admin see My Program, Check In and
// Nutrition exactly as one client sees them.
//
// Opened from the back office (admin.html → Preview) with ?as=<client id>.
// Only works for admin accounts: for anyone else the ?as= is ignored and
// the page shows their own data as normal. The database enforces this
// too — admin_client_detail() returns nothing to non-admins.
//
// Preview is READ-ONLY: every save/delete is blocked here, before it ever
// reaches the database, so nothing in the client's account can change.
// ═══════════════════════════════════════════════════════════════
(function () {
  const params = new URLSearchParams(location.search);
  const target = params.get('as');
  const PREVIEW_PAGES = ['dashboard.html', 'checkin.html', 'nutrition.html'];

  const PreviewAs = { active: false, client: null };

  // Called by each client page right after it finds the signed-in user.
  // Returns a stand-in user object for the client being previewed, or null.
  PreviewAs.user = async function (sessionUser) {
    if (!target || !/^[0-9a-f-]{36}$/i.test(target) || typeof supabaseClient === 'undefined' || !supabaseClient) return null;
    try {
      const { data: isAdmin } = await supabaseClient.rpc('is_admin');
      if (!isAdmin) return null;
      const { data: client } = await supabaseClient.rpc('admin_client_detail', { target });
      if (!client) return null;
      PreviewAs.active = true;
      PreviewAs.client = client;
      makeReadOnly();
      showBanner(client);
      keepPreviewOnTabs();
      return { id: client.user_id, email: client.email, user_metadata: { full_name: client.full_name } };
    } catch (e) {
      console.error('Preview could not start:', e);
      return null;
    }
  };

  // Block every write while previewing. supabase-js builds a query like
  // .from('x').upsert(...).select()...; this hands back a stand-in that
  // accepts any further chaining and finishes with a friendly error.
  function makeReadOnly() {
    const blocked = () => {
      const result = { data: null, error: { message: 'Preview mode — nothing is saved.' } };
      const stub = new Proxy(function () {}, {
        get(_, prop) {
          if (prop === 'then') return (ok, fail) => Promise.resolve(result).then(ok, fail);
          return () => stub;
        },
        apply() { return stub; }
      });
      return stub;
    };
    const realFrom = supabaseClient.from.bind(supabaseClient);
    supabaseClient.from = function (table) {
      const q = realFrom(table);
      ['insert', 'upsert', 'update', 'delete'].forEach(m => { q[m] = blocked; });
      return q;
    };
    const realRpc = supabaseClient.rpc.bind(supabaseClient);
    supabaseClient.rpc = function (fn, args) {
      // read-only helpers are fine; anything else is blocked
      if (fn === 'is_admin' || fn.startsWith('admin_client_detail')) return realRpc(fn, args);
      return blocked();
    };
    if (supabaseClient.functions) supabaseClient.functions.invoke = () => blocked();
  }

  function showBanner(client) {
    const name = client.full_name || client.email;
    const style = document.createElement('style');
    style.textContent = `
      .preview-banner {
        position: fixed; left: 0; right: 0; z-index: 150;
        background: #f2c14e; color: #111;
        font-family: 'Barlow Condensed', sans-serif; font-weight: 600;
        font-size: 0.8rem; letter-spacing: 0.06em; text-transform: uppercase;
        display: flex; align-items: center; justify-content: center; gap: 14px;
        padding: 8px 16px; text-align: center;
      }
      .preview-banner a { color: #111; text-decoration: underline; white-space: nowrap; }
      nav .nav-links a#logout-link, nav .nav-links a#admin-link { display: none !important; }
      .client-nav a.preview-off { opacity: 0.35; pointer-events: none; }
    `;
    document.head.appendChild(style);
    const bar = document.createElement('div');
    bar.className = 'preview-banner';
    bar.innerHTML = '<span>Previewing as ' + escapeHtml(name) + ' · read-only</span><a href="admin.html#preview" target="_top">Exit preview</a>';
    document.body.appendChild(bar);
    const place = () => {
      const nav = document.querySelector('nav');
      bar.style.top = (nav ? nav.getBoundingClientRect().height : 0) + 'px';
    };
    place();
    window.addEventListener('resize', place);
  }

  // Keep ?as= on the Program / Check In / Nutrition tabs; Messages and
  // Account belong to your own login, so they're dimmed during preview.
  function keepPreviewOnTabs() {
    document.querySelectorAll('nav a').forEach(a => {
      const href = (a.getAttribute('href') || '').split('?')[0];
      if (PREVIEW_PAGES.includes(href)) a.setAttribute('href', href + '?as=' + encodeURIComponent(target));
      else if (a.classList.contains('client-tab')) a.classList.add('preview-off');
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.PreviewAs = PreviewAs;
})();

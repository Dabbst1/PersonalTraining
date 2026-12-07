// ═══════════════════════════════════════════════════════════════
// "ADD TO HOME SCREEN" TIP — shown on My Program on phones, until the
// client adds it or taps ✕. Opening the site from the home screen icon
// makes it run full-screen like an app (see manifest.webmanifest).
// ═══════════════════════════════════════════════════════════════
(function () {
  const KEY = 'phenom_install_hint_dismissed';
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  let dismissed = false;
  try { dismissed = localStorage.getItem(KEY) === '1'; } catch (e) {}
  if (standalone || dismissed || !(isIOS || isAndroid)) return;
  if (new URLSearchParams(location.search).has('as')) return; // not during an admin preview

  const shareIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  const how = isIOS
    ? `Tap ${shareIcon} <b>Share</b> at the bottom of Safari, then <b>Add to Home Screen</b>.`
    : 'Tap the <b>⋮</b> menu in Chrome, then <b>Add to Home screen</b>.';

  const style = document.createElement('style');
  style.textContent = `
    .install-hint { display: flex; gap: 14px; align-items: flex-start; background: var(--card, #161616); border: 1px solid var(--border, #222);
      border-left: 3px solid var(--red, #c8102e); padding: 14px 16px; margin-bottom: 28px; font-size: 0.9rem; line-height: 1.5; color: var(--light-grey, #bbb); }
    .install-hint img { width: 40px; height: 40px; border-radius: 9px; flex-shrink: 0; }
    .install-hint b { color: var(--white, #f5f3ef); font-weight: 500; }
    .install-hint .ih-title { font-family: 'Barlow Condensed', sans-serif; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--white, #f5f3ef); font-size: 0.85rem; margin-bottom: 2px; }
    .install-hint button { margin-left: auto; background: none; border: none; color: var(--grey, #888); font-size: 1.1rem; cursor: pointer; padding: 0 2px; line-height: 1; }
  `;
  document.head.appendChild(style);

  function place() {
    const main = document.querySelector('main');
    if (!main || document.querySelector('.install-hint')) return;
    const box = document.createElement('div');
    box.className = 'install-hint';
    box.innerHTML = `<img src="apple-touch-icon.png" alt="">
      <div><div class="ih-title">Get the app</div>Put The Phenom Regime on your home screen for one-tap access to today's workout. ${how}</div>
      <button type="button" aria-label="Dismiss">✕</button>`;
    box.querySelector('button').addEventListener('click', () => {
      try { localStorage.setItem(KEY, '1'); } catch (e) {}
      box.remove();
    });
    main.prepend(box);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
  else place();
})();

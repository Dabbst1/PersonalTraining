// ═══════════════════════════════════════════════════════════════
// REST TIMER — a floating stopwatch button on My Program.
//
// Tap ⏱ for quick presets (30s, 1:00, 1:30, 2:00, 3:00). Exercises that
// say how long to rest ("rest 1 min", "rest 90s") get their own one-tap
// timer chip right on the line (see RestTimer.parse below).
// At zero it beeps and, on Android, vibrates. It keeps the right time
// even if the phone locks or you switch apps for a bit.
// ═══════════════════════════════════════════════════════════════
(function () {
  const PRESETS = [30, 60, 90, 120, 180];
  let endAt = 0, total = 0, tick = null, audioCtx = null;

  const fmt = s => Math.floor(s / 60) + ':' + String(Math.max(0, Math.floor(s % 60))).padStart(2, '0');

  const style = document.createElement('style');
  style.textContent = `
    .rt-fab {
      position: fixed; right: 16px; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); z-index: 120;
      width: 56px; height: 56px; border-radius: 50%; border: 1px solid var(--border, #222);
      background: var(--card, #161616); color: var(--white, #f5f3ef); cursor: pointer;
      display: flex; align-items: center; justify-content: center; box-shadow: 0 6px 20px rgba(0,0,0,0.5);
      font-family: 'Bebas Neue', sans-serif; font-size: 1.05rem; letter-spacing: 0.04em; -webkit-tap-highlight-color: transparent;
    }
    .rt-fab.running { background: var(--red, #c8102e); border-color: var(--red, #c8102e); width: auto; min-width: 56px; padding: 0 16px; border-radius: 28px; font-size: 1.3rem; }
    .rt-fab.done { animation: rt-pulse 0.6s ease-in-out 4; background: #6bcf7f; color: #0a0a0a; border-color: #6bcf7f; }
    @keyframes rt-pulse { 50% { transform: scale(1.12); } }
    @media (min-width: 701px) { .rt-fab { bottom: 28px; right: 28px; } }
    .rt-panel {
      position: fixed; right: 16px; bottom: calc(150px + env(safe-area-inset-bottom, 0px)); z-index: 121;
      width: min(300px, calc(100vw - 32px)); background: var(--dark, #111); border: 1px solid var(--border, #222);
      padding: 18px; box-shadow: 0 10px 30px rgba(0,0,0,0.6); display: none;
    }
    @media (min-width: 701px) { .rt-panel { bottom: 96px; right: 28px; } }
    .rt-panel.open { display: block; }
    .rt-label { font-family: 'Barlow Condensed', sans-serif; font-size: 0.72rem; font-weight: 600; letter-spacing: 0.2em; text-transform: uppercase; color: var(--grey, #888); }
    .rt-time { font-family: 'Bebas Neue', sans-serif; font-size: 3.6rem; line-height: 1; color: var(--white, #f5f3ef); margin: 6px 0 4px; letter-spacing: 0.02em; }
    .rt-bar { height: 3px; background: var(--border, #222); margin-bottom: 14px; }
    .rt-bar div { height: 100%; background: var(--red, #c8102e); width: 0; transition: width 0.25s linear; }
    .rt-presets { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
    .rt-presets button, .rt-actions button {
      background: var(--black, #0a0a0a); border: 1px solid var(--border, #222); color: var(--light-grey, #bbb); padding: 10px 0; cursor: pointer;
      font-family: 'Barlow Condensed', sans-serif; font-size: 0.9rem; font-weight: 700; letter-spacing: 0.04em;
    }
    .rt-presets button:active, .rt-actions button:active { border-color: var(--red, #c8102e); color: var(--white, #f5f3ef); }
    .rt-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 6px; }
    .rt-actions .rt-stop { color: #ff8a9a; }
    .rt-chip {
      display: inline-flex; align-items: center; gap: 4px; margin-left: 8px; vertical-align: middle;
      background: none; border: 1px solid var(--border, #222); color: var(--light-grey, #bbb); cursor: pointer;
      font-family: 'Barlow Condensed', sans-serif; font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; padding: 2px 8px;
    }
    .rt-chip:hover { border-color: var(--red, #c8102e); color: var(--white, #f5f3ef); }
  `;
  document.head.appendChild(style);

  const fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'rt-fab'; fab.setAttribute('aria-label', 'Rest timer');
  fab.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5M12 2.5V5"/></svg>';
  const panel = document.createElement('div');
  panel.className = 'rt-panel';
  panel.innerHTML = `
    <div class="rt-label">Rest timer</div>
    <div class="rt-time" id="rt-time">0:00</div>
    <div class="rt-bar"><div id="rt-bar"></div></div>
    <div class="rt-presets">${PRESETS.map(s => `<button type="button" data-s="${s}">${s < 60 ? s + 's' : fmt(s)}</button>`).join('')}</div>
    <div class="rt-actions"><button type="button" data-add="15">+15s</button><button type="button" class="rt-stop">Stop</button></div>`;

  function mount() { document.body.appendChild(fab); document.body.appendChild(panel); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  function unlockAudio() {
    // iPhone only allows sound after a tap, so set it up on the tap that starts the timer
    try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) {}
  }
  function beep() {
    if (!audioCtx) return;
    try {
      [0, 0.25, 0.5].forEach(t => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.4, audioCtx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + t + 0.18);
        o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
      });
    } catch (e) {}
  }

  function render() {
    const left = Math.max(0, (endAt - Date.now()) / 1000);
    const timeEl = document.getElementById('rt-time'), barEl = document.getElementById('rt-bar');
    if (endAt && left > 0) {
      fab.classList.add('running'); fab.classList.remove('done');
      fab.textContent = fmt(Math.ceil(left));
      if (timeEl) timeEl.textContent = fmt(Math.ceil(left));
      if (barEl) barEl.style.width = (100 * (1 - left / total)) + '%';
    } else if (endAt) {
      endAt = 0; clearInterval(tick); tick = null;
      fab.classList.remove('running'); fab.classList.add('done'); fab.textContent = 'GO';
      if (timeEl) timeEl.textContent = '0:00';
      if (barEl) barEl.style.width = '100%';
      beep();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
      setTimeout(reset, 4000);
    }
  }
  function reset() {
    if (endAt) return;
    fab.classList.remove('running', 'done');
    fab.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5M12 2.5V5"/></svg>';
    const timeEl = document.getElementById('rt-time'), barEl = document.getElementById('rt-bar');
    if (timeEl) timeEl.textContent = '0:00';
    if (barEl) barEl.style.width = '0';
  }

  function start(seconds) {
    unlockAudio();
    total = seconds; endAt = Date.now() + seconds * 1000;
    if (!tick) tick = setInterval(render, 250);
    render();
  }
  function stop() { endAt = 0; clearInterval(tick); tick = null; reset(); }

  fab.addEventListener('click', () => { unlockAudio(); panel.classList.toggle('open'); });
  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.s) start(Number(b.dataset.s));
    else if (b.dataset.add) { if (endAt) { endAt += 15000; total += 15; render(); } else start(15); }
    else if (b.classList.contains('rt-stop')) stop();
  });
  document.addEventListener('click', e => {
    if (!panel.contains(e.target) && !fab.contains(e.target) && !e.target.closest('.rt-chip')) panel.classList.remove('open');
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && endAt) render(); });

  // "rest 90s", "rest 1 min", "rest 1:30", "rest 2 minutes" → seconds (null if none)
  function parse(text) {
    const m = String(text).match(/rest\s+(?:of\s+)?(\d+(?::\d{2})?)\s*(s|sec|secs|seconds|m|min|mins|minutes)?\b/i);
    if (!m) return null;
    if (m[1].includes(':')) { const [mm, ss] = m[1].split(':').map(Number); return mm * 60 + ss; }
    const n = Number(m[1]);
    const unit = (m[2] || '').toLowerCase();
    const secs = unit.startsWith('m') ? n * 60 : unit.startsWith('s') ? n : (n <= 5 ? n * 60 : n);
    return secs >= 10 && secs <= 600 ? secs : null;
  }

  // A small "⏱ 1:00" button for an exercise line that says how long to rest
  function chip(text) {
    const secs = parse(text);
    if (!secs) return null;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'rt-chip';
    b.textContent = '⏱ ' + fmt(secs);
    b.title = 'Start a ' + fmt(secs) + ' rest timer';
    b.addEventListener('click', () => { start(secs); panel.classList.add('open'); });
    return b;
  }

  window.RestTimer = { start, stop, parse, chip };
})();

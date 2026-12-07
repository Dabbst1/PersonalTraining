// ═══════════════════════════════════════════════════════════════
// PROGRESS CHARTS — on the Check In page, under the calendar.
//   1. Workouts per week for the last 8 weeks
//   2. Lift progress: pick an exercise, see the heaviest weight logged
//      each time, and how much it's gone up since the first log.
// Built from the same check-ins the calendar shows; nothing extra to log.
// Call ProgressCharts.render(workoutLogs) whenever check-ins change.
// ═══════════════════════════════════════════════════════════════
(function () {
  let selectedLift = null;

  const style = document.createElement('style');
  style.textContent = `
    .pc-wrap { margin-top: 48px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
    @media (max-width: 760px) { .pc-wrap { grid-template-columns: minmax(0, 1fr); } }
    .pc-card { background: var(--card, #161616); border: 1px solid var(--border, #222); padding: 22px; min-width: 0; }
    .pc-title { font-family: 'Barlow Condensed', sans-serif; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: var(--grey, #888); margin-bottom: 4px; }
    .pc-big { font-family: 'Bebas Neue', sans-serif; font-size: 2rem; color: var(--white, #f5f3ef); line-height: 1.1; }
    .pc-sub { font-size: 0.82rem; color: var(--grey, #888); margin-bottom: 14px; }
    .pc-sub b { color: #6bcf7f; font-weight: 500; }
    .pc-svg { width: 100%; height: auto; display: block; overflow: visible; }
    .pc-svg text { font-family: 'Barlow', sans-serif; font-size: 11px; fill: #888; }
    .pc-select { width: 100%; background: var(--black, #0a0a0a); border: 1px solid var(--border, #222); color: var(--white, #f5f3ef);
      padding: 10px 12px; font-family: 'Barlow', sans-serif; font-size: 0.9rem; margin-bottom: 12px; -webkit-appearance: none; border-radius: 0; }
    .pc-empty { color: var(--grey, #888); font-size: 0.88rem; line-height: 1.5; padding: 18px 0 6px; }
  `;
  document.head.appendChild(style);

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const short = s => parseDate(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // "135 lb", "135lbs", "60 kg", "50s", "135" → { value, unit }
  function weightOf(w) {
    const m = String(w || '').match(/(\d+(?:\.\d+)?)\s*(kg|kgs|lb|lbs)?/i);
    if (!m) return null;
    const value = Number(m[1]);
    if (!value) return null;
    return { value, unit: m[2] ? (m[2].toLowerCase().startsWith('k') ? 'kg' : 'lb') : '' };
  }

  function weeklyChart(logs) {
    // weeks start Monday; last 8 weeks, this week on the right
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const weeks = [];
    for (let i = 7; i >= 0; i--) {
      const start = new Date(monday); start.setDate(monday.getDate() - i * 7);
      let n = 0;
      for (let d = 0; d < 7; d++) { const day = new Date(start); day.setDate(start.getDate() + d); if (logs[ymd(day)]) n++; }
      weeks.push({ start, n });
    }
    const max = Math.max(5, ...weeks.map(w => w.n));
    const W = 320, H = 130, pad = 18, bw = (W - 8) / weeks.length;
    const bars = weeks.map((w, i) => {
      const h = Math.round((H - pad - 16) * (w.n / max));
      const x = 4 + i * bw + 4, y = H - pad - h;
      const current = i === weeks.length - 1;
      return `<rect x="${x}" y="${y}" width="${bw - 8}" height="${Math.max(h, 2)}" fill="${w.n ? (current ? '#c8102e' : '#8b0b1f') : '#222'}"/>
        ${w.n ? `<text x="${x + (bw - 8) / 2}" y="${y - 5}" text-anchor="middle" style="fill:#f5f3ef">${w.n}</text>` : ''}
        <text x="${x + (bw - 8) / 2}" y="${H - 3}" text-anchor="middle">${current ? 'Now' : w.start.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })}</text>`;
    }).join('');
    const thisWeek = weeks[weeks.length - 1].n;
    const avg = (weeks.slice(0, -1).reduce((s, w) => s + w.n, 0) / 7);
    return `<div class="pc-card">
      <div class="pc-title">Workouts per week</div>
      <div class="pc-big">${thisWeek} this week</div>
      <div class="pc-sub">${avg ? 'Averaging ' + avg.toFixed(1) + ' a week over the 7 weeks before' : 'Every check-in adds to this chart'}</div>
      <svg class="pc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Workouts per week, last 8 weeks">${bars}</svg>
    </div>`;
  }

  function liftChart(logs) {
    // heaviest logged weight per exercise per day
    const byLift = {};
    Object.keys(logs).sort().forEach(date => {
      (logs[date].exercises || []).forEach(ex => {
        const w = weightOf(ex.weight); const name = (ex.name || '').trim();
        if (!w || !name) return;
        const key = name.toLowerCase();
        byLift[key] = byLift[key] || { name, unit: w.unit, points: {} };
        if (!byLift[key].unit && w.unit) byLift[key].unit = w.unit;
        byLift[key].points[date] = Math.max(byLift[key].points[date] || 0, w.value);
      });
    });
    const lifts = Object.values(byLift).map(l => ({ ...l, series: Object.entries(l.points).map(([d, v]) => ({ d, v })) }))
      .sort((a, b) => b.series.length - a.series.length || a.name.localeCompare(b.name));

    if (!lifts.length) {
      return `<div class="pc-card"><div class="pc-title">Lift progress</div>
        <div class="pc-empty">Add the weight you used when you check in (tap a day on the calendar) and your strength progress shows up here, lift by lift.</div></div>`;
    }
    if (!selectedLift || !byLift[selectedLift]) selectedLift = lifts[0].name.toLowerCase();
    const lift = lifts.find(l => l.name.toLowerCase() === selectedLift);
    const s = lift.series.slice(-12);
    const unit = lift.unit || 'lb';
    const first = lift.series[0].v, last = lift.series[lift.series.length - 1].v, best = Math.max(...lift.series.map(p => p.v));
    const diff = last - first;

    const W = 320, H = 130, padL = 34, padR = 10, padT = 14, padB = 20;
    const lo = Math.min(...s.map(p => p.v)), hi = Math.max(...s.map(p => p.v));
    const span = hi - lo || Math.max(10, hi * 0.1);
    const yMin = Math.max(0, lo - span * 0.25), yMax = hi + span * 0.25;
    const x = i => s.length === 1 ? (padL + (W - padR)) / 2 : padL + (i * (W - padL - padR)) / (s.length - 1);
    const y = v => padT + (H - padT - padB) * (1 - (v - yMin) / (yMax - yMin));
    const path = s.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    const dots = s.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${i === s.length - 1 ? 4.5 : 3}" fill="${i === s.length - 1 ? '#c8102e' : '#f5f3ef'}"><title>${short(p.d)}: ${p.v} ${unit}</title></circle>`).join('');
    const fmtN = n => Number.isInteger(n) ? n : n.toFixed(1);
    const grid = [yMin, (yMin + yMax) / 2, yMax].map(v => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="#222"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`).join('');
    const xl = s.length > 1 ? `<text x="${x(0)}" y="${H - 3}" text-anchor="start">${short(s[0].d)}</text><text x="${x(s.length - 1)}" y="${H - 3}" text-anchor="end">${short(s[s.length - 1].d)}</text>` : `<text x="${x(0)}" y="${H - 3}" text-anchor="middle">${short(s[0].d)}</text>`;

    return `<div class="pc-card">
      <div class="pc-title">Lift progress</div>
      <select class="pc-select" id="pc-lift">${lifts.map(l => `<option value="${esc(l.name.toLowerCase())}" ${l.name.toLowerCase() === selectedLift ? 'selected' : ''}>${esc(l.name)} (${l.series.length})</option>`).join('')}</select>
      <div class="pc-big">${fmtN(last)} ${unit}</div>
      <div class="pc-sub">${lift.series.length > 1 ? (diff > 0 ? `<b>+${fmtN(diff)} ${unit}</b> since your first log` : diff < 0 ? `${fmtN(diff)} ${unit} since your first log` : 'Same as your first log') + ` · best ${fmtN(best)} ${unit}` : 'Log it again to see your trend'}</div>
      <svg class="pc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(lift.name)} weight over time">${grid}<path d="${path}" fill="none" stroke="#c8102e" stroke-width="2.5" stroke-linejoin="round"/>${dots}${xl}</svg>
    </div>`;
  }

  function render(logs) {
    let host = document.getElementById('progress-charts');
    if (!host) return;
    host.innerHTML = `<div class="pc-wrap">${weeklyChart(logs || {})}${liftChart(logs || {})}</div>`;
    const sel = document.getElementById('pc-lift');
    if (sel) sel.addEventListener('change', () => { selectedLift = sel.value; render(logs); });
  }

  window.ProgressCharts = { render };
})();

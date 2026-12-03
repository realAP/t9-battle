import { diffHtml, editorHtml, esc, fitFontSize, formatTime, showCursor, statusBarHtml } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
const live = new Map(); // playerId → view
let lastSent = new Set();
let targetKey = ''; // wofür die Schrift des Zieltexts zuletzt gemessen wurde
let tileFont = null; // px, Schrift in den Kacheln
let tileKey = '';
let fontEpoch = 0; // zählt hoch, wenn die Pixelschrift nachgeladen ist

const now = () => Date.now() + offset;

const socket = io({ auth: { role: 'tv', token } });
socket.on('reload', () => location.reload());
socket.on('state', (s) => {
  offset = s.now - Date.now();
  state = s;
  for (const p of s.players) {
    if (p.entry?.live) live.set(p.id, p.entry.live);
    else if (!p.entry || p.entry.status === 'typing') live.delete(p.id);
  }
  render();
});
socket.on('live', ({ id, view }) => {
  live.set(id, view);
  const el = document.querySelector(`[data-pid="${id}"] .nk`);
  if (!el) return;
  el.innerHTML = tileDisplay(id);
  showCursor(el);
});
addEventListener('resize', render);
document.fonts?.addEventListener('loadingdone', () => {
  fontEpoch++;
  render();
});

function layout(n) {
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : n <= 6 ? 3 : 4;
  const rows = Math.max(1, Math.ceil(n / cols));
  return { cols, rows, head: rows >= 3 ? 3.2 : 4 }; // head: Schrift von Name und Zeit in vh
}

/**
 * Zieltext so groß wie möglich: kurze Texte füllen die Zeile, lange schrumpfen, bis sie
 * in 14 % der Bildhöhe passen (max-height in tv.css). Während getippt wird, darf die Schrift größer werden.
 */
function fitTarget(text, playing) {
  const el = $('targetText');
  const vh = innerHeight / 100;
  const key = [text, el.clientWidth, innerHeight, playing, fontEpoch].join('|');
  if (key === targetKey) return;
  targetKey = key;
  const max = (playing ? 7.5 : 4.4) * vh;
  // Passt der Text bei ordentlicher Größe in eine Zeile, bleibt er einzeilig: Das lässt den Handys mehr Platz.
  const oneLine = Math.floor(Math.min(max, (el.clientWidth / textWidthAt100(el, text)) * 98)); // 2 % Luft
  if (oneLine >= 5 * vh || oneLine >= max) el.style.fontSize = `${oneLine}px`;
  else fitFontSize(el, esc(text), 2.4 * vh, max); // mehrzeilig, begrenzt durch max-height in tv.css
}

/** Breite des Texts in einer Zeile bei 100 px Schriftgröße, in der Schrift von `host`. */
function textWidthAt100(host, text) {
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:100px';
  probe.textContent = text;
  host.append(probe);
  const { width } = probe.getBoundingClientRect();
  probe.remove();
  return width || 1;
}

/**
 * Schrift in den Kacheln: so groß, dass der ganze Zieltext plus eine Zeile Reserve hineinpasst.
 * Alle Kacheln sind gleich groß, gemessen wird an der ersten – und nur, wenn sich Text oder Platz ändern.
 */
function fitTiles(target) {
  const grid = document.querySelector('.grid');
  const body = grid?.querySelector('.tile .nk-body');
  if (!body || !target) return;
  const vh = innerHeight / 100;
  const key = [target, body.clientWidth, body.clientHeight, fontEpoch].join('|');
  if (key !== tileKey) {
    tileKey = key;
    tileFont = fitFontSize(body, `${esc(target)}<span class="cursor"></span>\n `, 1.6 * vh, 14 * vh);
    body.style.fontSize = ''; // die Größe kommt für alle Kacheln über --fs
  }
  grid.style.setProperty('--fs', `${tileFont}px`);
}

function playerEntry(id) {
  return state.players.find((p) => p.id === id)?.entry ?? null;
}

function tileDisplay(id) {
  const e = playerEntry(id);
  if (e?.status === 'sent') {
    return statusBarHtml('Gesendet ✓', '') + `<div class="nk-body">${esc(e.sentText)}</div>`;
  }
  const v = live.get(id);
  const menu = v?.screen === 'options' ? 'Optionen…' : v?.screen === 'sending' ? 'sendet…' : '';
  const typed = (v?.text ?? '') + (v?.composing ?? '') + (v?.after ?? '');
  // Ohne Softkey-Zeile: Auf dem TV zählt der Platz für den Text.
  return statusBarHtml(v?.mode ?? 'Abc', menu || String(160 - typed.length)) + `<div class="nk-body">${editorHtml(v)}</div>`;
}

function tileTime(p) {
  const r = state.round;
  const e = p.entry;
  if (!r || !e) return '';
  if (e.status === 'sent') return formatTime(e.elapsedMs);
  if (r.phase === 'running') return formatTime(now() - r.startAt);
  return '';
}

function renderGrid() {
  const n = state.players.length;
  const { cols, rows, head } = layout(n);
  const r = state.round;
  // Im Modus „Beitreten“ zeigt das TV auch während einer Runde die QR-Codes statt der Handys.
  const inRound = state.tvMode !== 'join' && r && (r.phase === 'countdown' || r.phase === 'running');
  const linkById = new Map((state.links ?? []).map((l) => [l.id, l]));
  const tiles = state.players.map((p) => {
    const sent = inRound && p.entry?.status === 'sent';
    const head = `<div class="tile-head"><div class="tile-name">${esc(p.name)}</div>${
      inRound ? `<div class="tile-time">${tileTime(p)}</div>` : `<span class="badge ${p.connected ? 'ok' : ''}">${p.connected ? 'verbunden' : 'scannen'}</span>`
    }</div>`;
    let body;
    if (inRound) body = `<div class="nk">${tileDisplay(p.id)}</div>`;
    else if (!p.connected && linkById.has(p.id)) body = `<div class="join"><div class="qr">${linkById.get(p.id).qr}</div><p>QR-Code scannen</p></div>`;
    else body = `<div class="ready">✓</div>`;
    const cls = ['tile', sent ? 'sent' : '', !p.connected && inRound ? 'offline' : '', sent && !lastSent.has(p.id) ? 'flash' : ''].join(' ');
    return `<div class="${cls}" data-pid="${p.id}">${head}${body}</div>`;
  });
  lastSent = new Set(state.players.filter((p) => p.entry?.status === 'sent').map((p) => p.id));
  const hint = !inRound && n ? `<p class="hint">Scanne den QR-Code mit deinem Namen – das Handy ist dein Nokia.</p>` : '';
  const empty = n ? '' : `<p class="hint">Noch keine Spieler:innen angelegt.</p>`;
  return `${hint}${empty}<div class="grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));--head:${head}vh${tileFont ? `;--fs:${tileFont}px` : ''}">${tiles.join('')}</div>`;
}

function renderResults() {
  const r = state.round;
  const rows = r.results ?? [];
  const winner = rows.find((x) => x.winner);
  const items = rows
    .slice(0, 8)
    .map(
      (x) => `<div class="res ${x.winner ? 'winner' : ''} ${x.status === 'dnf' ? 'dnf' : ''}">
        <div class="place">${x.winner ? '★' : x.place}</div>
        <div class="name">${esc(x.name)}</div>
        <div class="sent">${diffHtml(x.segments, x.sentText) || '&nbsp;'}</div>
        <div class="meta">${x.status === 'sent' ? formatTime(x.elapsedMs) : 'nicht gesendet'}<small>${x.errors === 0 ? 'fehlerfrei' : `${x.errors} Fehler`}</small></div>
      </div>`,
    )
    .join('');
  const none = winner ? '' : `<p class="nowinner">Niemand fehlerfrei – kein Sieg in dieser Runde. Platz 1 hat die wenigsten Fehler.</p>`;
  return `${none}<div class="results">${items}</div>`;
}

function renderBoard() {
  const rows = state.scoreboard
    .map(
      (x, i) => `<tr><td>${i + 1}.</td><td>${esc(x.name)}</td><td>${x.wins}</td><td>${x.clean}</td><td>${formatTime(x.best)}</td></tr>`,
    )
    .join('');
  return `<h2 class="title">Gesamtwertung · ${state.roundsPlayed} Runde${state.roundsPlayed === 1 ? '' : 'n'}</h2>
    <table class="board"><thead><tr><th></th><th>Name</th><th>Siege</th><th>fehlerfrei</th><th>Bestzeit</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function render() {
  if (!state) return;
  const r = state.round;
  // „playing“: Es wird getippt und das TV zeigt die Runde. Dann weicht der Kopf dem Zieltext.
  const playing = state.tvMode === 'round' && r?.phase === 'running';
  document.body.classList.toggle('playing', playing);
  $('round').textContent = r ? `Runde ${r.no}` : 'Lobby';
  $('target').hidden = !r?.target;
  if (r?.target) {
    $('targetLabel').textContent = playing ? `Runde ${r.no} · diese SMS tippen` : 'Diese SMS tippen';
    $('targetText').textContent = r.target;
  }

  let html;
  if (state.tvMode === 'scoreboard') html = renderBoard();
  else if (state.tvMode === 'join') html = renderGrid();
  else if (r?.phase === 'finished') html = renderResults();
  else html = renderGrid();
  $('main').innerHTML = html;
  tick(); // setzt die Uhr, bevor gemessen wird: sie teilt sich die Zeile mit dem Zieltext
  if (r?.target) fitTarget(r.target, playing);
  fitTiles(r?.target);
  for (const el of document.querySelectorAll('.tile .nk')) showCursor(el);
}

function tick() {
  if (!state) return;
  const r = state.round;
  $('clock').textContent = r?.phase === 'running' ? formatTime(now() - r.startAt) : '';
  const ov = $('overlay');
  if (r?.phase === 'countdown' && state.tvMode === 'round') {
    const n = Math.max(1, Math.ceil((r.startAt - now()) / 1000));
    ov.hidden = false;
    ov.innerHTML = `${n}<div class="sub">Runde ${r.no} – Handys bereit!</div>`;
  } else ov.hidden = true;
  if (r?.phase === 'running') {
    for (const p of state.players) {
      const el = document.querySelector(`[data-pid="${p.id}"] .tile-time`);
      if (el) el.textContent = tileTime(p);
    }
  }
}
setInterval(tick, 100);

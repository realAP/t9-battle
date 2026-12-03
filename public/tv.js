import { diffHtml, editorHtml, esc, formatTime, softkeysHtml, statusBarHtml } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
const live = new Map(); // playerId → view
let lastSent = new Set();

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
  if (el) el.innerHTML = tileDisplay(id);
});

function layout(n) {
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : n <= 6 ? 3 : 4;
  const rows = Math.max(1, Math.ceil(n / cols));
  const fs = Math.min(cols <= 2 ? 7 : cols === 3 ? 5.5 : 4.2, rows >= 3 ? 3.2 : rows === 2 ? 4.4 : 9);
  return { cols, rows, fs };
}

function playerEntry(id) {
  return state.players.find((p) => p.id === id)?.entry ?? null;
}

function tileDisplay(id) {
  const e = playerEntry(id);
  if (e?.status === 'sent') {
    return statusBarHtml('Gesendet ✓', '') + `<div class="nk-body"><div class="inner">${esc(e.sentText)}</div></div>` + softkeysHtml('', '');
  }
  const v = live.get(id);
  const menu = v?.screen === 'options' ? 'Optionen…' : v?.screen === 'sending' ? 'sendet…' : '';
  return (
    statusBarHtml(v?.mode ?? 'Abc', menu || String(160 - ((v?.text ?? '') + (v?.composing ?? '')).length)) +
    `<div class="nk-body"><div class="inner">${editorHtml(v)}</div></div>` +
    softkeysHtml('Optionen', 'Löschen')
  );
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
  const { cols, rows, fs } = layout(n);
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
  return `${hint}${empty}<div class="grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));--fs:${fs}vh">${tiles.join('')}</div>`;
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
  $('round').textContent = r ? `Runde ${r.no}` : 'Lobby';
  $('target').innerHTML = r?.target ? `<small>Diese SMS tippen</small>${esc(r.target)}` : '';

  let html;
  if (state.tvMode === 'scoreboard') html = renderBoard();
  else if (state.tvMode === 'join') html = renderGrid();
  else if (r?.phase === 'finished') html = renderResults();
  else html = renderGrid();
  $('main').innerHTML = html;
  tick();
}

function tick() {
  if (!state) return;
  const r = state.round;
  $('clock').textContent = r?.phase === 'running' ? formatTime(now() - r.startAt) : r?.phase === 'finished' ? '' : '';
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

import { esc, formatTime } from '/shared/nokia.js';
import { untypeable } from '/shared/t9.js?v=2';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

$('regieLink').href = `/regie/${token}`;

let state = null;
let offset = 0;
let playersKey = '';
let textsKey = '';

const socket = io({ auth: { role: 'admin', token } });
socket.on('connect', () => { $('conn').textContent = 'verbunden'; $('conn').className = 'conn ok'; });
socket.on('disconnect', () => { $('conn').textContent = 'getrennt'; $('conn').className = 'conn'; });
socket.on('state', (s) => {
  offset = s.now - Date.now();
  state = s;
  render();
});
socket.on('live', () => {}); // Texte bleiben auf TV und Handy

function cmd(type, data = {}) {
  return new Promise((resolve) => {
    socket.emit('cmd', { type, ...data }, (res) => {
      if (!res?.ok) flash(res?.error ?? 'Fehler', 9000);
      resolve(res);
    });
  });
}

function flash(text, ms = 4000) {
  const m = $('msg');
  m.textContent = text;
  m.hidden = false;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (m.hidden = true), ms);
}

/** Warnt schon beim Tippen, wenn der eigene Text Zeichen enthält, die es auf dem Handy nicht gibt. */
function checkCustomText() {
  const bad = untypeable($('customText').value);
  $('textHint').hidden = !bad.length;
  $('textHint').textContent = `Das Handy kann diese Zeichen nicht tippen: ${bad.map((c) => `„${c}“`).join(' ')}`;
}

// ---------- Rendering ----------

function render() {
  renderRound();
  renderPlayers();
  renderTexts();
  renderBoard();
  $('tvOpen').href = state.tvUrl;
  $('baseInfo').textContent = `Aktuell: ${state.baseUrl}${state.baseUrlOverride ? '' : ' (automatisch erkannt – PUBLIC_URL oder Feld oben setzt sie fest)'}`;
  if (document.activeElement !== $('baseUrl')) $('baseUrl').value = state.baseUrlOverride;
  $('tvRound').classList.toggle('primary', state.tvMode === 'round');
  $('tvBoard').classList.toggle('primary', state.tvMode === 'scoreboard');
  $('tvJoin').classList.toggle('primary', state.tvMode === 'join');
}

function renderRound() {
  const r = state.round;
  const busy = r && (r.phase === 'countdown' || r.phase === 'running');
  $('roundForm').hidden = !!busy;
  $('endBtn').hidden = !busy;
  $('endBtn').textContent = r?.phase === 'countdown' ? 'Countdown abbrechen' : 'Runde jetzt beenden';

  let status = `Noch keine Runde gespielt.`;
  if (r?.phase === 'countdown') status = `Runde ${r.no}: Countdown läuft…`;
  if (r?.phase === 'running') status = `Runde ${r.no} läuft – <span id="adminClock"></span>`;
  if (r?.phase === 'finished') status = `Runde ${r.no} beendet. Nächste Runde wählen und starten.`;
  $('roundStatus').innerHTML = status;

  if (!r) { $('progress').innerHTML = ''; return; }
  if (r.phase === 'finished') {
    $('progress').innerHTML = `<table class="tbl"><thead><tr><th>#</th><th>Name</th><th>Zeit</th><th>Fehler</th></tr></thead><tbody>${r.results
      .map((x) => `<tr class="${x.winner ? 'win' : ''}"><td>${x.winner ? '★' : x.place}</td><td>${esc(x.name)}</td><td>${x.status === 'sent' ? formatTime(x.elapsedMs) : 'nicht gesendet'}</td><td>${x.errors}</td></tr>`)
      .join('')}</tbody></table>`;
    return;
  }
  $('progress').innerHTML = `<ul class="prog">${state.players
    .map((p) => {
      const e = p.entry;
      const st = !e ? '–' : e.status === 'sent' ? `✓ gesendet ${formatTime(e.elapsedMs)}` : p.connected ? 'tippt…' : '⚠ offline';
      return `<li><b>${esc(p.name)}</b><span>${st}</span></li>`;
    })
    .join('')}</ul>`;
}

function renderPlayers() {
  const linkById = new Map(state.links.map((l) => [l.id, l]));
  const key = JSON.stringify(state.players.map((p) => [p.id, p.name, linkById.get(p.id)?.url]));
  if (key !== playersKey && !$('players').contains(document.activeElement)) {
    playersKey = key;
    $('players').innerHTML = state.players
      .map((p, i) => {
        const l = linkById.get(p.id);
        return `<div class="player" data-id="${p.id}">
          <button class="qr" data-act="qr" title="QR-Code groß anzeigen">${l?.qr ?? ''}</button>
          <div class="pinfo">
            <label>Name <input class="name" value="${esc(p.name)}" maxlength="20" data-act="name"></label>
            <div class="status" data-status></div>
            <div class="row">
              <button class="btn small" data-act="copy">Link kopieren</button>
              <button class="btn small" data-act="token" title="Alten Link ungültig machen">Neuer Link</button>
              <button class="btn small danger" data-act="remove">Entfernen</button>
            </div>
          </div>
        </div>`;
      })
      .join('') || '<p class="muted">Noch niemand angelegt.</p>';
  }
  for (const p of state.players) {
    const el = document.querySelector(`.player[data-id="${p.id}"] [data-status]`);
    if (el) {
      el.textContent = p.connected ? '● verbunden' : '○ noch nicht verbunden';
      el.className = `status ${p.connected ? 'ok' : ''}`;
    }
  }
}

function renderTexts() {
  const key = JSON.stringify(state.texts);
  const sel = $('textSelect');
  if (key !== textsKey) {
    textsKey = key;
    const prev = sel.value;
    sel.innerHTML = state.texts.map((t) => `<option>${esc(t)}</option>`).join('');
    if (state.texts.includes(prev)) sel.value = prev;
    if (document.activeElement !== $('texts')) $('texts').value = state.texts.join('\n');
  }
}

function renderBoard() {
  if (!state.scoreboard.length || !state.roundsPlayed) {
    $('board').innerHTML = '<p class="muted">Noch keine Ergebnisse.</p>';
    return;
  }
  $('board').innerHTML = `<table class="tbl"><thead><tr><th></th><th>Name</th><th>Siege</th><th>fehlerfrei</th><th>Bestzeit</th></tr></thead><tbody>${state.scoreboard
    .map((x, i) => `<tr><td>${i + 1}.</td><td>${esc(x.name)}</td><td>${x.wins}</td><td>${x.clean}</td><td>${formatTime(x.best)}</td></tr>`)
    .join('')}</tbody></table>`;
}

setInterval(() => {
  const el = $('adminClock');
  const r = state?.round;
  if (el && r?.phase === 'running') {
    const t = Date.now() + offset;
    el.textContent = `${formatTime(t - r.startAt)} (Limit ${formatTime(r.endsAt - r.startAt)})`;
  }
}, 200);

// ---------- Aktionen ----------

$('startBtn').onclick = () => {
  const target = $('customText').value.trim() || $('textSelect').value;
  cmd('startRound', { target, timeLimitSec: Number($('timeLimit').value) }).then((res) => {
    if (res?.ok) $('customText').value = '';
    checkCustomText();
  });
};
$('customText').addEventListener('input', checkCustomText);
$('endBtn').onclick = () => cmd('endRound');
$('addBtn').onclick = () => cmd('addPlayers', { count: Number($('addCount').value) });
$('saveTexts').onclick = () => {
  textsKey = '';
  cmd('setTexts', { texts: $('texts').value.split('\n') }).then((res) => res?.ok && flash('Texte gespeichert'));
};
$('saveBase').onclick = () => cmd('setBaseUrl', { url: $('baseUrl').value });
$('tvRound').onclick = () => cmd('tvMode', { mode: 'round' });
$('tvBoard').onclick = () => cmd('tvMode', { mode: 'scoreboard' });
$('tvJoin').onclick = () => cmd('tvMode', { mode: 'join' });
$('tvCopy').onclick = () => copy(state.tvUrl);
$('resetBtn').onclick = () => confirm('Wirklich alle Rundenergebnisse löschen?') && cmd('resetHistory');
$('reloadBtn').onclick = () => cmd('reloadClients');

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    flash('Link kopiert');
  } catch {
    prompt('Link kopieren:', text);
  }
}

$('players').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  const id = e.target.closest('.player')?.dataset.id;
  if (!btn || !id) return;
  const p = state.players.find((x) => x.id === id);
  const link = state.links.find((l) => l.id === id);
  switch (btn.dataset.act) {
    case 'qr':
      $('qrBig').innerHTML = link.qr;
      $('qrName').textContent = `${p.name} · ${link.url}`;
      $('qrDialog').showModal();
      break;
    case 'copy':
      copy(link.url);
      break;
    case 'token':
      if (confirm(`Neuen Link für ${p.name} erzeugen? Der alte QR-Code funktioniert dann nicht mehr.`)) cmd('newToken', { id });
      break;
    case 'remove':
      if (confirm(`${p.name} entfernen?`)) cmd('removePlayer', { id });
      break;
  }
});
$('players').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'name') return;
  const id = e.target.closest('.player').dataset.id;
  cmd('renamePlayer', { id, name: e.target.value });
});
$('players').addEventListener('focusout', () => setTimeout(() => state && renderPlayers(), 0));

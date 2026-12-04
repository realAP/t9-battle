// Show-TV: Titel, Punktestand, Spiel-Einleitung (beim Prompt-Spiel mit QR-Code), T9 (eingebettet), Finale.
import { esc } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
let mainKey = ''; // wofür #main zuletzt gebaut wurde

const now = () => Date.now() + offset;

const socket = io({ auth: { role: 'show', token } });
socket.on('reload', () => location.reload());
socket.on('show', (s) => {
  offset = s.now - Date.now();
  state = s;
  render();
});

/** mm:ss, aufgerundet auf die Sekunde – eine Uhr, die herunterzählt. */
function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const points = (n) => `${n} Punkt${n === 1 ? '' : 'e'}`;
const teamName = (id) => state.teams.find((t) => t.id === id)?.name ?? '?';
/** Regeltext mit eingesetztem Lösungswort (Prompt-Spiel). */
const fill = (text) => text.replaceAll('[password]', state.secret);

// ---------- Ansichten ----------

function renderTitle() {
  const teams = state.teams.map((t) => `<span class="chip ${t.gesellschafter ? 'gold' : ''}">${esc(t.name)}</span>`).join('');
  return `<div class="title-screen">
    <h1>${esc(state.title)}</h1>
    <div class="facts">
      <div class="fact"><b>${state.teams.length}</b><span>Teams</span></div>
      <div class="fact"><b>${mmss(state.timer.durationMs).replace(/:00$/, '')}</b><span>Minuten</span></div>
      <div class="fact"><b>1 · 2 · 3 …</b><span>Spiel 1 bringt 1 Punkt, Spiel 2 bringt 2 Punkte, Spiel 3 bringt 3</span></div>
      <div class="fact"><b>Top ${state.top}</b><span>Landen die Gesellschafter unter den ersten ${state.top}, gewinnen sie</span></div>
    </div>
    <div class="chips">${teams}</div>
  </div>`;
}

function boardRows() {
  const rows = state.standings;
  const max = Math.max(1, ...rows.map((r) => r.points));
  // Die Linie steht unter dem letzten Team, das noch in den Top-Plätzen liegt.
  const lastTop = rows.findLastIndex((r) => r.place <= state.top);
  return rows
    .map((r, i) => {
      const line = i === lastTop && i < rows.length - 1 ? `<div class="cut"><span>Top ${state.top}</span></div>` : '';
      return `<div class="rank ${r.gesellschafter ? 'gs' : ''} ${r.place <= state.top ? 'in' : ''}">
        <div class="place">${r.place}.</div>
        <div class="name">${esc(r.name)}${r.gesellschafter && !/gesellschafter/i.test(r.name) ? '<small>Gesellschafter</small>' : ''}</div>
        <div class="bar"><i style="width:${(r.points / max) * 100}%"></i></div>
        <div class="pts">${r.points}</div>
      </div>${line}`;
    })
    .join('');
}

function renderBoard() {
  const played = state.games.filter((g) => g.no !== null).sort((a, b) => b.no - a.no);
  const last = played
    .slice(0, 4)
    .map((g) => {
      const winners = Object.entries(g.awards)
        .map(([id, p]) => `${esc(teamName(id))} +${p}`)
        .join(', ');
      return `<span class="chip">Spiel ${g.no}: ${esc(g.title)}${winners ? ` → <b>${winners}</b>` : ''}</span>`;
    })
    .join('');
  return `<h2 class="title">Punktestand${state.played ? ` nach ${state.played} Spiel${state.played === 1 ? '' : 'en'}` : ''}</h2>
    <div class="ranks">${boardRows()}</div>
    <div class="chips small">${last}</div>`;
}

function introHead(g) {
  return `<div class="intro-head">
      <span class="no">Spiel ${g.no ?? g.value}</span>
      <span class="worth">${points(g.value)}</span>
      ${g.kind ? `<span class="chip">${esc(g.kind)}</span>` : ''}
      ${g.host ? `<span class="chip">Moderation: ${esc(g.host)}</span>` : ''}
    </div>
    <h1>${esc(g.title)}</h1>`;
}

/** Prompt-Spiel: die Anleitung im Großen. Links die Schritte, rechts der QR-Code zur Anleitung fürs Handy. */
function renderGuide(g) {
  const steps = g.rules.map((r) => `<li>${esc(fill(r))}</li>`).join('');
  return `<div class="intro guide">
    ${introHead(g)}
    <div class="guide-body">
      <ol class="steps">${steps}</ol>
      <div class="guide-qr">
        <div class="qr">${state.guide.qr}</div>
        <p>Scannen und Prompt kopieren</p>
      </div>
    </div>
  </div>`;
}

function renderIntro() {
  const g = state.games.find((x) => x.id === state.currentGameId);
  if (!g) return renderTitle();
  if (g.app === 'hack') return renderGuide(g);
  const rules = g.rules.map((r) => `<li>${esc(r)}</li>`).join('');
  return `<div class="intro">
    ${introHead(g)}
    <ul class="rules">${rules}</ul>
  </div>`;
}

function renderFinal() {
  const v = state.verdict;
  let head = `<h1>Endstand</h1>`;
  if (v) {
    head = v.gesellschafterWin
      ? `<h1 class="win">Die Gesellschafter gewinnen!</h1><p>Platz ${v.place} – sie stehen in den Top ${state.top}.</p>`
      : `<h1 class="lose">Die Gesellschafter sind geschlagen!</h1><p>Platz ${v.place} – das reicht nicht für die Top ${state.top}.</p>`;
  }
  return `<div class="final">${head}</div><div class="ranks">${boardRows()}</div>`;
}

// ---------- Rahmen ----------

function render() {
  if (!state) return;
  const s = state.screen;
  document.body.dataset.screen = s;
  $('brand').textContent = state.title;
  // Kopfzeile: beim T9 das T9-Spiel nennen (falls gestartet), sonst das zuletzt eingeleitete.
  const g = state.games.find((x) => (s === 't9' ? x.app === 't9' && x.no !== null : x.id === state.currentGameId));
  $('sub').textContent = s === 'board' || s === 'title' || s === 'final' || s === 'intro' || !g ? '' : `Spiel ${g.no ?? g.value} · ${g.title} · ${points(g.value)}`;

  // T9 läuft in seiner eigenen TV-Seite; die Show legt nur Kopfzeile und Uhr darüber.
  const frame = $('t9');
  frame.hidden = s !== 't9';
  if (s === 't9' && !frame.src) frame.src = `/tv/${token}`;
  $('main').hidden = s === 't9';

  let html = '';
  if (s === 'title') html = renderTitle();
  else if (s === 'board') html = renderBoard();
  else if (s === 'intro') html = renderIntro();
  else if (s === 'final') html = renderFinal();
  // Nur neu bauen, wenn sich etwas geändert hat – sonst zucken Animationen bei jedem Broadcast.
  const key = `${s}|${html}`;
  if (key !== mainKey) {
    mainKey = key;
    $('main').innerHTML = html;
  }
  tick();
}

function tick() {
  if (!state) return;
  const t = state.timer;
  const left = t.remainingMs - (t.running ? now() - state.now : 0);
  const el = $('timer');
  const untouched = !t.running && t.remainingMs === t.durationMs;
  el.textContent = left <= 0 ? 'Zeit um!' : mmss(left);
  el.className = `timer ${untouched ? 'idle' : ''} ${left <= 0 ? 'over' : left <= 5 * 60 * 1000 ? 'low' : ''} ${!t.running && !untouched && left > 0 ? 'paused' : ''}`;
}
setInterval(tick, 200);

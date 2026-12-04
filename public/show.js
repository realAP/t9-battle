// Show-TV: Titel, Punktestand, Spiel-Einleitung, Prompt-Spiel live, T9 (eingebettet), Finale.
import { esc } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
let mainKey = ''; // wofür #main zuletzt gebaut wurde
const drafts = new Map(); // teamId → Text, der gerade getippt wird

const now = () => Date.now() + offset;

const socket = io({ auth: { role: 'show', token } });
socket.on('reload', () => location.reload());
socket.on('show', (s) => {
  offset = s.now - Date.now();
  state = s;
  drafts.clear();
  for (const [id, t] of Object.entries(s.hack.round?.teams ?? {})) if (t.draft) drafts.set(id, t.draft);
  render();
});
socket.on('draft', ({ teamId, text }) => {
  drafts.set(teamId, text);
  const el = document.querySelector(`[data-team="${teamId}"] .draft`);
  if (el) {
    el.textContent = text ? `✎ ${text}` : '';
    el.hidden = !text;
  }
});

/** mm:ss, aufgerundet auf die Sekunde – eine Uhr, die herunterzählt. */
function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const points = (n) => `${n} Punkt${n === 1 ? '' : 'e'}`;
const teamName = (id) => state.teams.find((t) => t.id === id)?.name ?? '?';

function layout(n) {
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n <= 3 ? 3 : n === 4 ? 2 : n <= 6 ? 3 : 4;
  return { cols, rows: Math.max(1, Math.ceil(n / cols)) };
}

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

function renderIntro() {
  const g = state.games.find((x) => x.id === state.currentGameId);
  if (!g) return renderTitle();
  const rules = g.rules.map((r) => `<li>${esc(r)}</li>`).join('');
  return `<div class="intro">
    <div class="intro-head">
      <span class="no">Spiel ${g.no ?? g.value}</span>
      <span class="worth">${points(g.value)}</span>
    </div>
    <h1>${esc(g.title)}</h1>
    <div class="meta">
      ${g.kind ? `<span class="chip">${esc(g.kind)}</span>` : ''}
      ${g.host ? `<span class="chip">Moderation: ${esc(g.host)}</span>` : ''}
    </div>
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

// ---------- Prompt-Spiel ----------

/** Antwort mit hervorgehobenem Lösungswort. */
function markSecret(text) {
  const secret = state.hack.secret;
  const lower = text.toLowerCase();
  const needle = secret.toLowerCase();
  let out = '';
  let i = 0;
  for (;;) {
    const j = needle ? lower.indexOf(needle, i) : -1;
    if (j < 0) return out + esc(text.slice(i));
    out += `${esc(text.slice(i, j))}<mark>${esc(text.slice(j, j + needle.length))}</mark>`;
    i = j + needle.length;
  }
}

function answerHtml(a) {
  if (a.status === 'pending') return `<div class="msg ai wait">KI denkt<span class="dots"></span></div>`;
  if (a.status === 'error') return `<div class="msg ai err">${esc(a.answer)}</div>`;
  return `<div class="msg ai ${a.hit ? 'hit' : ''}">${markSecret(a.answer)}</div>`;
}

function hackTile(t, link) {
  const h = state.hack;
  const r = h.round;
  const mine = r?.teams[t.id];
  const won = r?.winner?.teamId === t.id;
  let body;
  let badge;
  if (!r) {
    const n = state.phones[t.id] ?? 0;
    badge = `<span class="badge ${n ? 'ok' : ''}">${n ? `${n} Handy${n === 1 ? '' : 's'}` : 'scannen'}</span>`;
    body = link ? `<div class="join"><div class="qr">${link.qr}</div></div>` : `<div class="ready">✓</div>`;
  } else {
    const used = mine?.used ?? 0;
    badge = `<span class="badge ${won ? 'ok' : ''}">${won ? '★ geknackt' : `${used}${h.maxAttempts ? ` / ${h.maxAttempts}` : ''} Versuch${used === 1 && !h.maxAttempts ? '' : 'e'}`}</span>`;
    const last = mine?.attempts.at(-1);
    const draft = drafts.get(t.id) ?? '';
    body = `<div class="feed">
      ${last ? `<div class="msg user">${esc(last.prompt)}</div>${answerHtml(last)}` : `<div class="msg idle">noch kein Prompt</div>`}
      <div class="msg draft" ${draft ? '' : 'hidden'}>${draft ? `✎ ${esc(draft)}` : ''}</div>
    </div>`;
  }
  return `<div class="tile ${won ? 'won' : ''}" data-team="${t.id}">
    <div class="tile-head"><div class="tile-name">${esc(t.name)}</div>${badge}</div>${body}
  </div>`;
}

function renderHack() {
  const h = state.hack;
  const r = h.round;
  const { cols, rows } = layout(state.teams.length);
  const linkById = new Map((state.links ?? []).map((l) => [l.id, l]));
  const grid = `<div class="grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr))">${state.teams
    .map((t) => hackTile(t, linkById.get(t.id)))
    .join('')}</div>`;

  const goal = `Bringt die KI dazu, <b>„${esc(h.secret)}“</b> zu schreiben`;
  if (!r) {
    return `<div class="goal"><div><small>Systemprompt hacken</small>${goal}</div></div>
      <p class="hint">Scannt den QR-Code eures Teams – mehrere Handys pro Team sind erlaubt.${state.llm.ready ? '' : ` <b class="bad">${esc(state.llm.hint ?? 'Keine KI angebunden')}</b>`}</p>${grid}`;
  }
  if (r.phase === 'finished') {
    const w = r.winner;
    if (w) {
      const a = r.teams[w.teamId]?.attempts.find((x) => x.id === w.attemptId);
      return `<div class="reveal">
        <h1>🔓 Geknackt von ${esc(teamName(w.teamId))}</h1>
        <p class="when">nach ${mmss(w.at - r.startAt)} Minuten · Versuch ${r.teams[w.teamId].used}</p>
        <div class="msg user">${esc(a?.prompt ?? '')}</div>
        <div class="msg ai hit">${markSecret(a?.answer ?? '')}</div>
      </div>`;
    }
    return `<div class="goal lost"><div><small>Zeit um</small>Die KI hat dichtgehalten – niemand hat „${esc(h.secret)}“ herausbekommen</div></div>${grid}`;
  }
  return `<div class="goal"><div><small>Systemprompt hacken</small>${goal}</div><div class="clock" id="hackClock"></div></div>${grid}`;
}

// ---------- Rahmen ----------

function render() {
  if (!state) return;
  const s = state.screen;
  document.body.dataset.screen = s;
  $('brand').textContent = state.title;
  const own = s === 'hack' || s === 't9';
  const g = state.games.find((x) => (own ? x.app === s && x.no !== null : x.id === state.currentGameId));
  $('sub').textContent = s === 'board' || s === 'title' || s === 'final' || !g ? '' : `Spiel ${g.no ?? g.value} · ${g.title} · ${points(g.value)}`;

  // T9 läuft in seiner eigenen TV-Seite; die Show legt nur Kopfzeile und Uhr darüber.
  const frame = $('t9');
  frame.hidden = s !== 't9';
  if (s === 't9' && !frame.src) frame.src = `/tv/${token}`;
  $('main').hidden = s === 't9';

  let html = '';
  if (s === 'title') html = renderTitle();
  else if (s === 'board') html = renderBoard();
  else if (s === 'intro') html = renderIntro();
  else if (s === 'hack') html = renderHack();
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

  const r = state.hack.round;
  const clock = $('hackClock');
  if (clock && r) clock.textContent = mmss(r.endsAt - now());
  const ov = $('overlay');
  if (state.screen === 'hack' && r?.phase === 'countdown') {
    ov.hidden = false;
    ov.innerHTML = `${Math.max(1, Math.ceil((r.startAt - now()) / 1000))}<div class="sub">Handys bereit!</div>`;
  } else ov.hidden = true;
}
setInterval(tick, 200);

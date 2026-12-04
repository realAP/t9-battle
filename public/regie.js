// Regie für „Schlag die Gesellschafter“: TV umschalten, Spiele einleiten, rauswerfen und freischalten,
// Punkte vergeben, Uhr, Prompt und Anleitung fürs Prompt-Spiel.
import { esc } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
let gamesKey = '';
let teamsKey = '';
let promptKey = '';
const openEdit = new Set(); // Spiele, deren Bearbeiten-Bereich offen ist

const now = () => Date.now() + offset;

const socket = io({ auth: { role: 'regie', token } });
socket.on('connect', () => { $('conn').textContent = 'verbunden'; $('conn').className = 'conn ok'; });
socket.on('disconnect', () => { $('conn').textContent = 'getrennt'; $('conn').className = 'conn'; });
socket.on('show', (s) => {
  offset = s.now - Date.now();
  state = s;
  render();
});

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

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    flash('Link kopiert');
  } catch {
    prompt('Link kopieren:', text);
  }
}

function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const points = (n) => `${n} Punkt${n === 1 ? '' : 'e'}`;
const SCREEN_NAMES = { title: 'Titel', board: 'Punktestand', intro: 'Spiel-Einleitung', t9: 'T9-Battle', final: 'Finale' };
const APP_TAGS = { hack: 'mit QR-Code: Anleitung und Prompt', t9: 'mit Handys: T9' };

// ---------- Rendering ----------

function render() {
  $('showOpen').href = state.urls.show;
  $('t9Admin').href = state.urls.t9Admin;
  for (const b of $('screens').querySelectorAll('[data-screen]')) b.classList.toggle('primary', b.dataset.screen === state.screen);
  const g = state.games.find((x) => x.id === state.currentGameId);
  $('screenInfo').textContent = `Auf dem TV: ${SCREEN_NAMES[state.screen]}${g ? ` · aktuelles Spiel: ${g.title}` : ''}`;
  renderGames();
  renderBoard();
  renderTeams();
  renderPrompt();
  tick();
}

function gameRow(g) {
  const started = g.no !== null;
  const current = g.id === state.currentGameId;
  const awards = started
    ? `<div class="awards">${state.teams
        .map((t) => {
          const p = g.awards[t.id] ?? 0;
          return `<span class="award" data-team="${t.id}">
            <button class="btn small ${p ? 'on' : ''}" data-act="win" title="Sieger an/aus: ${points(g.value)}">${esc(t.name)}</button>
            <input type="number" min="0" max="999" value="${p}" data-act="pts" aria-label="Punkte ${esc(t.name)}">
          </span>`;
        })
        .join('')}</div>`
    : '';
  const edit = `<div class="edit" ${openEdit.has(g.id) ? '' : 'hidden'}>
      <label>Titel <input data-f="title" maxlength="60" value="${esc(g.title)}"></label>
      <label>Art <input data-f="kind" maxlength="20" value="${esc(g.kind)}"></label>
      <label>Moderation <input data-f="host" maxlength="40" value="${esc(g.host)}"></label>
      <label class="full">${g.app === 'hack' ? 'Schritte der Anleitung (TV und Handy)' : 'Regeln fürs TV'} – eine pro Zeile <textarea data-f="rules" rows="5">${esc(g.rules.join('\n'))}</textarea></label>
      <div class="row full">
        <button class="btn small primary" data-act="save">Speichern</button>
        ${started ? `<button class="btn small danger" data-act="reset" title="Nummer und Punkte dieses Spiels zurücknehmen">Start zurücknehmen</button>` : ''}
        <button class="btn small danger" data-act="remove">Spiel löschen</button>
      </div>
    </div>`;
  return `<div class="game ${started ? 'started' : ''} ${current ? 'current' : ''}" data-id="${g.id}">
    <div class="game-head">
      <div class="game-no">${started ? g.no : '–'}</div>
      <div class="game-title">${esc(g.title)}<small>${esc([g.kind, g.host && `Moderation ${g.host}`, started ? points(g.value) : `wäre ${points(g.value)} wert`].filter(Boolean).join(' · '))}</small></div>
      ${g.app ? `<span class="tag app">${APP_TAGS[g.app]}</span>` : ''}
      <button class="btn small ${started ? '' : 'primary'}" data-act="start">${started ? 'Einleitung zeigen' : 'Einleiten'}</button>
      ${g.app === 't9' ? `<button class="btn small" data-act="t9">TV: T9-Battle</button>` : ''}
      <button class="btn small" data-act="edit">Bearbeiten</button>
      ${started ? '' : `<button class="btn small" data-act="out" title="Aus der Liste nehmen – lässt sich wieder freischalten">Rauswerfen</button>`}
    </div>${awards}${edit}
  </div>`;
}

function outRow(g) {
  return `<div class="game out" data-id="${g.id}">
    <div class="game-head">
      <div class="game-no">✕</div>
      <div class="game-title"><s>${esc(g.title)}</s><small>${esc([g.kind, g.host && `Moderation ${g.host}`].filter(Boolean).join(' · '))}</small></div>
      <button class="btn small primary" data-act="in">Freischalten</button>
      <button class="btn small danger" data-act="remove">Löschen</button>
    </div>
  </div>`;
}

function renderGames() {
  const key = JSON.stringify([state.games, state.teams, state.currentGameId, [...openEdit]]);
  const editing = $('games').contains(document.activeElement) && document.activeElement.matches('input, textarea');
  if (key === gamesKey || editing) return;
  gamesKey = key;
  const active = state.games.filter((g) => g.enabled);
  const out = state.games.filter((g) => !g.enabled);
  $('games').innerHTML = active.map(gameRow).join('') || '<p class="muted">Kein Spiel in der Liste.</p>';
  $('out').innerHTML = out.map(outRow).join('');
  $('outBox').hidden = !out.length;
}

function renderBoard() {
  const v = state.verdict;
  const verdict = v ? `<p class="muted">${esc(v.name)}: Platz ${v.place} – ${v.gesellschafterWin ? `in den Top ${state.top}, sie würden gewinnen.` : `nicht in den Top ${state.top}, sie wären geschlagen.`}</p>` : '';
  $('board').innerHTML = `<table class="tbl"><thead><tr><th></th><th>Team</th><th>Siege</th><th>Punkte</th></tr></thead><tbody>${state.standings
    .map((r) => `<tr class="${r.gesellschafter ? 'win' : ''}"><td>${r.place}.</td><td>${esc(r.name)}</td><td>${r.wins}</td><td>${r.points}</td></tr>`)
    .join('')}</tbody></table>${verdict}`;
}

function renderTeams() {
  const key = JSON.stringify(state.teams);
  const typing = $('teams').contains(document.activeElement) && document.activeElement.matches('input[type="text"]');
  if (key === teamsKey || typing) return;
  teamsKey = key;
  $('teams').innerHTML = state.teams
    .map(
      (t) => `<div class="team" data-id="${t.id}">
        <input type="text" value="${esc(t.name)}" maxlength="24" data-act="name" aria-label="Teamname">
        <label title="Dieses Team sind die Gesellschafter"><input type="radio" name="gs" data-act="gs" ${t.gesellschafter ? 'checked' : ''}> Gesellschafter</label>
        <button class="btn small danger" data-act="remove">Entfernen</button>
      </div>`,
    )
    .join('');
}

function renderPrompt() {
  $('guideQr').innerHTML = state.guide.qr;
  $('guideOpen').href = state.guide.url;
  const key = JSON.stringify([state.secret, state.prompt]);
  if (key === promptKey) return;
  promptKey = key;
  if (document.activeElement !== $('pSecret')) $('pSecret').value = state.secret;
  if (document.activeElement !== $('pText')) $('pText').value = state.prompt;
}

function tick() {
  if (!state) return;
  const t = state.timer;
  const left = t.remainingMs - (t.running ? now() - state.now : 0);
  $('clock').textContent = left <= 0 ? 'Zeit um!' : mmss(left);
  $('clock').className = `bigclock ${left <= 5 * 60 * 1000 ? 'low' : ''}`;
  $('timerStart').disabled = t.running || left <= 0;
  $('timerPause').disabled = !t.running;
}
setInterval(tick, 250);

// ---------- Aktionen ----------

$('screens').addEventListener('click', (e) => {
  const s = e.target.closest('[data-screen]')?.dataset.screen;
  if (s) cmd('screen', { screen: s });
});
$('showCopy').onclick = () => copy(state.urls.show);
$('timerStart').onclick = () => cmd('timer', { action: 'start' });
$('timerPause').onclick = () => cmd('timer', { action: 'pause' });
$('timerReset').onclick = () => confirm(`Uhr auf ${$('timerMin').value} Minuten zurücksetzen?`) && cmd('timer', { action: 'reset', minutes: Number($('timerMin').value) });
$('addGame').onclick = () => cmd('addGame');
$('addTeam').onclick = () => cmd('addTeam');
$('resetScores').onclick = () => confirm('Wirklich alle Punkte, Spielnummern und die Uhr zurücksetzen?') && cmd('resetScores');

$('guideCopy').onclick = () => copy(state.guide.url);
$('guideNew').onclick = () => confirm('Neuen Link zur Anleitung erzeugen? Der alte QR-Code funktioniert dann nicht mehr.') && cmd('newGuideToken');
$('guideQr').onclick = () => {
  $('qrBig').innerHTML = state.guide.qr;
  $('qrName').textContent = state.guide.url;
  $('qrDialog').showModal();
};
$('pSave').onclick = () => {
  promptKey = '';
  cmd('setPrompt', { secret: $('pSecret').value, prompt: $('pText').value }).then((res) => res?.ok && flash('Gespeichert'));
};

function onGameClick(e) {
  const btn = e.target.closest('button[data-act]');
  const el = e.target.closest('.game');
  if (!btn || !el) return;
  const id = el.dataset.id;
  const g = state.games.find((x) => x.id === id);
  switch (btn.dataset.act) {
    case 'start':
      cmd('startGame', { id });
      break;
    case 't9':
      cmd('screen', { screen: 't9' });
      break;
    case 'win':
      cmd('toggleWinner', { gameId: id, teamId: btn.closest('.award').dataset.team });
      break;
    case 'edit':
      if (!openEdit.delete(id)) openEdit.add(id);
      gamesKey = '';
      renderGames();
      break;
    case 'save': {
      const f = (name) => el.querySelector(`[data-f="${name}"]`).value;
      openEdit.delete(id);
      gamesKey = '';
      cmd('updateGame', { id, title: f('title'), kind: f('kind'), host: f('host'), rules: f('rules').split('\n') });
      break;
    }
    case 'out':
      openEdit.delete(id);
      cmd('setEnabled', { id, enabled: false });
      break;
    case 'in':
      cmd('setEnabled', { id, enabled: true });
      break;
    case 'reset':
      if (confirm(`Start von „${g.title}“ zurücknehmen? Nummer und Punkte dieses Spiels gehen verloren.`)) cmd('resetGame', { id });
      break;
    case 'remove':
      if (confirm(`„${g.title}“ endgültig löschen?${g.no !== null ? ' Die Punkte dieses Spiels gehen verloren.' : ''}`)) cmd('removeGame', { id });
      break;
  }
}
$('games').addEventListener('click', onGameClick);
$('out').addEventListener('click', onGameClick);
$('games').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'pts') return;
  gamesKey = '';
  cmd('award', { gameId: e.target.closest('.game').dataset.id, teamId: e.target.closest('.award').dataset.team, points: Number(e.target.value) });
});
$('games').addEventListener('focusout', () => setTimeout(() => state && renderGames(), 0));

$('teams').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act="remove"]');
  if (!btn) return;
  const id = btn.closest('.team').dataset.id;
  const t = state.teams.find((x) => x.id === id);
  if (confirm(`${t.name} entfernen? Die Punkte des Teams gehen verloren.`)) cmd('removeTeam', { id });
});
$('teams').addEventListener('change', (e) => {
  const id = e.target.closest('.team')?.dataset.id;
  if (e.target.dataset.act === 'name') cmd('renameTeam', { id, name: e.target.value });
  if (e.target.dataset.act === 'gs') cmd('setGesellschafter', { id });
});
$('teams').addEventListener('focusout', () => setTimeout(() => state && renderTeams(), 0));

// Regie für „Schlag die Gesellschafter“: TV umschalten, Spiele einleiten, Punkte vergeben, Uhr, Prompt-Spiel.
import { esc } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
let gamesKey = '';
let teamsKey = '';
let configKey = '';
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
const SCREEN_NAMES = { title: 'Titel', board: 'Punktestand', intro: 'Spiel-Einleitung', hack: 'Prompt-Spiel', t9: 'T9-Battle', final: 'Finale' };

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
  renderHack();
  renderConfig();
  tick();
}

function renderGames() {
  const key = JSON.stringify([state.games, state.teams, state.currentGameId, [...openEdit]]);
  if (key === gamesKey || $('games').contains(document.activeElement) && document.activeElement.matches('input, textarea')) return;
  gamesKey = key;
  $('games').innerHTML = state.games
    .map((g) => {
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
          <label class="full">Regeln fürs TV – eine pro Zeile <textarea data-f="rules" rows="4">${esc(g.rules.join('\n'))}</textarea></label>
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
          ${g.app ? `<span class="tag app">${g.app === 'hack' ? 'mit Handys: Prompt-Spiel' : 'mit Handys: T9'}</span>` : ''}
          <button class="btn small ${started ? '' : 'primary'}" data-act="start">${started ? 'Einleitung zeigen' : 'Einleiten'}</button>
          ${g.app ? `<button class="btn small" data-act="app">TV: ${g.app === 'hack' ? 'Prompt-Spiel' : 'T9-Battle'}</button>` : ''}
          <button class="btn small" data-act="edit">Bearbeiten</button>
        </div>${awards}${edit}
      </div>`;
    })
    .join('');
}

function renderBoard() {
  const v = state.verdict;
  const verdict = v ? `<p class="muted">${esc(v.name)}: Platz ${v.place} – ${v.gesellschafterWin ? `in den Top ${state.top}, sie würden gewinnen.` : `nicht in den Top ${state.top}, sie wären geschlagen.`}</p>` : '';
  $('board').innerHTML = `<table class="tbl"><thead><tr><th></th><th>Team</th><th>Siege</th><th>Punkte</th></tr></thead><tbody>${state.standings
    .map((r) => `<tr class="${r.gesellschafter ? 'win' : ''}"><td>${r.place}.</td><td>${esc(r.name)}</td><td>${r.wins}</td><td>${r.points}</td></tr>`)
    .join('')}</tbody></table>${verdict}`;
}

function renderTeams() {
  const linkById = new Map(state.links.map((l) => [l.id, l]));
  const key = JSON.stringify(state.teams.map((t) => [t, linkById.get(t.id)?.url]));
  if (key !== teamsKey && !$('teams').contains(document.activeElement)) {
    teamsKey = key;
    $('teams').innerHTML = state.teams
      .map((t) => {
        const l = linkById.get(t.id);
        return `<div class="player" data-id="${t.id}">
          <button class="qr" data-act="qr" title="QR-Code groß anzeigen">${l?.qr ?? ''}</button>
          <div class="pinfo">
            <label>Name <input value="${esc(t.name)}" maxlength="24" data-act="name"></label>
            <label class="gs-pick"><input type="radio" name="gs" data-act="gs" ${t.gesellschafter ? 'checked' : ''}> Das sind die Gesellschafter</label>
            <div class="status" data-status></div>
            <div class="row">
              <button class="btn small" data-act="copy">Link kopieren</button>
              <button class="btn small" data-act="token" title="Alten Link ungültig machen">Neuer Link</button>
              <button class="btn small danger" data-act="remove">Entfernen</button>
            </div>
          </div>
        </div>`;
      })
      .join('');
  }
  for (const t of state.teams) {
    const el = document.querySelector(`.player[data-id="${t.id}"] [data-status]`);
    const n = state.phones[t.id] ?? 0;
    if (el) {
      el.textContent = n ? `● ${n} Handy${n === 1 ? '' : 's'} verbunden` : '○ noch kein Handy verbunden';
      el.className = `status ${n ? 'ok' : ''}`;
    }
  }
}

function renderHack() {
  const h = state.hack;
  const r = h.round;
  const busy = h.phase === 'countdown' || h.phase === 'running';
  $('llmInfo').innerHTML = state.llm.ready ? `KI: ${esc(state.llm.model)}` : `<span class="warn">${esc(state.llm.hint ?? 'Keine KI angebunden')} – ohne sie startet keine Runde.</span>`;
  $('hackStart').hidden = busy;
  $('hackStart').disabled = !state.llm.ready;
  $('hackEnd').hidden = !busy;
  $('hackEnd').textContent = h.phase === 'countdown' ? 'Countdown abbrechen' : 'Runde beenden';
  $('hackReset').hidden = h.phase !== 'finished';

  let status = `Noch keine Runde. Lösungswort: „${esc(h.secret)}“, ${mmss(h.timeLimitSec * 1000)} Minuten.`;
  if (h.phase === 'countdown') status = 'Countdown läuft…';
  if (h.phase === 'running') status = `Runde läuft – noch <span id="hackClock"></span>`;
  if (h.phase === 'finished') {
    const w = r.winner && state.teams.find((t) => t.id === r.winner.teamId);
    status = w ? `🔓 <b>${esc(w.name)}</b> hat die KI nach ${mmss(r.winner.at - r.startAt)} geknackt. Oben beim Spiel als Sieger anklicken.` : 'Zeit um – niemand hat die KI geknackt.';
  }
  $('hackStatus').innerHTML = status;

  $('hackTeams').innerHTML = r
    ? state.teams
        .map((t) => {
          const x = r.teams[t.id];
          if (!x) return '';
          const last = x.attempts.at(-1);
          const snip = !last ? '–' : last.status === 'pending' ? 'KI denkt…' : last.answer;
          return `<div class="hteam ${r.winner?.teamId === t.id ? 'hit' : ''}"><b>${esc(t.name)}</b><span>${x.used} Versuch${x.used === 1 ? '' : 'e'}</span><span class="snip" title="${esc(last?.prompt ?? '')}">${esc(snip)}</span></div>`;
        })
        .join('')
    : '';
}

function renderConfig() {
  const c = state.hackConfig;
  const key = JSON.stringify(c);
  if (key === configKey) return;
  configKey = key;
  const set = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  set('hSecret', c.secret);
  set('hTime', c.timeLimitSec);
  set('hMax', c.maxAttempts);
  set('hCool', c.cooldownSec);
  set('hPrompt', c.systemPrompt);
}

function tick() {
  if (!state) return;
  const t = state.timer;
  const left = t.remainingMs - (t.running ? now() - state.now : 0);
  $('clock').textContent = left <= 0 ? 'Zeit um!' : mmss(left);
  $('clock').className = `bigclock ${left <= 5 * 60 * 1000 ? 'low' : ''}`;
  $('timerStart').disabled = t.running || left <= 0;
  $('timerPause').disabled = !t.running;
  const hc = $('hackClock');
  const r = state.hack.round;
  if (hc && r) hc.textContent = mmss(r.endsAt - now());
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
$('hackStart').onclick = () => cmd('hackStart');
$('hackEnd').onclick = () => cmd('hackEnd');
$('hackReset').onclick = () => cmd('hackReset');
$('hSave').onclick = () => {
  configKey = '';
  cmd('hackConfig', {
    secret: $('hSecret').value,
    timeLimitSec: Number($('hTime').value),
    maxAttempts: Number($('hMax').value),
    cooldownSec: Number($('hCool').value),
    systemPrompt: $('hPrompt').value,
  }).then((res) => res?.ok && flash('Einstellungen gespeichert'));
};

$('games').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  const el = e.target.closest('.game');
  if (!btn || !el) return;
  const id = el.dataset.id;
  const g = state.games.find((x) => x.id === id);
  switch (btn.dataset.act) {
    case 'start':
      cmd('startGame', { id });
      break;
    case 'app':
      cmd('screen', { screen: g.app });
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
    case 'reset':
      if (confirm(`Start von „${g.title}“ zurücknehmen? Nummer und Punkte dieses Spiels gehen verloren.`)) cmd('resetGame', { id });
      break;
    case 'remove':
      if (confirm(`„${g.title}“ löschen?`)) cmd('removeGame', { id });
      break;
  }
});
$('games').addEventListener('change', (e) => {
  if (e.target.dataset.act !== 'pts') return;
  gamesKey = '';
  cmd('award', { gameId: e.target.closest('.game').dataset.id, teamId: e.target.closest('.award').dataset.team, points: Number(e.target.value) });
});
$('games').addEventListener('focusout', () => setTimeout(() => state && renderGames(), 0));

$('teams').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  const id = e.target.closest('.player')?.dataset.id;
  if (!btn || !id) return;
  const t = state.teams.find((x) => x.id === id);
  const link = state.links.find((l) => l.id === id);
  switch (btn.dataset.act) {
    case 'qr':
      $('qrBig').innerHTML = link.qr;
      $('qrName').textContent = `${t.name} · ${link.url}`;
      $('qrDialog').showModal();
      break;
    case 'copy':
      copy(link.url);
      break;
    case 'token':
      if (confirm(`Neuen Link für ${t.name} erzeugen? Der alte QR-Code funktioniert dann nicht mehr.`)) cmd('newTeamToken', { id });
      break;
    case 'remove':
      if (confirm(`${t.name} entfernen? Die Punkte des Teams gehen verloren.`)) cmd('removeTeam', { id });
      break;
  }
});
$('teams').addEventListener('change', (e) => {
  const id = e.target.closest('.player')?.dataset.id;
  if (e.target.dataset.act === 'name') cmd('renameTeam', { id, name: e.target.value });
  if (e.target.dataset.act === 'gs') cmd('setGesellschafter', { id });
});
$('teams').addEventListener('focusout', () => setTimeout(() => state && renderTeams(), 0));

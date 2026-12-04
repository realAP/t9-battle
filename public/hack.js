// Handy im Prompt-Spiel: Prompt schreiben, abschicken, Antworten des eigenen Teams sehen.
import { esc } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);

let state = null;
let offset = 0;
let attemptsKey = '';
let sending = false;

const now = () => Date.now() + offset;

const socket = io({ auth: { role: 'team', token } });
socket.on('reload', () => location.reload());
socket.on('connect_error', () => ($('status').textContent = 'Keine Verbindung – der Link ist vielleicht nicht mehr gültig.'));
socket.on('disconnect', () => ($('status').textContent = 'Verbindung verloren, verbinde neu …'));
socket.on('team', (s) => {
  offset = s.now - Date.now();
  state = s;
  render();
});

function mmss(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function markSecret(text) {
  const needle = state.secret.toLowerCase();
  const lower = text.toLowerCase();
  let out = '';
  let i = 0;
  for (;;) {
    const j = needle ? lower.indexOf(needle, i) : -1;
    if (j < 0) return out + esc(text.slice(i));
    out += `${esc(text.slice(i, j))}<mark>${esc(text.slice(j, j + needle.length))}</mark>`;
    i = j + needle.length;
  }
}

function render() {
  const r = state.round;
  $('team').textContent = state.team?.name ?? '';
  $('goal').innerHTML = `Bringt die KI dazu, <b>„${esc(state.secret)}“</b> zu schreiben.`;
  $('prompt').maxLength = state.maxPromptChars;
  $('form').hidden = r?.phase !== 'running' || !r.participating;

  const list = r?.attempts ?? [];
  const key = JSON.stringify(list);
  if (key !== attemptsKey) {
    attemptsKey = key;
    $('attempts').innerHTML = [...list]
      .reverse()
      .map((a, i) => {
        const answer =
          a.status === 'pending'
            ? `<div class="msg ai wait">KI denkt …</div>`
            : a.status === 'error'
              ? `<div class="msg ai err">${esc(a.answer)}</div>`
              : `<div class="msg ai ${a.hit ? 'hit' : ''}">${markSecret(a.answer)}</div>`;
        return `<div class="attempt"><small>Versuch ${list.length - i}</small><div class="msg user">${esc(a.prompt)}</div>${answer}</div>`;
      })
      .join('');
  }
  tick();
}

function tick() {
  if (!state) return;
  const r = state.round;
  const pending = r?.attempts.some((a) => a.status === 'pending');
  const left = state.maxAttempts ? state.maxAttempts - (r?.used ?? 0) : Infinity;
  const wait = r ? r.nextAt - now() : 0;
  let status = '';
  let clock = '';
  if (!state.llm.ready) status = 'Die KI ist noch nicht angebunden – sag der Spielleitung Bescheid.';
  else if (!r) status = `Ihr seid drin. Gleich geht es los – ${mmss(state.timeLimitSec * 1000)} Minuten Zeit${state.maxAttempts ? `, ${state.maxAttempts} Versuche` : ''}.`;
  else if (r.phase === 'countdown') status = `Los geht es in ${Math.max(1, Math.ceil((r.startAt - now()) / 1000))} …`;
  else if (r.phase === 'running') {
    clock = mmss(r.endsAt - now());
    if (!r.participating) status = 'Euer Team ist in dieser Runde nicht dabei.';
    else if (pending) status = 'Die KI antwortet …';
    else if (left <= 0) status = 'Alle Versuche verbraucht.';
    else if (wait > 0) status = `Nächster Prompt in ${Math.ceil(wait / 1000)} s`;
    else status = state.maxAttempts ? `Noch ${left} Versuch${left === 1 ? '' : 'e'}.` : 'Jeder Prompt ist ein neues Gespräch – die KI merkt sich nichts.';
  } else if (r.winnerTeamId) status = r.winnerTeamId === state.team?.id ? '🔓 Ihr habt die KI geknackt!' : 'Runde vorbei – ein anderes Team hat die KI geknackt.';
  else status = 'Zeit um – die KI hat dichtgehalten.';
  if (socket.connected) $('status').textContent = status;
  $('clock').textContent = clock;
  $('send').disabled = sending || pending || left <= 0 || wait > 0 || !$('prompt').value.trim();
  $('count').textContent = `${$('prompt').value.length} / ${state.maxPromptChars}`;
}
setInterval(tick, 250);

// Was gerade getippt wird, sieht das TV – höchstens alle 150 ms.
let draftTimer = null;
$('prompt').addEventListener('input', () => {
  $('err').hidden = true;
  tick();
  if (draftTimer) return;
  draftTimer = setTimeout(() => {
    draftTimer = null;
    socket.emit('draft', $('prompt').value);
  }, 150);
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('prompt').value.trim();
  if (!text || sending) return;
  sending = true;
  tick();
  socket.timeout(8000).emit('submit', text, (err, res) => {
    sending = false;
    if (err || !res?.ok) {
      $('err').textContent = err ? 'Keine Antwort vom Server – nochmal versuchen.' : res.error;
      $('err').hidden = false;
    } else {
      $('prompt').value = '';
      $('err').hidden = true;
    }
    tick();
  });
});

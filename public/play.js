import { Editor } from '/shared/t9.js?v=2';
import { editorHtml, esc, fitFontSize, formatTime, showCursor, softkeysHtml, statusBarHtml } from '/shared/nokia.js';

const token = location.pathname.split('/').pop();
const $ = (id) => document.getElementById(id);
const screenEl = $('screen');

const MULTITAP_MS = 900;
const LONG_MS = 550;
const MIN_FONT_PX = 16; // kleiner wird die Schrift im Display nicht; dann rollt der Text

let state = null; // vom Server
let offset = 0; // Serverzeit - lokale Zeit
let connected = false;
let editor = new Editor();
let editorRound = null; // Rundennummer, zu der der Editor gehört
let screen = 'editor'; // 'editor' | 'options' | 'sending'
let optIdx = 0;
let mtTimer = null;
let lastPhase = null;
let editorFont = null; // px, siehe fitEditor()
let editorFontKey = '';
let fontEpoch = 0; // zählt hoch, wenn die Pixelschrift nachgeladen ist

const now = () => Date.now() + offset;
const storeKey = (no) => `t9b:${token}:${no}`;

function store(no, value) {
  try {
    if (value == null) localStorage.removeItem(storeKey(no));
    else localStorage.setItem(storeKey(no), value);
  } catch { /* privates Fenster o. ä. */ }
}
function restore(no) {
  try { return localStorage.getItem(storeKey(no)); } catch { return null; }
}

// ---------- Socket ----------

const socket = io({ auth: { role: 'player', token } });
socket.on('connect', () => { connected = true; render(); });
socket.on('disconnect', () => { connected = false; render(); });
socket.on('connect_error', () => { connected = false; render(); });
socket.on('reload', () => location.reload());
socket.on('state', (s) => {
  offset = s.now - Date.now();
  state = s;
  sync();
});

/** Serverzustand → lokaler Editor (neue Runde, Vibration). */
function sync() {
  const r = state?.round;
  if (r && (r.phase === 'countdown' || r.phase === 'running') && editorRound !== r.no) {
    editor = new Editor();
    editorRound = r.no;
    screen = 'editor';
    const saved = restore(r.no);
    if (saved) editor.setText(saved);
  }
  const phase = r?.phase ?? 'lobby';
  if (phase === 'running' && lastPhase === 'countdown') navigator.vibrate?.(250);
  if (phase === 'finished' && lastPhase !== 'finished' && r) store(r.no, null);
  lastPhase = phase;
  render();
}

// ---------- Anzeige ----------

function clockText() {
  const r = state?.round;
  if (!r) return '';
  if (r.status === 'sent' || r.result) return formatTime(r.elapsedMs ?? r.result?.elapsedMs);
  if (r.phase === 'running') return formatTime(now() - r.startAt);
  return '';
}

function render() {
  const r = state?.round;
  const phase = r?.phase ?? 'lobby';
  const timeStr = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  // Kopf mit Zieltext
  $('round').textContent = r ? `Runde ${r.no}` : 'T9-SMS-Battle';
  $('clock').textContent = clockText();
  const tt = $('targetText');
  if (r?.target) {
    tt.textContent = r.target;
    tt.classList.remove('waiting');
  } else {
    tt.textContent = phase === 'countdown' ? 'Gleich geht’s los – Finger bereit!' : 'Warte auf die Spielleitung…';
    tt.classList.add('waiting');
  }

  const editing = connected && phase === 'running' && r?.participating && r.status === 'typing';
  document.body.classList.toggle('locked', !editing);

  if (!connected) {
    screenEl.innerHTML = statusBarHtml('▮▯▯▯', timeStr) + `<div class="nk-center">Kein Netz…<br>verbinde</div>` + softkeysHtml('', '');
    return;
  }

  if (phase === 'countdown') {
    const n = Math.max(1, Math.ceil((r.startAt - now()) / 1000));
    screenEl.innerHTML = statusBarHtml(`Runde ${r.no}`, timeStr) + `<div class="nk-center"><div class="big">${n}</div></div>` + softkeysHtml('', '');
    return;
  }

  if (editing) {
    if (screen === 'options') return renderOptions();
    if (screen === 'sending') {
      screenEl.innerHTML = statusBarHtml('', '') + `<div class="nk-center">Mitteilung<br>wird gesendet…</div>` + softkeysHtml('', '');
      return;
    }
    const v = editor.view();
    screenEl.innerHTML =
      statusBarHtml(v.mode, String(v.charsLeft)) +
      `<div class="nk-body"${editorFont ? ` style="font-size:${editorFont}px"` : ''}>${editorHtml(v)}</div>` +
      softkeysHtml(v.left, 'Löschen');
    fitEditor(r.target);
    showCursor(screenEl);
    return;
  }

  if (phase === 'running' && r.status === 'sent') {
    screenEl.innerHTML =
      statusBarHtml('Gesendet ✓', timeStr) +
      `<div class="nk-center">Zeit ${formatTime(r.elapsedMs)}<br>Fehler: ${r.errors}<br><small>warte auf die anderen…</small></div>` +
      softkeysHtml('', '');
    return;
  }

  if (phase === 'finished' && r.result) {
    const res = r.result;
    const head = res.winner ? '★ GEWONNEN ★' : `Platz ${res.place} von ${r.players}`;
    const line = res.status === 'sent' ? `${formatTime(res.elapsedMs)} · ${res.errors} Fehler` : 'nicht gesendet';
    screenEl.innerHTML = statusBarHtml(`Runde ${r.no}`, timeStr) + `<div class="nk-center"><b>${esc(head)}</b>${esc(line)}<br><small>Schau aufs TV!</small></div>` + softkeysHtml('', '');
    return;
  }

  // Lobby
  screenEl.innerHTML =
    statusBarHtml('▮▮▮▮ X-Mas', timeStr) +
    `<div class="nk-center">Hallo<br><b>${esc(state?.name ?? '')}</b><br><small>warte auf Runde…</small></div>` +
    softkeysHtml('', '');
}

/**
 * Schrift im Display so wählen, dass der ganze Zieltext plus eine Zeile Reserve hineinpasst:
 * kurze Texte groß, lange kleiner. Gemessen wird nur, wenn sich Text oder Displaygröße ändern.
 */
function fitEditor(target) {
  const body = screenEl.querySelector('.nk-body');
  const base = parseFloat(getComputedStyle(screenEl).fontSize);
  const key = [target, body.clientWidth, body.clientHeight, base, fontEpoch].join('|');
  if (key !== editorFontKey) {
    editorFontKey = key;
    editorFont = fitFontSize(body, `${esc(target)}<span class="cursor"></span>\n `, MIN_FONT_PX, base);
  }
}
document.fonts?.addEventListener('loadingdone', () => {
  fontEpoch++;
  render();
});

function optionItems() {
  return ['Senden', 'Alles löschen'];
}

function renderOptions() {
  const items = optionItems();
  screenEl.innerHTML =
    statusBarHtml('Optionen', `${optIdx + 1}/${items.length}`) +
    `<ul class="menu">${items.map((t, i) => `<li class="${i === optIdx ? 'sel' : ''}">${i + 1} ${esc(t)}</li>`).join('')}</ul>` +
    softkeysHtml('Wählen', 'Zurück');
}

setInterval(() => {
  const p = state?.round?.phase;
  if (p === 'countdown' || p === 'running') render();
}, 100);

// ---------- Eingabe ----------

function afterInput() {
  clearTimeout(mtTimer);
  if (editor.pending) {
    mtTimer = setTimeout(() => {
      editor.timeout();
      afterInput();
    }, MULTITAP_MS);
  }
  if (editorRound != null) store(editorRound, editor.text);
  socket.emit('live', { ...editor.view(), screen });
  render();
}

function chooseOption(i) {
  if (optionItems()[i] === 'Senden') return send();
  editor.clearAll();
  screen = 'editor';
  afterInput();
}

function send() {
  editor.commitPending();
  const text = editor.fullText();
  if (!text.trim()) {
    screen = 'editor';
    return afterInput();
  }
  screen = 'sending';
  render();
  socket.emit('send', text, () => {
    screen = 'editor';
    render();
  });
}

function handle(key, long) {
  const r = state?.round;
  if (!(connected && r?.phase === 'running' && r.participating && r.status === 'typing')) return;
  if (screen === 'sending') return;
  navigator.vibrate?.(8);

  if (screen === 'options') {
    const n = optionItems().length;
    if (key === '<') optIdx = (optIdx + n - 1) % n;
    else if (key === '>') optIdx = (optIdx + 1) % n;
    else if (key === 'L') return chooseOption(optIdx);
    else if (key === 'R' || key === 'C') screen = 'editor';
    else if (/^[1-9]$/.test(key) && Number(key) <= n) return chooseOption(Number(key) - 1);
    socket.emit('live', { ...editor.view(), screen });
    return render();
  }

  if (key === 'L') {
    editor.commitPending();
    screen = 'options';
    optIdx = 0;
    return afterInput();
  }
  if (key === 'R') key = 'C';
  long ? editor.longPress(key) : editor.press(key);
  afterInput();
}

// Touch: kurz = beim Loslassen, lang = nach LONG_MS
for (const btn of document.querySelectorAll('.key')) {
  let timer = null;
  let fired = false;
  const key = btn.dataset.key;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.setPointerCapture?.(e.pointerId);
    btn.classList.add('down');
    fired = false;
    timer = setTimeout(() => {
      fired = true;
      handle(key, true);
    }, LONG_MS);
  });
  const end = (fire) => () => {
    btn.classList.remove('down');
    clearTimeout(timer);
    if (fire && !fired) handle(key, false);
    fired = true;
  };
  btn.addEventListener('pointerup', end(true));
  btn.addEventListener('pointercancel', end(false));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Tastatur (zum Testen am Laptop)
document.addEventListener('keydown', (e) => {
  const map = { Backspace: 'C', Enter: 'L', ArrowLeft: '<', ArrowUp: '<', ArrowRight: '>', ArrowDown: '>', Escape: 'R' };
  const key = map[e.key] ?? (/^[0-9*#]$/.test(e.key) ? e.key : null);
  if (!key) return;
  e.preventDefault();
  handle(key, e.shiftKey && /^[0-9C<>]$/.test(key));
});

// Bildschirm anlassen (geht nur über HTTPS)
document.addEventListener('pointerdown', async function once() {
  document.removeEventListener('pointerdown', once);
  try { await navigator.wakeLock?.request('screen'); } catch { /* egal */ }
});

render();

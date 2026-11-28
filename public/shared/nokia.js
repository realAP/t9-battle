// Gemeinsames Rendering des Nokia-Displays (Handy und TV-Kacheln).
import { formatTime } from './score.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Editor-Inhalt: Text, aktuelles Wort (invertiert bei T9, unterstrichen bei Multi-Tap), Cursor. */
export function editorHtml(view) {
  const v = view ?? { text: '', composing: '', kind: null };
  const cls = v.kind === 'mt' ? 'mt' : v.kind === 'unknown' ? 't9 unknown' : 't9';
  const comp = v.composing ? `<span class="comp ${cls}">${esc(v.composing)}</span>` : '';
  return `${esc(v.text)}${comp}<span class="cursor"></span>`;
}

export function statusBarHtml(left, right) {
  return `<div class="nk-bar"><span>${esc(left)}</span><span>${esc(right)}</span></div>`;
}

export function softkeysHtml(left, right) {
  return `<div class="nk-soft"><span>${esc(left ?? '')}</span><span>${esc(right ?? '')}</span></div>`;
}

/** Diff-Segmente aus score.compare() als HTML: Fehler rot, Fehlendes durchgestrichen. */
export function diffHtml(segments, fallback = '') {
  if (!segments) return esc(fallback);
  return segments
    .map((s) => (s.t === 'ok' ? esc(s.c) : `<span class="diff-${s.t}">${esc(s.c)}</span>`))
    .join('');
}

export { formatTime };

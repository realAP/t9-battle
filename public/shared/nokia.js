// Gemeinsames Rendering des Nokia-Displays (Handy und TV-Kacheln).
import { formatTime } from './score.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Editor-Inhalt: Text vor dem Cursor, wartendes Zeichen (unterstrichen), Cursor, Text dahinter. */
export function editorHtml(view) {
  const comp = view?.composing ? `<span class="comp mt">${esc(view.composing)}</span>` : '';
  return `${esc(view?.text)}${comp}<span class="cursor"></span>${esc(view?.after)}`;
}

/**
 * Läuft der Text über das Display hinaus, rollt es zur Zeile mit dem Cursor –
 * wie beim echten Nokia sieht man immer die Stelle, an der man tippt.
 */
export function showCursor(root) {
  const body = root.querySelector('.nk-body');
  const cur = body?.querySelector('.cursor');
  if (!cur) return;
  const b = body.getBoundingClientRect();
  const c = cur.getBoundingClientRect();
  if (c.bottom > b.bottom) body.scrollTop += Math.ceil(c.bottom - b.bottom);
  else if (c.top < b.top) body.scrollTop -= Math.ceil(b.top - c.top);
}

/**
 * Größte Schriftgröße in px zwischen min und max, bei der `html` ohne Überlauf in `el` passt.
 * Gemessen wird am Element selbst (Inhalt kurz ausgetauscht), weil der Zeilenumbruch von den
 * Wörtern abhängt und sich nicht ausrechnen lässt. `el` braucht eine feste Höhe oder max-height.
 * Setzt die gefundene Größe als font-size und gibt sie zurück.
 */
export function fitFontSize(el, html, min, max) {
  const saved = el.innerHTML;
  el.innerHTML = html;
  let lo = Math.floor(min);
  let hi = Math.max(lo, Math.floor(max));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    el.style.fontSize = `${mid}px`;
    if (el.scrollHeight <= el.clientHeight) lo = mid;
    else hi = mid - 1;
  }
  el.innerHTML = saved;
  el.style.fontSize = `${lo}px`;
  return lo;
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

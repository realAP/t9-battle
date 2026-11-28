// Wertung: exakter Zeichenvergleich mit dem vorgegebenen Text.
// Groß-/Kleinschreibung, Umlaute und Satzzeichen zählen. Nur Leerzeichen am
// Anfang/Ende werden ignoriert (die 0-Taste hängt nach jedem Wort eins an).

export function normalize(text) {
  return text.trim();
}

/** Levenshtein-Distanz plus Ausrichtung zum Markieren der Fehler. */
export function compare(target, typed) {
  const a = [...normalize(target)];
  const b = [...normalize(typed)];
  const n = a.length;
  const m = b.length;
  const d = Array.from({ length: n + 1 }, (_, i) => {
    const row = new Array(m + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }
  // Rückweg: Segmente des getippten Texts als ok/falsch/fehlend markieren.
  const ops = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      ops.push({ t: a[i - 1] === b[j - 1] ? 'ok' : 'sub', c: b[j - 1] });
      i--;
      j--;
    } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
      ops.push({ t: 'ins', c: b[j - 1] });
      j--;
    } else {
      ops.push({ t: 'del', c: a[i - 1] });
      i--;
    }
  }
  ops.reverse();
  // Gleichartige Nachbarn zusammenfassen.
  const segments = [];
  for (const op of ops) {
    const last = segments.at(-1);
    if (last && last.t === op.t) last.c += op.c;
    else segments.push({ ...op });
  }
  return { errors: d[n][m], segments };
}

/**
 * Rangliste einer Runde. Gewinner:in ist, wer am schnellsten fehlerfrei sendet.
 * Danach: gesendet mit Fehlern (weniger Fehler vor schneller), dann nicht gesendet.
 * entries: [{ playerId, status: 'sent'|'dnf', errors, elapsedMs }]
 */
export function rank(entries) {
  const group = (e) => (e.status !== 'sent' ? 2 : e.errors === 0 ? 0 : 1);
  const sorted = [...entries].sort(
    (x, y) =>
      group(x) - group(y) ||
      (group(x) === 1 ? x.errors - y.errors : 0) ||
      (x.elapsedMs ?? Infinity) - (y.elapsedMs ?? Infinity),
  );
  return sorted.map((e, i) => ({ ...e, place: i + 1, winner: i === 0 && group(e) === 0 }));
}

export function formatTime(ms) {
  if (ms == null) return '–';
  const s = Math.max(0, ms) / 1000;
  const min = Math.floor(s / 60);
  const sec = (s % 60).toFixed(1).padStart(4, '0');
  return `${min}:${sec}`;
}

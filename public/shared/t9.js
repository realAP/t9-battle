// T9- und Multi-Tap-Engine eines Handys um 2000.
// Rein funktional: keine Timer, kein DOM. Die Oberfläche ruft press()/longPress()
// und nach ca. 1 s ohne Tastendruck timeout() auf.

export const KEY_CHARS = {
  '1': ['.', ',', '?', '!', "'", '-', ':', '1'],
  '2': ['a', 'b', 'c', 'ä', '2'],
  '3': ['d', 'e', 'f', '3'],
  '4': ['g', 'h', 'i', '4'],
  '5': ['j', 'k', 'l', '5'],
  '6': ['m', 'n', 'o', 'ö', '6'],
  '7': ['p', 'q', 'r', 's', 'ß', '7'],
  '8': ['t', 'u', 'v', 'ü', '8'],
  '9': ['w', 'x', 'y', 'z', '9'],
  '0': [' ', '0'],
};

const LETTER_TO_DIGIT = new Map();
for (const [digit, chars] of Object.entries(KEY_CHARS)) {
  if (digit < '2') continue;
  for (const c of chars) if (/\p{L}/u.test(c)) LETTER_TO_DIGIT.set(c, digit);
}

/** Tastenfolge eines Worts, z. B. "hallo" → "42556"; null, wenn ein Zeichen fehlt. */
export function wordToDigits(word) {
  let out = '';
  for (const c of word.toLowerCase()) {
    const d = LETTER_TO_DIGIT.get(c);
    if (!d) return null;
    out += d;
  }
  return out;
}

/** Wörter eines Texts, die sich per T9 tippen lassen. */
export function wordsOf(text) {
  return text.match(/[a-zäöüß]+/giu) ?? [];
}

const PREFIX_LIMIT = 6;

export class Dictionary {
  constructor() {
    this.exact = new Map(); // Tastenfolge → [wort (klein)] nach Häufigkeit
    this.prefix = new Map(); // Präfix-Tastenfolge → [wort (klein)], max. PREFIX_LIMIT
    this.display = new Map(); // wort (klein) → Schreibweise (z. B. "Glühwein")
  }

  static fromList(words) {
    const d = new Dictionary();
    for (const w of words) d.add(w);
    return d;
  }

  has(word) {
    return this.display.has(word.toLowerCase());
  }

  /** Fügt ein Wort hinzu. front=true stellt es an die Spitze (gelernte Wörter). */
  add(word, { front = false } = {}) {
    const key = word.toLowerCase();
    const code = wordToDigits(key);
    if (!code) return false;
    if (this.display.has(key)) {
      if (!front) return false;
      const list = this.exact.get(code);
      list.splice(list.indexOf(key), 1);
      list.unshift(key);
      return true;
    }
    this.display.set(key, word);
    const list = this.exact.get(code) ?? [];
    front ? list.unshift(key) : list.push(key);
    this.exact.set(code, list);
    for (let i = 1; i <= code.length; i++) {
      const p = code.slice(0, i);
      const pl = this.prefix.get(p) ?? [];
      if (front) {
        pl.unshift(key);
        if (pl.length > PREFIX_LIMIT) pl.pop();
      } else if (pl.length < PREFIX_LIMIT) {
        pl.push(key);
      }
      this.prefix.set(p, pl);
    }
    return true;
  }

  /** Vorgegebene Schreibweise übernehmen (z. B. Substantive aus den Zieltexten). */
  setDisplay(word) {
    const key = word.toLowerCase();
    if (!this.display.has(key)) return this.add(word);
    this.display.set(key, word);
    return true;
  }

  /**
   * Vorschläge für eine Tastenfolge: erst exakte Treffer, sonst die passenden
   * Anfänge längerer Wörter (wie bei echtem T9 mitten im Wort). Leer = unbekannt.
   */
  candidates(code) {
    const exact = this.exact.get(code);
    if (exact?.length) return exact.map((k) => this.display.get(k));
    const seen = new Set();
    const out = [];
    for (const k of this.prefix.get(code) ?? []) {
      const part = this.display.get(k).slice(0, code.length);
      if (!seen.has(part.toLowerCase())) {
        seen.add(part.toLowerCase());
        out.push(part);
      }
    }
    return out;
  }
}

/**
 * Wörter des vorgegebenen Texts ins Wörterbuch: fehlende hinten anhängen (seltene
 * Wörter verlieren also gegen häufigere mit gleicher Tastenfolge), Schreibweise
 * übernehmen, wenn ein Wort mitten im Satz groß geschrieben ist (Substantive).
 */
export function learnTarget(dict, text) {
  const re = /[a-zäöüß]+/giu;
  let m;
  while ((m = re.exec(text))) {
    const word = m[0];
    const before = text.slice(0, m.index);
    const atStart = before.trim() === '' || /[.!?]\s*$/.test(before);
    if (!atStart && word !== word.toLowerCase()) dict.setDisplay(word);
    else if (!dict.has(word)) dict.add(word.toLowerCase());
  }
}

export const CASE_MODES = ['Abc', 'abc', 'ABC'];
export const MAX_LEN = 160;

function isSentenceStart(text) {
  return text.trim() === '' || /[.!?]\s+$/.test(text);
}

export class Editor {
  constructor(dict) {
    this.dict = dict;
    this.text = '';
    this.t9 = true;
    this.caseMode = 'Abc';
    this.seq = ''; // T9-Tastenfolge des aktuellen Worts
    this.candIdx = 0;
    this.pending = null; // Multi-Tap: { key, idx }
    this.spelling = null; // Buchstabieren: Text-Länge beim Start
  }

  get multiTap() {
    return !this.t9 || this.spelling !== null;
  }

  // ---------- Anzeige ----------

  composing() {
    if (this.pending) return this.caseChar(KEY_CHARS[this.pending.key][this.pending.idx]);
    if (!this.seq) return '';
    const cands = this.dict.candidates(this.seq);
    if (!cands.length) {
      return this.applyCase([...this.seq].map((d) => KEY_CHARS[d][0]).join(''));
    }
    return this.applyCase(cands[this.candIdx % cands.length]);
  }

  /** Aktuelles T9-Wort ist unbekannt → Softkey „Buchst.“ */
  get unknown() {
    return !!this.seq && this.dict.candidates(this.seq).length === 0;
  }

  /** Was gerade auf dem Display steht (inkl. unfertigem Wort). */
  fullText() {
    return this.text + this.composing();
  }

  modeLabel() {
    return (this.multiTap ? '' : 'T9 ') + this.caseMode;
  }

  view() {
    return {
      text: this.text,
      composing: this.composing(),
      kind: this.pending ? 'mt' : this.seq ? (this.unknown ? 'unknown' : 't9') : null,
      mode: this.modeLabel(),
      spelling: this.spelling !== null,
      left: this.unknown ? 'Buchst.' : 'Optionen',
      charsLeft: MAX_LEN - this.fullText().length,
    };
  }

  // ---------- Eingabe ----------

  press(key) {
    if (key === '#') return this.cycleCase();
    if (key === '*') return this.nextCandidate();
    if (key === 'C') return this.backspace();
    if (!(key in KEY_CHARS)) return;

    if (this.multiTap) return this.pressMultiTap(key);

    // T9-Modus
    if (key === '1') {
      if (this.pending?.key === '1') return this.cyclePending();
      this.commitAll();
      return this.startPending('1');
    }
    if (key === '0') {
      this.commitAll();
      return this.insert(' ');
    }
    this.commitPending();
    if (this.fullText().length >= MAX_LEN) return;
    this.seq += key;
    this.candIdx = 0;
  }

  longPress(key) {
    if (key === '#') return this.toggleT9();
    if (key === 'C') return this.clearAll();
    if (/^[0-9]$/.test(key)) {
      this.commitAll();
      return this.insert(key);
    }
    return this.press(key);
  }

  /** Multi-Tap-Zeichen nach Pause übernehmen. */
  timeout() {
    this.commitPending();
  }

  /** Softkey „Buchst.“: unbekanntes Wort Buchstabe für Buchstabe eintippen. */
  startSpelling() {
    if (!this.unknown) return;
    this.seq = '';
    this.candIdx = 0;
    this.spelling = this.text.length;
  }

  toggleT9() {
    this.commitAll();
    this.finishSpelling();
    this.t9 = !this.t9;
  }

  cycleCase() {
    this.commitPending();
    const i = CASE_MODES.indexOf(this.caseMode);
    this.caseMode = CASE_MODES[(i + 1) % CASE_MODES.length];
  }

  clearAll() {
    this.text = '';
    this.seq = '';
    this.pending = null;
    this.spelling = null;
    this.candIdx = 0;
  }

  // ---------- intern ----------

  pressMultiTap(key) {
    if (this.pending?.key === key) return this.cyclePending();
    this.commitPending();
    if (this.spelling !== null && (key === '0' || key === '1')) {
      this.finishSpelling();
      if (key === '0') return this.insert(' ');
      return this.startPending('1');
    }
    this.startPending(key);
  }

  startPending(key) {
    if (this.fullText().length >= MAX_LEN) return;
    this.pending = { key, idx: 0 };
  }

  cyclePending() {
    const chars = KEY_CHARS[this.pending.key];
    this.pending.idx = (this.pending.idx + 1) % chars.length;
  }

  nextCandidate() {
    if (!this.seq) return;
    const n = this.dict.candidates(this.seq).length;
    if (n > 1) this.candIdx = (this.candIdx + 1) % n;
  }

  backspace() {
    if (this.pending) {
      this.pending = null;
      return;
    }
    if (this.seq) {
      this.seq = this.seq.slice(0, -1);
      this.candIdx = 0;
      return;
    }
    this.text = this.text.slice(0, -1);
    if (this.spelling !== null && this.text.length < this.spelling) this.spelling = null;
  }

  insert(s) {
    if ((this.text + s).length <= MAX_LEN) this.text += s;
  }

  commitPending() {
    if (!this.pending) return;
    const c = this.composing();
    this.pending = null;
    this.insert(c);
  }

  commitWord() {
    if (!this.seq) return;
    const w = this.composing();
    this.seq = '';
    this.candIdx = 0;
    this.insert(w);
  }

  commitAll() {
    this.commitPending();
    this.commitWord();
  }

  finishSpelling() {
    if (this.spelling === null) return;
    const word = this.text.slice(this.spelling);
    this.spelling = null;
    if (/^[a-zäöüß]+$/iu.test(word)) this.dict.add(word, { front: true });
  }

  applyCase(word) {
    if (this.caseMode === 'ABC') return word.toUpperCase();
    if (this.caseMode === 'Abc' && isSentenceStart(this.text)) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return word;
  }

  caseChar(c) {
    if (this.caseMode === 'ABC') return c.toUpperCase();
    if (this.caseMode === 'Abc' && isSentenceStart(this.text)) return c.toUpperCase();
    return c;
  }
}

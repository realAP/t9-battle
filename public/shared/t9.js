// Tastatur-Engine eines Handys um 2000: Mehrfachdruck (Multi-Tap), ohne Wörterbuch.
// Rein funktional: keine Timer, kein DOM. Die Oberfläche ruft press()/longPress()
// und nach ca. 1 s ohne Tastendruck timeout() auf.
// Tasten: 0–9, * und #, C (Löschen), < und > (Cursor nach links/rechts).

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

export const CASE_MODES = ['Abc', 'abc', 'ABC'];
export const MAX_LEN = 160;

/** Großbuchstabe zu einem Tastenzeichen. ß bleibt ß (JavaScript machte sonst „SS“ daraus). */
function upper(c) {
  const u = c.toUpperCase();
  return u.length === 1 ? u : c;
}

/** Alle Zeichen, die sich auf dem Handy tippen lassen. */
export const TYPEABLE = new Set(Object.values(KEY_CHARS).flat().flatMap((c) => [c, upper(c)]));

/** Zeichen eines Texts, die auf keiner Taste liegen – jedes einmal, in der Reihenfolge des Auftretens. */
export function untypeable(text) {
  return [...new Set([...String(text ?? '')].filter((c) => !TYPEABLE.has(c)))];
}

function isSentenceStart(text) {
  return text.trim() === '' || /[.!?]\s+$/.test(text);
}

export class Editor {
  constructor() {
    this.text = ''; // übernommener Text
    this.cursor = 0; // Einfügeposition in text
    this.caseMode = 'Abc';
    this.pending = null; // wartendes Zeichen: { key, idx }
  }

  // ---------- Anzeige ----------

  /** Übernommener Text vor und hinter dem Cursor. */
  before() {
    return this.text.slice(0, this.cursor);
  }

  after() {
    return this.text.slice(this.cursor);
  }

  /** Das wartende Zeichen, das mit dem nächsten Druck auf dieselbe Taste weiterblättert. */
  composing() {
    if (!this.pending) return '';
    return this.caseChar(KEY_CHARS[this.pending.key][this.pending.idx]);
  }

  /** Was gerade auf dem Display steht (inkl. wartendem Zeichen). */
  fullText() {
    return this.before() + this.composing() + this.after();
  }

  /** Fürs Display: Text vor dem Cursor, wartendes Zeichen, Text hinter dem Cursor. */
  view() {
    return {
      text: this.before(),
      composing: this.composing(),
      after: this.after(),
      kind: this.pending ? 'mt' : null,
      mode: this.caseMode,
      left: 'Optionen',
      charsLeft: MAX_LEN - this.fullText().length,
    };
  }

  // ---------- Eingabe ----------

  press(key) {
    if (key === '#') return this.cycleCase();
    if (key === 'C') return this.backspace();
    if (key === '<') return this.move(-1);
    if (key === '>') return this.move(1);
    if (!(key in KEY_CHARS)) return; // auch *: ohne Funktion
    if (this.pending?.key === key) return this.cyclePending();
    this.commitPending();
    this.startPending(key);
  }

  longPress(key) {
    if (key === 'C') return this.clearAll();
    if (key === '<' || key === '>') {
      this.commitPending();
      this.cursor = key === '<' ? 0 : this.text.length;
      return;
    }
    if (/^[0-9]$/.test(key)) {
      this.commitPending();
      return this.insert(key);
    }
    return this.press(key);
  }

  /** Wartendes Zeichen nach der Pause übernehmen. */
  timeout() {
    this.commitPending();
  }

  cycleCase() {
    this.commitPending();
    const i = CASE_MODES.indexOf(this.caseMode);
    this.caseMode = CASE_MODES[(i + 1) % CASE_MODES.length];
  }

  clearAll() {
    this.setText('');
  }

  /** Text ersetzen (z. B. nach dem Neuladen der Seite); der Cursor steht danach am Ende. */
  setText(text) {
    this.text = String(text ?? '').slice(0, MAX_LEN);
    this.cursor = this.text.length;
    this.pending = null;
  }

  commitPending() {
    if (!this.pending) return;
    const c = this.composing();
    this.pending = null;
    this.insert(c);
  }

  /** Schreibweise, in der ein Buchstabe jetzt erscheinen würde. */
  caseChar(c) {
    if (this.caseMode === 'ABC') return upper(c);
    if (this.caseMode === 'Abc' && isSentenceStart(this.before())) return upper(c);
    return c;
  }

  // ---------- intern ----------

  /**
   * Pfeiltaste. Wartet noch ein Buchstabe, übernimmt sie ihn nur – wie beim Nokia,
   * wo man so zwei Buchstaben derselben Taste ohne Pause tippt.
   */
  move(delta) {
    if (this.pending) return this.commitPending();
    this.cursor = Math.max(0, Math.min(this.text.length, this.cursor + delta));
  }

  startPending(key) {
    if (this.fullText().length >= MAX_LEN) return;
    this.pending = { key, idx: 0 };
  }

  cyclePending() {
    const chars = KEY_CHARS[this.pending.key];
    this.pending.idx = (this.pending.idx + 1) % chars.length;
  }

  backspace() {
    if (this.pending) {
      this.pending = null;
      return;
    }
    if (this.cursor === 0) return;
    this.text = this.text.slice(0, this.cursor - 1) + this.after();
    this.cursor--;
  }

  insert(s) {
    if ((this.text + s).length > MAX_LEN) return;
    this.text = this.before() + s + this.after();
    this.cursor += s.length;
  }
}

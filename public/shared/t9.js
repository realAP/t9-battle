// Tastatur-Engine eines Handys um 2000: Mehrfachdruck (Multi-Tap), ohne Wörterbuch.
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

export const CASE_MODES = ['Abc', 'abc', 'ABC'];
export const MAX_LEN = 160;

function isSentenceStart(text) {
  return text.trim() === '' || /[.!?]\s+$/.test(text);
}

export class Editor {
  constructor() {
    this.text = '';
    this.caseMode = 'Abc';
    this.pending = null; // wartendes Zeichen: { key, idx }
  }

  // ---------- Anzeige ----------

  /** Das wartende Zeichen, das mit dem nächsten Druck auf dieselbe Taste weiterblättert. */
  composing() {
    if (!this.pending) return '';
    return this.caseChar(KEY_CHARS[this.pending.key][this.pending.idx]);
  }

  /** Was gerade auf dem Display steht (inkl. wartendem Zeichen). */
  fullText() {
    return this.text + this.composing();
  }

  view() {
    return {
      text: this.text,
      composing: this.composing(),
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
    if (!(key in KEY_CHARS)) return; // auch *: ohne Funktion
    if (this.pending?.key === key) return this.cyclePending();
    this.commitPending();
    this.startPending(key);
  }

  longPress(key) {
    if (key === 'C') return this.clearAll();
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
    this.text = '';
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
    if (this.caseMode === 'ABC') return c.toUpperCase();
    if (this.caseMode === 'Abc' && isSentenceStart(this.text)) return c.toUpperCase();
    return c;
  }

  // ---------- intern ----------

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
    this.text = this.text.slice(0, -1);
  }

  insert(s) {
    if ((this.text + s).length <= MAX_LEN) this.text += s;
  }
}

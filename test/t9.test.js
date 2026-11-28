import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dictionary, Editor, learnTarget, wordToDigits } from '../public/shared/t9.js';

const words = readFileSync(new URL('../public/dict/de.txt', import.meta.url), 'utf8').split('\n').filter(Boolean);
const fresh = () => Dictionary.fromList(words);

function typeDigits(ed, digits) {
  for (const d of digits) ed.press(d);
}

/** Tippt ein Wort per T9 und blättert mit * bis zum gewünschten Vorschlag. */
function typeWord(ed, word) {
  typeDigits(ed, wordToDigits(word));
  for (let i = 0; i < 20 && ed.composing().toLowerCase() !== word.toLowerCase(); i++) ed.press('*');
}

test('Tastenfolgen', () => {
  assert.equal(wordToDigits('hallo'), '42556');
  assert.equal(wordToDigits('Glühwein'), '45849346');
  assert.equal(wordToDigits('straße'), '787273');
  assert.equal(wordToDigits('x1'), null);
});

test('T9 schlägt häufigstes Wort vor, * blättert', () => {
  const ed = new Editor(fresh());
  typeDigits(ed, '4663');
  const first = ed.composing();
  ed.press('*');
  assert.notEqual(ed.composing(), first);
});

test('Satzanfang groß, 0 übernimmt Wort mit Leerzeichen', () => {
  const ed = new Editor(fresh());
  typeWord(ed, 'hallo');
  ed.press('0');
  typeWord(ed, 'du');
  assert.equal(ed.fullText(), 'Hallo du');
});

test('Satzzeichen über 1 mit Multi-Tap', () => {
  const ed = new Editor(fresh());
  typeWord(ed, 'ja');
  ed.press('1');
  ed.press('1');
  ed.press('1');
  ed.press('1'); // . , ? !
  ed.timeout();
  assert.equal(ed.fullText(), 'Ja!');
});

test('Mitten im Wort zeigt T9 passende Anfänge statt "unbekannt"', () => {
  const ed = new Editor(fresh());
  typeDigits(ed, '458'); // glü…
  assert.equal(ed.unknown, false);
});

test('Unbekanntes Wort → buchstabieren → gelernt', () => {
  const ed = new Editor(fresh());
  typeDigits(ed, '9999');
  assert.equal(ed.unknown, true);
  assert.equal(ed.view().left, 'Buchst.');
  ed.startSpelling();
  // "Pep" per Multi-Tap: 7 (p), 3 3 (e), 7 (p)
  ed.press('7');
  ed.timeout();
  ed.press('3');
  ed.press('3');
  ed.timeout();
  ed.press('7');
  ed.timeout();
  ed.press('0');
  assert.equal(ed.fullText(), 'Pep ');
  assert.equal(ed.multiTap, false);
  typeDigits(ed, '737');
  assert.equal(ed.composing().toLowerCase(), 'pep');
});

test('Multi-Tap-Modus über langes #', () => {
  const ed = new Editor(fresh());
  ed.longPress('#');
  assert.equal(ed.view().mode, 'Abc');
  ed.press('4');
  ed.press('4'); // h
  ed.timeout();
  ed.press('2'); // a
  ed.timeout();
  assert.equal(ed.fullText(), 'Ha');
});

test('C löscht Ziffer, langes C löscht alles', () => {
  const ed = new Editor(fresh());
  typeWord(ed, 'hallo');
  ed.press('C');
  assert.equal(ed.seq, '4255');
  ed.press('0');
  ed.longPress('C');
  assert.equal(ed.fullText(), '');
});

test('Zieltext: Substantive groß, fehlende Wörter werden tippbar', () => {
  const dict = fresh();
  learnTarget(dict, 'Wo ist der Glühwein? Wichtelgeschenk!');
  const ed = new Editor(dict);
  typeWord(ed, 'wo');
  ed.press('0');
  typeWord(ed, 'ist');
  ed.press('0');
  typeWord(ed, 'der');
  ed.press('0');
  typeWord(ed, 'glühwein');
  assert.equal(ed.composing(), 'Glühwein');
  ed.press('1');
  ed.press('1');
  ed.press('1'); // ?
  ed.timeout();
  ed.press('0');
  typeWord(ed, 'wichtelgeschenk');
  assert.equal(ed.fullText(), 'Wo ist der Glühwein? Wichtelgeschenk');
});

test('Alle Standardtexte lassen sich fehlerfrei tippen', async () => {
  const { DEFAULT_TEXTS } = await import('../src/game.js');
  for (const target of DEFAULT_TEXTS) {
    const dict = fresh();
    learnTarget(dict, target);
    for (const w of target.match(/[a-zäöüß]+/giu)) {
      const cands = dict.candidates(wordToDigits(w));
      assert.ok(cands.some((c) => c.toLowerCase() === w.toLowerCase()), `${w} fehlt in „${target}“`);
    }
  }
});

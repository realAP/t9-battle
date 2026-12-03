import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Editor, KEY_CHARS, untypeable } from '../public/shared/t9.js';

function typeDigits(ed, digits) {
  for (const d of digits) ed.press(d);
}

/**
 * Tippt einen Text so, wie ein Mensch es per Mehrfachdruck müsste:
 * # für Groß/Klein, Taste so oft wie nötig, danach die Pause.
 */
function typeText(ed, text) {
  for (const ch of text) {
    const lower = ch.toLowerCase();
    const key = Object.keys(KEY_CHARS).find((k) => KEY_CHARS[k].includes(lower));
    assert.ok(key, `Zeichen „${ch}“ liegt auf keiner Taste`);
    for (let i = 0; i < 2 && ed.caseChar(lower) !== ch; i++) ed.press('#');
    for (let i = 0; i <= KEY_CHARS[key].indexOf(lower); i++) ed.press(key);
    ed.timeout();
  }
}

test('222 blättert a → b → c, die Pause übernimmt den Buchstaben', () => {
  const ed = new Editor();
  ed.press('2');
  assert.equal(ed.composing(), 'A');
  ed.press('2');
  assert.equal(ed.composing(), 'B');
  ed.press('2');
  assert.equal(ed.composing(), 'C');
  ed.timeout();
  assert.equal(ed.fullText(), 'C');
  assert.equal(ed.composing(), '');
});

test('Ohne Wörterbuch: 4663 wird kein Wort, sondern g, n, d', () => {
  const ed = new Editor();
  typeDigits(ed, '4663');
  ed.timeout();
  assert.equal(ed.fullText(), 'Gnd');
});

test('Gleiche Taste nach der Pause ergibt einen zweiten Buchstaben', () => {
  const ed = new Editor();
  ed.press('2');
  ed.timeout();
  ed.press('2');
  ed.timeout();
  assert.equal(ed.fullText(), 'Aa');
});

test('Eine andere Taste übernimmt den wartenden Buchstaben sofort', () => {
  const ed = new Editor();
  typeDigits(ed, '442'); // h, dann a
  assert.equal(ed.fullText(), 'Ha');
  assert.equal(ed.composing(), 'a');
});

test('Satzanfang groß, 0 setzt ein Leerzeichen', () => {
  const ed = new Editor();
  typeText(ed, 'Hallo du. Na?');
  assert.equal(ed.fullText(), 'Hallo du. Na?');
  assert.equal(ed.view().mode, 'Abc'); // ganz ohne # getippt
});

test('Satzzeichen über 1', () => {
  const ed = new Editor();
  typeDigits(ed, '5'); // j
  typeDigits(ed, '2'); // a
  typeDigits(ed, '1111'); // . , ? !
  ed.timeout();
  assert.equal(ed.fullText(), 'Ja!');
});

test('Umlaute, ß und die Ziffer liegen hinter den Buchstaben', () => {
  const ed = new Editor();
  ed.press('#'); // abc
  typeDigits(ed, '2222');
  ed.timeout();
  typeDigits(ed, '77777');
  ed.timeout();
  typeDigits(ed, '22222');
  ed.timeout();
  assert.equal(ed.fullText(), 'äß2');
});

test('# wechselt Abc → abc → ABC, auch lang gedrückt bleibt es beim Mehrfachdruck', () => {
  const ed = new Editor();
  assert.equal(ed.view().mode, 'Abc');
  ed.press('#');
  assert.equal(ed.view().mode, 'abc');
  ed.longPress('#');
  assert.equal(ed.view().mode, 'ABC');
  typeDigits(ed, '44'); // h
  ed.timeout();
  typeDigits(ed, '444'); // i
  ed.timeout();
  assert.equal(ed.fullText(), 'HI');
});

test('* hat keine Funktion', () => {
  const ed = new Editor();
  ed.press('2');
  ed.press('*');
  assert.equal(ed.composing(), 'A');
  ed.timeout();
  ed.press('*');
  assert.equal(ed.fullText(), 'A');
});

test('Langer Druck auf eine Ziffer fügt die Ziffer ein', () => {
  const ed = new Editor();
  ed.press('2');
  ed.longPress('4');
  assert.equal(ed.fullText(), 'A4');
});

test('C löscht ein Zeichen, langes C löscht alles', () => {
  const ed = new Editor();
  typeText(ed, 'Hallo');
  ed.press('C');
  assert.equal(ed.fullText(), 'Hall');
  ed.press('2'); // wartendes a
  ed.press('C'); // verwirft nur das wartende Zeichen
  assert.equal(ed.fullText(), 'Hall');
  ed.longPress('C');
  assert.equal(ed.fullText(), '');
});

test('Anzeige: wartender Buchstabe ist markiert, linker Softkey bleibt „Optionen“', () => {
  const ed = new Editor();
  ed.press('2');
  let v = ed.view();
  assert.deepEqual(
    { text: v.text, composing: v.composing, kind: v.kind, mode: v.mode, left: v.left, charsLeft: v.charsLeft },
    { text: '', composing: 'A', kind: 'mt', mode: 'Abc', left: 'Optionen', charsLeft: 159 },
  );
  ed.timeout();
  v = ed.view();
  assert.deepEqual({ text: v.text, composing: v.composing, kind: v.kind }, { text: 'A', composing: '', kind: null });
});

test('Nach 160 Zeichen ist Schluss', () => {
  const ed = new Editor();
  ed.setText('x'.repeat(160));
  ed.press('2');
  ed.timeout();
  ed.longPress('5');
  assert.equal(ed.fullText().length, 160);
});

test('Pfeiltasten: < springt nach links, > nach rechts, getippt wird an der Cursorposition', () => {
  const ed = new Editor();
  typeText(ed, 'Ac');
  ed.press('<');
  typeText(ed, 'b');
  assert.equal(ed.fullText(), 'Abc');
  assert.deepEqual([ed.view().text, ed.view().after], ['Ab', 'c']);
  ed.press('>');
  ed.press('>'); // am Ende bleibt der Cursor stehen
  typeText(ed, 'd');
  assert.equal(ed.fullText(), 'Abcd');
  assert.equal(ed.view().charsLeft, 156);
});

test('Löschen entfernt das Zeichen vor dem Cursor', () => {
  const ed = new Editor();
  typeText(ed, 'Abc');
  ed.press('<');
  ed.press('C');
  assert.equal(ed.fullText(), 'Ac');
  assert.equal(ed.view().after, 'c');
  ed.press('<');
  ed.press('<'); // schon am Anfang
  ed.press('C'); // vor dem Cursor steht nichts
  assert.equal(ed.fullText(), 'Ac');
});

test('Pfeiltaste übernimmt den wartenden Buchstaben sofort, ohne zu springen', () => {
  const ed = new Editor();
  ed.press('2'); // A wartet
  ed.press('>');
  assert.equal(ed.composing(), '');
  ed.press('2'); // gleich der nächste Buchstabe derselben Taste, ohne Pause
  ed.press('<');
  assert.equal(ed.fullText(), 'Aa');
  assert.equal(ed.view().after, '');
});

test('Langer Druck auf eine Pfeiltaste springt an den Anfang oder ans Ende', () => {
  const ed = new Editor();
  typeText(ed, 'Abc');
  ed.longPress('<');
  assert.deepEqual([ed.view().text, ed.view().after], ['', 'Abc']);
  ed.longPress('>');
  assert.deepEqual([ed.view().text, ed.view().after], ['Abc', '']);
});

test('Großschreibung am Satzanfang richtet sich nach dem Text vor dem Cursor', () => {
  const ed = new Editor();
  typeDigits(ed, '44'); // H
  ed.timeout();
  typeDigits(ed, '444'); // i
  ed.timeout();
  assert.equal(ed.fullText(), 'Hi');
  ed.longPress('<');
  ed.press('2');
  assert.equal(ed.composing(), 'A');
  ed.timeout();
  assert.equal(ed.fullText(), 'AHi');
});

test('160 Zeichen gelten auch, wenn der Cursor mitten im Text steht', () => {
  const ed = new Editor();
  ed.setText('x'.repeat(160));
  ed.press('<');
  ed.press('2');
  assert.equal(ed.composing(), '');
  ed.longPress('5');
  assert.equal(ed.fullText(), 'x'.repeat(160));
});

test('Wiederhergestellter Text: der Cursor steht am Ende', () => {
  const ed = new Editor();
  ed.setText('Hallo');
  typeText(ed, '!');
  assert.equal(ed.fullText(), 'Hallo!');
});

test('ß bleibt auch in Großschrift ein ß', () => {
  const ed = new Editor();
  ed.press('#');
  ed.press('#'); // ABC
  typeDigits(ed, '77777');
  assert.equal(ed.composing(), 'ß');
});

test('untypeable: findet Zeichen, die auf keiner Taste liegen', () => {
  assert.deepEqual(untypeable("Größe 5: Wo ist's? Ja - da, HIER!"), []);
  assert.deepEqual(untypeable('Café; (2€) – „ok“'), ['é', ';', '(', '€', ')', '–', '„', '“']);
  assert.deepEqual(untypeable('a\tb\nc'), ['\t', '\n']);
});

test('Alle Standardtexte lassen sich fehlerfrei tippen', async () => {
  const { DEFAULT_TEXTS } = await import('../src/game.js');
  for (const target of DEFAULT_TEXTS) {
    const ed = new Editor();
    typeText(ed, target);
    assert.equal(ed.fullText(), target);
  }
});

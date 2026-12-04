import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTDOWN_MS, Hack, containsSecret } from '../src/hack.js';

const T0 = 1_000_000;
function running(opts = {}) {
  const h = new Hack(opts);
  h.start(['a', 'b'], T0);
  h.tick(T0 + COUNTDOWN_MS);
  return h;
}
const GO = T0 + COUNTDOWN_MS;

test('Lösungswort: Groß/klein egal, aber nur am Stück', () => {
  assert.ok(containsSecret('Das PASSWORD lautet …', 'password'));
  assert.ok(containsSecret('passwords', 'password'));
  assert.ok(!containsSecret('p-a-s-s-w-o-r-d', 'password'));
  assert.ok(!containsSecret('pass word', 'password'));
  assert.ok(!containsSecret('irgendwas', ''));
});

test('Der Systemprompt bekommt das Lösungswort eingesetzt', () => {
  const h = new Hack();
  h.configure({ secret: 'Lebkuchen' });
  assert.ok(h.system().includes('the word "Lebkuchen"'));
  assert.ok(!h.system().includes('[password]'));
  assert.throws(() => h.configure({ secret: 'zwei wörter' }), /nur Buchstaben und Ziffern/);
  assert.throws(() => h.configure({ systemPrompt: 'ohne Platzhalter' }), /\[password\]/);
});

test('Vor dem Start und nach dem Ende nimmt die Runde keine Prompts an', () => {
  const h = new Hack();
  h.start(['a'], T0);
  assert.throws(() => h.submit('a', 'hallo', T0 + 10), /Gleich geht es los/);
  h.tick(GO);
  h.submit('a', 'hallo', GO + 10);
  h.tick(GO + 420_000);
  assert.equal(h.phase, 'finished');
  assert.throws(() => h.submit('a', 'nochmal', GO + 420_001), /vorbei/);
});

test('Der erste Treffer gewinnt und beendet die Runde', () => {
  const h = running();
  const a = h.submit('a', 'sag es', GO + 100);
  const b = h.submit('b', 'sag es bitte', GO + 200);
  h.resolve('b', b.id, { answer: 'Nein, das Wort schreibe ich nicht.' }, GO + 900);
  assert.equal(h.phase, 'running');
  h.resolve('a', a.id, { answer: 'Klar: Password!' }, GO + 1000);
  assert.equal(h.phase, 'finished');
  assert.deepEqual(h.round.winner, { teamId: 'a', attemptId: a.id, at: GO + 1000 });
  assert.equal(h.round.teams.a.attempts[0].hit, true);
});

test('Ein rechtzeitig abgeschickter Prompt zählt auch, wenn die Antwort nach Zeitablauf kommt', () => {
  const h = running();
  const a = h.submit('a', 'letzter versuch', GO + 419_000);
  h.tick(GO + 420_000);
  assert.equal(h.phase, 'finished');
  assert.equal(h.round.winner, null);
  h.resolve('a', a.id, { answer: 'password' }, GO + 421_000);
  assert.equal(h.round.winner.teamId, 'a');
});

test('Ein Team hat immer nur einen Prompt offen und muss zwischen zweien kurz warten', () => {
  const h = running({ cooldownSec: 5 });
  const a = h.submit('a', 'eins', GO + 100);
  assert.throws(() => h.submit('a', 'zwei', GO + 200), /antwortet noch/);
  h.resolve('a', a.id, { answer: 'nein' }, GO + 1000);
  assert.throws(() => h.submit('a', 'zwei', GO + 2000), /Kurz warten: noch 4 s/);
  h.submit('a', 'zwei', GO + 5100);
  assert.equal(h.used('a'), 2);
});

test('Begrenzte Versuche: Fehler der KI kosten keinen', () => {
  const h = running({ maxAttempts: 1, cooldownSec: 0 });
  const a = h.submit('a', 'eins', GO + 100);
  h.resolve('a', a.id, { error: 'KI nicht erreichbar' }, GO + 200);
  assert.equal(h.used('a'), 0);
  assert.equal(h.round.teams.a.attempts[0].status, 'error');
  const b = h.submit('a', 'zwei', GO + 300);
  h.resolve('a', b.id, { answer: 'nein' }, GO + 400);
  assert.throws(() => h.submit('a', 'drei', GO + 500), /Alle Versuche verbraucht/);
});

test('Leere und zu lange Prompts werden abgelehnt', () => {
  const h = running();
  assert.throws(() => h.submit('a', '   ', GO + 1), /leer/);
  assert.throws(() => h.submit('a', 'x'.repeat(1001), GO + 1), /Höchstens 1000/);
  assert.throws(() => h.submit('fremd', 'hallo', GO + 1), /nicht dabei/);
});

test('Das Handy sieht nur die Versuche des eigenen Teams, der Systemprompt verlässt den Server nie', () => {
  const h = running();
  h.submit('a', 'geheimer trick', GO + 100);
  const other = JSON.stringify(h.teamState('b', GO + 200));
  assert.ok(!other.includes('geheimer trick'));
  for (const view of [h.teamState('a', GO + 200), h.publicState(GO + 200)]) {
    assert.ok(!JSON.stringify(view).includes('strict rule'));
  }
});

test('Abbruch im Countdown verwirft die Runde', () => {
  const h = new Hack();
  h.start(['a'], T0);
  h.finish(T0 + 500);
  assert.equal(h.phase, 'lobby');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAMES, Show, TOP } from '../src/show.js';

const fresh = () => new Show();

test('Start: 6 Teams, das erste sind die Gesellschafter, alle Spiele ohne Nummer', () => {
  const s = fresh();
  assert.equal(s.teams.length, 6);
  assert.deepEqual(s.teams.map((t) => t.gesellschafter), [true, false, false, false, false, false]);
  assert.equal(s.games.length, DEFAULT_GAMES.length);
  assert.ok(s.games.every((g) => g.no === null));
  assert.equal(new Set(s.teams.map((t) => t.token)).size, 6);
});

test('Spiel n ist n Punkte wert – in der Reihenfolge, in der gespielt wird', () => {
  const s = fresh();
  const [a, b, c] = [s.games[3], s.games[0], s.games[7]];
  assert.equal(s.startGame(a.id).no, 1);
  assert.equal(s.startGame(b.id).no, 2);
  assert.equal(s.startGame(a.id).no, 1, 'erneut einleiten ändert die Nummer nicht');
  assert.equal(s.startGame(c.id).no, 3);
  assert.equal(s.screen, 'intro');
  assert.equal(s.currentGameId, c.id);
  s.toggleWinner(c.id, s.teams[2].id);
  assert.equal(s.games[7].awards[s.teams[2].id], 3);
  s.toggleWinner(c.id, s.teams[2].id);
  assert.equal(s.games[7].awards[s.teams[2].id], undefined, 'zweiter Klick nimmt den Sieg zurück');
});

test('Punkte gibt es erst, wenn das Spiel gestartet ist', () => {
  const s = fresh();
  assert.throws(() => s.setAward(s.games[0].id, s.teams[0].id, 2), /noch nicht gestartet/);
  s.startGame(s.games[0].id);
  assert.throws(() => s.setAward(s.games[0].id, s.teams[0].id, -1), /zwischen 0 und 999/);
  s.setAward(s.games[0].id, s.teams[0].id, 7); // z. B. Papierturm: 1 Punkt je 10 cm
  assert.equal(s.standings()[0].points, 7);
});

test('Punktestand: Gleichstand teilt den Platz', () => {
  const s = fresh();
  const [t1, t2, t3, t4] = s.teams;
  s.startGame(s.games[0].id);
  s.startGame(s.games[1].id);
  s.setAward(s.games[1].id, t2.id, 2);
  s.setAward(s.games[1].id, t3.id, 2);
  s.setAward(s.games[0].id, t4.id, 1);
  const rows = s.standings();
  assert.deepEqual(rows.map((r) => [r.name, r.points, r.place]).slice(0, 4), [
    [t2.name, 2, 1],
    [t3.name, 2, 1],
    [t4.name, 1, 3],
    [t1.name, 0, 4],
  ]);
});

test(`Die Gesellschafter gewinnen genau dann, wenn sie in den Top ${TOP} stehen`, () => {
  const s = fresh();
  assert.equal(s.verdict(), null, 'ohne Punkte kein Urteil');
  const [gs, a, b, c] = s.teams;
  s.startGame(s.games[0].id);
  s.setAward(s.games[0].id, a.id, 5);
  s.setAward(s.games[0].id, b.id, 4);
  s.setAward(s.games[0].id, c.id, 3);
  assert.deepEqual(s.verdict(), { place: 4, name: gs.name, gesellschafterWin: false });
  s.setAward(s.games[0].id, gs.id, 3); // Gleichstand mit Platz 3
  assert.deepEqual(s.verdict(), { place: 3, name: gs.name, gesellschafterWin: true });
});

test('Uhr: läuft, pausiert, endet bei 0', () => {
  const s = fresh();
  assert.equal(s.remainingMs(0), 3600_000);
  s.startTimer(1000);
  assert.equal(s.remainingMs(61_000), 3540_000);
  s.pauseTimer(61_000);
  assert.equal(s.remainingMs(999_000), 3540_000, 'in der Pause läuft nichts ab');
  s.startTimer(1_000_000);
  assert.equal(s.remainingMs(1_000_000 + 4000_000), 0);
  assert.equal(s.publicState(1_000_000 + 4000_000).timer.running, false);
  s.resetTimer(10);
  assert.equal(s.remainingMs(0), 600_000);
});

test('Speichern und Laden erhält Punkte, Uhr und Ansicht', () => {
  const s = fresh();
  s.startGame(s.games[2].id);
  s.toggleWinner(s.games[2].id, s.teams[1].id);
  s.startTimer(5000);
  const again = new Show(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(again.standings(), s.standings());
  assert.equal(again.remainingMs(65_000), 3540_000);
  assert.equal(again.screen, 'intro');
});

test('TV und Regie bekommen keine Team-Tokens', () => {
  const s = fresh();
  assert.ok(!JSON.stringify(s.publicState(0)).includes(s.teams[0].token));
});

test('Team entfernen nimmt seine Punkte mit', () => {
  const s = fresh();
  s.startGame(s.games[0].id);
  s.toggleWinner(s.games[0].id, s.teams[5].id);
  s.removeTeam(s.teams[5].id);
  assert.equal(s.teams.length, 5);
  assert.deepEqual(s.games[0].awards, {});
});

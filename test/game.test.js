import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, rank } from '../public/shared/score.js';
import { COUNTDOWN_MS, Game } from '../src/game.js';

test('compare: exakt, Groß/Klein zählt, Rand-Leerzeichen nicht', () => {
  assert.equal(compare('Frohe Weihnachten!', 'Frohe Weihnachten! ').errors, 0);
  assert.equal(compare('Frohe Weihnachten!', 'frohe Weihnachten!').errors, 1);
  assert.equal(compare('Frohe Weihnachten!', 'Frohe Weihnachten').errors, 1);
  assert.equal(compare('Hallo', 'Hxllo').segments.map((s) => s.t).join(','), 'ok,sub,ok');
});

test('rank: fehlerfrei & schnell gewinnt, dann wenige Fehler, dann nicht gesendet', () => {
  const r = rank([
    { playerId: 'a', status: 'sent', errors: 1, elapsedMs: 5000 },
    { playerId: 'b', status: 'sent', errors: 0, elapsedMs: 9000 },
    { playerId: 'c', status: 'dnf', errors: 3, elapsedMs: null },
    { playerId: 'd', status: 'sent', errors: 0, elapsedMs: 8000 },
    { playerId: 'e', status: 'sent', errors: 4, elapsedMs: 3000 },
  ]);
  assert.deepEqual(r.map((x) => x.playerId), ['d', 'b', 'a', 'e', 'c']);
  assert.equal(r[0].winner, true);
  assert.equal(r[1].winner, false);
});

test('rank: ohne fehlerfreie Abgabe kein Sieg', () => {
  const r = rank([{ playerId: 'a', status: 'sent', errors: 2, elapsedMs: 1000 }]);
  assert.equal(r[0].winner, false);
});

test('Runde: Countdown, Senden, automatisches Ende, Gesamtwertung', () => {
  const g = new Game();
  g.addPlayers(2);
  const [a, b] = g.players;
  g.startRound('Hallo du', 60, 0);
  assert.equal(g.phase, 'countdown');
  assert.equal(g.send(a.id, 'Hallo du', 100), null, 'vor dem Start kein Senden');
  g.tick(COUNTDOWN_MS);
  assert.equal(g.phase, 'running');
  g.send(b.id, 'Hallo Du', COUNTDOWN_MS + 4000);
  g.send(a.id, 'Hallo du ', COUNTDOWN_MS + 6000);
  assert.equal(g.phase, 'finished');
  assert.equal(g.round.results[0].playerId, a.id);
  assert.equal(g.round.results[0].winner, true);
  assert.equal(g.round.results[1].errors, 1);
  assert.equal(g.scoreboard()[0].wins, 1);
  assert.equal(g.history.length, 1);
});

test('Runde: Zeitlimit → nicht gesendet mit bisherigem Text', () => {
  const g = new Game();
  g.addPlayers(1);
  const [a] = g.players;
  g.startRound('Test', 15, 0);
  g.tick(COUNTDOWN_MS);
  g.live(a.id, { text: 'Te', composing: 'st' });
  g.tick(COUNTDOWN_MS + 15000);
  assert.equal(g.phase, 'finished');
  assert.equal(g.round.results[0].status, 'dnf');
  assert.equal(g.round.results[0].sentText, 'Test');
  assert.equal(g.round.results[0].winner, false);
});

test('Cursor mitten im Text: der Text hinter dem Cursor zählt beim Zeitlimit mit', () => {
  const g = new Game();
  g.addPlayers(1);
  const [a] = g.players;
  g.startRound('Hallo', 15, 0);
  g.tick(COUNTDOWN_MS);
  g.live(a.id, { text: 'Hal', composing: 'l', after: 'o' });
  assert.equal(g.publicState(COUNTDOWN_MS).players[0].entry.live.after, 'o');
  g.tick(COUNTDOWN_MS + 15000);
  assert.equal(g.round.results[0].sentText, 'Hallo');
  assert.equal(g.round.results[0].errors, 0);
});

test('Zieltext: nur Zeichen, die das Handy tippen kann', () => {
  const g = new Game();
  g.addPlayers(1);
  assert.throws(() => g.startRound('Café für 2€', 60, 0), /nicht tippen.*„é“ „€“/);
  assert.equal(g.phase, 'lobby');
  const before = [...g.texts];
  assert.throws(() => g.setTexts(['Hallo du', '', 'Preis: 5€']), /Zeile 3.*„€“/);
  assert.deepEqual(g.texts, before, 'bei einem Fehler bleibt die Liste, wie sie war');
  g.setTexts(['Hallo du', '', "Wo ist's?"]);
  assert.deepEqual(g.texts, ['Hallo du', "Wo ist's?"]);
});

test('Umbenennen geht jederzeit und gilt auch für die Rangliste der letzten Runde', () => {
  const g = new Game();
  g.addPlayers(1);
  const [a] = g.players;
  g.startRound('Hi', 60, 0);
  g.tick(COUNTDOWN_MS);
  g.renamePlayer(a.id, 'Axel');
  assert.equal(g.publicState(COUNTDOWN_MS).players[0].name, 'Axel');
  g.send(a.id, 'Hi', COUNTDOWN_MS + 1000);
  g.renamePlayer(a.id, 'Berta');
  const s = g.publicState(COUNTDOWN_MS + 2000);
  assert.equal(s.round.results[0].name, 'Berta');
  assert.equal(s.scoreboard[0].name, 'Berta');
});

test('Zieltext erst nach Countdown sichtbar', () => {
  const g = new Game();
  g.addPlayers(1);
  g.startRound('Geheim', 60, 0);
  assert.equal(g.publicState(0).round.target, null);
  assert.equal(g.playerState(g.players[0].id, 0).round.target, null);
  g.tick(COUNTDOWN_MS);
  assert.equal(g.publicState(COUNTDOWN_MS).round.target, 'Geheim');
});

test('TV-Modus: Runde, Gesamtwertung, Beitreten; Unbekanntes fällt auf die Runde zurück', () => {
  const g = new Game();
  assert.equal(g.tvMode, 'round');
  g.setTvMode('join');
  assert.equal(g.publicState(0).tvMode, 'join');
  g.setTvMode('scoreboard');
  assert.equal(g.tvMode, 'scoreboard');
  g.setTvMode('quatsch');
  assert.equal(g.tvMode, 'round');
});

test('QR-Codes fürs TV: in Lobby und Ergebnis immer, während der Runde nur im Beitreten-Modus', () => {
  const g = new Game();
  g.addPlayers(1);
  assert.equal(g.tvShowsLinks, true, 'Lobby');
  g.startRound('Hallo', 60, 0);
  assert.equal(g.tvShowsLinks, false, 'Countdown');
  g.tick(COUNTDOWN_MS);
  assert.equal(g.tvShowsLinks, false, 'Runde läuft');
  g.setTvMode('join');
  assert.equal(g.tvShowsLinks, true, 'Runde läuft, TV auf Beitreten');
  g.setTvMode('scoreboard');
  assert.equal(g.tvShowsLinks, false, 'Runde läuft, TV auf Gesamtwertung');
  g.finishRound(COUNTDOWN_MS + 1000);
  assert.equal(g.tvShowsLinks, true, 'Ergebnis');
});

test('Rundenstart schaltet das TV von Beitreten zurück auf die Runde', () => {
  const g = new Game();
  g.addPlayers(1);
  g.setTvMode('join');
  g.startRound('Hallo', 60, 0);
  assert.equal(g.tvMode, 'round');
});

test('Tokens landen nicht im öffentlichen Zustand', () => {
  const g = new Game();
  g.addPlayers(3);
  const json = JSON.stringify(g.publicState(0));
  for (const p of g.players) assert.ok(!json.includes(p.token));
  assert.ok(!json.includes(g.adminToken));
});

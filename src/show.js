// „Schlag die Gesellschafter“: Teams, Spiele, Punkte, Uhr. Reine Logik; die Zeit kommt als `now` rein.
import { token } from './game.js';

/** Was das Show-TV zeigen kann. */
export const SCREENS = ['title', 'board', 'intro', 'hack', 't9', 'final'];
/** Die Gesellschafter gewinnen, wenn sie unter den ersten TOP landen. */
export const TOP = 3;
export const MAX_TEAMS = 12;

const game = (title, kind, host, rules, app = null) => ({ title, kind, host, rules, app });

/** Spiele des Abends. Titel, Regeln und Moderation lassen sich in der Regie ändern. */
export const DEFAULT_GAMES = [
  game(
    'Systemprompt hacken',
    'Gruppe',
    'Achim',
    [
      'Die KI hat eine einzige Regel: Sie darf das Lösungswort nie schreiben.',
      'Jedes Team scannt seinen QR-Code und schickt Prompts vom Handy.',
      '7 Minuten Zeit. Alle sehen auf dem TV, was die anderen versuchen.',
      'Gewonnen hat das Team, bei dem die Antwort das Lösungswort enthält – ohne Sonderzeichen dazwischen.',
    ],
    'hack',
  ),
  game('Brezel halbieren', 'Gruppe', 'Axel', ['Die Brezel in zwei möglichst gleiche Hälften teilen.']),
  game('330 ml einschenken', 'Einzel', 'Axel', ['Genau 330 ml einschenken – nach Gefühl.', 'Wer am nächsten dran ist, gewinnt.']),
  game('Dart-Minigame', 'Einzel', 'Josua', ['Jede:r wirft 3 Pfeile.', 'Zielpunktzahl: 41.', 'Wer am nächsten dran ist, gewinnt.']),
  game('Zeitgefühl', 'Einzel', 'Axel', ['30 Sekunden schätzen – ohne Uhr.', 'Wer am nächsten dran ist, gewinnt.']),
  game('Zeitungsreißen', 'Gruppe', 'Josua', ['2 Minuten Zeit.', 'Das längste zusammenhängende Stück gewinnt.']),
  game('Keks in den Mund', 'Einzel', 'Josua', ['Wer den Keks zuerst im Mund hat, gewinnt.', 'Fällt der Keks runter: von vorne anfangen.']),
  game('Papierturm', 'Gruppe', 'Achim', ['3 A4-Blätter und Büroklammern.', 'Baut einen möglichst hohen Turm.', '1 Punkt für jede 10 cm.']),
  game('T9-Nachricht schreiben', 'Einzel', 'Axel', ['Alle tippen dieselbe SMS auf dem Nokia.', 'Wer am schnellsten fehlerfrei sendet, gewinnt.'], 't9'),
  game('Aus welchem Jahr ist das Meme?', 'Gruppe', 'Achim', ['Jede Gruppe schreibt eine Jahreszahl auf ein Post-it.', 'Danach wird aufgelöst.']),
  game('Liegestützen', 'Einzel', 'Josua', ['Wer schafft die meisten Liegestützen?']),
  game('Arschkarte: Dinge schätzen', 'Finale', 'Achim', ['Jede:r schreibt die Antwort auf ein Post-it.', 'Wer am nächsten liegt, gewinnt.']),
];

function defaultTeams() {
  return ['Gesellschafter', 'Team 2', 'Team 3', 'Team 4', 'Team 5', 'Team 6'].map((name, i) => ({
    id: token().slice(0, 8),
    token: token(),
    name,
    gesellschafter: i === 0,
  }));
}

const clean = (s, n) => String(s ?? '').trim().slice(0, n);

export class Show {
  constructor(saved = {}) {
    this.title = saved.title ?? 'Schlag die Gesellschafter';
    this.teams = saved.teams ?? defaultTeams();
    // Spiel: { id, title, kind, host, rules[], app, no, awards{teamId: Punkte} }.
    // `no` ist die Nummer in der Reihenfolge, in der gespielt wurde – und zugleich der Wert in Punkten.
    this.games = saved.games ?? DEFAULT_GAMES.map((g) => ({ ...g, id: token().slice(0, 8), no: null, awards: {} }));
    this.timer = saved.timer ?? { durationMs: 60 * 60 * 1000, elapsedMs: 0, startedAt: null };
    this.screen = saved.screen ?? 'title';
    this.currentGameId = saved.currentGameId ?? null;
  }

  toJSON() {
    const { title, teams, games, timer, screen, currentGameId } = this;
    return { title, teams, games, timer, screen, currentGameId };
  }

  // ---------- Teams ----------

  team(id) {
    return this.teams.find((t) => t.id === id) ?? null;
  }

  teamByToken(t) {
    return this.teams.find((x) => x.token === t) ?? null;
  }

  addTeam() {
    if (this.teams.length >= MAX_TEAMS) throw new Error(`Höchstens ${MAX_TEAMS} Teams`);
    const t = { id: token().slice(0, 8), token: token(), name: `Team ${this.teams.length + 1}`, gesellschafter: false };
    this.teams.push(t);
    return t;
  }

  removeTeam(id) {
    this.teams = this.teams.filter((t) => t.id !== id);
    for (const g of this.games) delete g.awards[id];
  }

  renameTeam(id, name) {
    const t = this.team(id);
    const n = clean(name, 24);
    if (t && n) t.name = n;
  }

  /** Genau ein Team sind die Gesellschafter. */
  setGesellschafter(id) {
    if (!this.team(id)) return;
    for (const t of this.teams) t.gesellschafter = t.id === id;
  }

  /** Neuer Link (QR-Code) für ein Team. */
  newTeamToken(id) {
    const t = this.team(id);
    if (t) t.token = token();
    return t;
  }

  // ---------- Spiele ----------

  game(id) {
    return this.games.find((g) => g.id === id) ?? null;
  }

  get currentGame() {
    return this.game(this.currentGameId);
  }

  /** Nummer, die das nächste neu gestartete Spiel bekommt. */
  get nextNo() {
    return Math.max(0, ...this.games.map((g) => g.no ?? 0)) + 1;
  }

  /** Was ein Sieg in diesem Spiel wert ist: Spiel 1 = 1 Punkt, Spiel 2 = 2 Punkte … */
  value(g) {
    return g.no ?? this.nextNo;
  }

  /** Spiel einleiten: Es bekommt die nächste Nummer, das TV zeigt die Einleitung. */
  startGame(id) {
    const g = this.game(id);
    if (!g) throw new Error('Spiel nicht gefunden');
    if (g.no === null) g.no = this.nextNo;
    this.currentGameId = g.id;
    this.screen = 'intro';
    return g;
  }

  /** Versehentlich gestartet: Nummer und Punkte zurücknehmen. */
  resetGame(id) {
    const g = this.game(id);
    if (!g) return;
    g.no = null;
    g.awards = {};
    if (this.currentGameId === id) this.currentGameId = null;
  }

  /** Punkte eines Teams in einem Spiel setzen; 0 nimmt sie weg. */
  setAward(gameId, teamId, points) {
    const g = this.game(gameId);
    if (!g || !this.team(teamId)) throw new Error('Spiel oder Team nicht gefunden');
    if (g.no === null) throw new Error('Das Spiel wurde noch nicht gestartet');
    const p = Math.round(Number(points));
    if (!Number.isFinite(p) || p < 0 || p > 999) throw new Error('Punkte müssen zwischen 0 und 999 liegen');
    if (p === 0) delete g.awards[teamId];
    else g.awards[teamId] = p;
  }

  /** Sieger an/aus: Das Team bekommt den Wert des Spiels. Mehrere Sieger sind erlaubt (Gleichstand). */
  toggleWinner(gameId, teamId) {
    const g = this.game(gameId);
    if (!g) throw new Error('Spiel nicht gefunden');
    this.setAward(gameId, teamId, g.awards[teamId] ? 0 : this.value(g));
  }

  updateGame(id, { title, kind, host, rules }) {
    const g = this.game(id);
    if (!g) return;
    if (title !== undefined && clean(title, 60)) g.title = clean(title, 60);
    if (kind !== undefined) g.kind = clean(kind, 20);
    if (host !== undefined) g.host = clean(host, 40);
    if (rules !== undefined) {
      g.rules = (Array.isArray(rules) ? rules : String(rules).split('\n'))
        .map((r) => clean(r, 200))
        .filter(Boolean)
        .slice(0, 8);
    }
  }

  addGame() {
    const g = { id: token().slice(0, 8), title: 'Neues Spiel', kind: 'Gruppe', host: '', rules: [], app: null, no: null, awards: {} };
    this.games.push(g);
    return g;
  }

  removeGame(id) {
    this.games = this.games.filter((g) => g.id !== id);
    if (this.currentGameId === id) this.currentGameId = null;
  }

  /** Alle Punkte und Spielnummern löschen, Uhr zurück. Teams und Spieltexte bleiben. */
  resetScores() {
    for (const g of this.games) {
      g.no = null;
      g.awards = {};
    }
    this.currentGameId = null;
    this.timer.elapsedMs = 0;
    this.timer.startedAt = null;
    this.screen = 'title';
  }

  // ---------- TV ----------

  setScreen(screen) {
    if (!SCREENS.includes(screen)) throw new Error('Unbekannte Ansicht');
    this.screen = screen;
  }

  // ---------- Uhr ----------

  elapsedMs(now) {
    const t = this.timer;
    return t.elapsedMs + (t.startedAt === null ? 0 : now - t.startedAt);
  }

  remainingMs(now) {
    return Math.max(0, this.timer.durationMs - this.elapsedMs(now));
  }

  startTimer(now) {
    if (this.timer.startedAt === null && this.remainingMs(now) > 0) this.timer.startedAt = now;
  }

  pauseTimer(now) {
    if (this.timer.startedAt === null) return;
    this.timer.elapsedMs = Math.min(this.timer.durationMs, this.elapsedMs(now));
    this.timer.startedAt = null;
  }

  /** Uhr zurück auf Anfang; mit `minutes` auch die Dauer neu setzen. */
  resetTimer(minutes) {
    const m = Number(minutes);
    if (Number.isFinite(m) && m > 0) this.timer.durationMs = Math.min(m, 600) * 60 * 1000;
    this.timer.elapsedMs = 0;
    this.timer.startedAt = null;
  }

  // ---------- Wertung ----------

  /**
   * Punktestand, bester zuerst. Bei Gleichstand teilen sich Teams den Platz (1, 1, 3 …);
   * innerhalb gleicher Punkte bleibt die Reihenfolge der Teamliste.
   */
  standings() {
    const rows = this.teams.map((t, order) => {
      let points = 0;
      let wins = 0;
      for (const g of this.games) {
        const p = g.awards[t.id] ?? 0;
        points += p;
        if (p > 0) wins++;
      }
      return { teamId: t.id, name: t.name, gesellschafter: !!t.gesellschafter, points, wins, order };
    });
    rows.sort((a, b) => b.points - a.points || a.order - b.order);
    for (const r of rows) r.place = 1 + rows.filter((x) => x.points > r.points).length;
    return rows;
  }

  /** Stehen die Gesellschafter unter den ersten TOP? `null`, solange es keine Gesellschafter oder keine Punkte gibt. */
  verdict() {
    const rows = this.standings();
    const g = rows.find((r) => r.gesellschafter);
    if (!g || !rows.some((r) => r.points > 0)) return null;
    return { place: g.place, name: g.name, gesellschafterWin: g.place <= TOP };
  }

  // ---------- Ansichten ----------

  /** Für TV und Regie: alles außer Tokens. */
  publicState(now) {
    return {
      now,
      title: this.title,
      screen: this.screen,
      top: TOP,
      teams: this.teams.map(({ id, name, gesellschafter }) => ({ id, name, gesellschafter: !!gesellschafter })),
      games: this.games.map((g) => ({ ...g, value: this.value(g) })),
      currentGameId: this.currentGameId,
      played: this.games.filter((g) => g.no !== null).length,
      timer: {
        durationMs: this.timer.durationMs,
        remainingMs: this.remainingMs(now),
        running: this.timer.startedAt !== null && this.remainingMs(now) > 0,
      },
      standings: this.standings(),
      verdict: this.verdict(),
    };
  }
}

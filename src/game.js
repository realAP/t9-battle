// Spielzustand. Reine Logik ohne Netzwerk und Timer; die Zeit kommt als `now` rein.
import { randomBytes } from 'node:crypto';
import { compare, rank } from '../public/shared/score.js';
import { untypeable } from '../public/shared/t9.js';

export const COUNTDOWN_MS = 3000;
export const MAX_PLAYERS = 12;
/** TV-Ansichten: laufende Runde, Gesamtwertung, QR-Codes zum Beitreten. */
export const TV_MODES = ['round', 'scoreboard', 'join'];

/** Wirft, wenn der Text Zeichen enthält, die auf keiner Handytaste liegen. `where` benennt die Stelle. */
function assertTypeable(text, where) {
  const bad = untypeable(text);
  if (!bad.length) return;
  const shown = bad.map((c) => `„${c.trim() ? c : JSON.stringify(c).slice(1, -1)}“`).join(' ');
  throw new Error(`${where} enthält Zeichen, die das Handy nicht tippen kann: ${shown}`);
}

export function token() {
  return randomBytes(16).toString('base64url'); // 128 Bit
}

export const DEFAULT_TEXTS = [
  'Frohe Weihnachten!',
  'Wo ist der Glühwein?',
  'Bin gleich da, stehe noch im Stau.',
  'Hast du an das Wichtelgeschenk gedacht?',
  'Ich hab die Plätzchen gegessen. Sorry!',
];

export class Game {
  constructor(saved = {}) {
    this.adminToken = saved.adminToken ?? token();
    this.tvToken = saved.tvToken ?? token();
    this.baseUrl = saved.baseUrl ?? '';
    this.players = saved.players ?? []; // { id, token, name }
    this.texts = saved.texts ?? [...DEFAULT_TEXTS];
    this.history = saved.history ?? []; // abgeschlossene Runden
    this.round = null; // laufende/letzte Runde (nicht persistiert)
    this.tvMode = 'round'; // siehe TV_MODES
    this.connected = new Map(); // playerId → Anzahl offener Verbindungen
  }

  toJSON() {
    const { adminToken, tvToken, baseUrl, players, texts, history } = this;
    return { adminToken, tvToken, baseUrl, players, texts, history };
  }

  // ---------- Spieler:innen ----------

  get phase() {
    return this.round?.phase ?? 'lobby';
  }

  get busy() {
    return this.phase === 'countdown' || this.phase === 'running';
  }

  playerByToken(t) {
    return this.players.find((p) => p.token === t) ?? null;
  }

  addPlayers(count) {
    if (this.busy) throw new Error('Während einer Runde nicht möglich');
    const n = Math.max(0, Math.min(count, MAX_PLAYERS - this.players.length));
    for (let i = 0; i < n; i++) {
      const id = token().slice(0, 8);
      this.players.push({ id, token: token(), name: `Spieler ${this.players.length + 1}` });
    }
    return n;
  }

  renamePlayer(id, name) {
    const p = this.players.find((x) => x.id === id);
    const clean = String(name ?? '').trim().slice(0, 20);
    if (p && clean) p.name = clean;
  }

  removePlayer(id) {
    if (this.busy) throw new Error('Während einer Runde nicht möglich');
    this.players = this.players.filter((p) => p.id !== id);
  }

  /** Neuer Link (QR-Code) für eine Person, z. B. wenn der alte in falsche Hände kam. */
  newPlayerToken(id) {
    const p = this.players.find((x) => x.id === id);
    if (p) p.token = token();
    return p;
  }

  // ---------- Texte ----------

  /** Ein Text pro Eintrag; leere Einträge fallen weg. Nicht tippbare Zeichen lehnen die ganze Liste ab. */
  setTexts(texts) {
    const lines = texts.map((t) => String(t).trim());
    lines.forEach((t, i) => assertTypeable(t, `Zeile ${i + 1}`));
    this.texts = lines.filter(Boolean).map((t) => t.slice(0, 160));
  }

  // ---------- TV ----------

  /** TV-Ansicht umschalten; Unbekanntes fällt auf die Runde zurück. */
  setTvMode(mode) {
    this.tvMode = TV_MODES.includes(mode) ? mode : 'round';
  }

  /** Bekommt das TV die QR-Codes? In Lobby und Ergebnis immer, während der Runde nur im Beitreten-Modus. */
  get tvShowsLinks() {
    return this.tvMode === 'join' || this.phase === 'lobby' || this.phase === 'finished';
  }

  // ---------- Runde ----------

  startRound(target, timeLimitSec, now) {
    if (this.busy) throw new Error('Es läuft schon eine Runde');
    const text = String(target ?? '').trim();
    if (!text) throw new Error('Kein Zieltext');
    if (text.length > 160) throw new Error('Zieltext länger als 160 Zeichen');
    assertTypeable(text, 'Der Zieltext');
    if (!this.players.length) throw new Error('Keine Spieler:innen angelegt');
    const limit = Math.max(15, Math.min(Number(timeLimitSec) || 180, 900));
    const entries = {};
    for (const p of this.players) {
      entries[p.id] = { status: 'typing', live: null, sentText: null, elapsedMs: null, errors: null };
    }
    this.round = {
      no: this.history.length + 1,
      target: text,
      timeLimitMs: limit * 1000,
      phase: 'countdown',
      startAt: now + COUNTDOWN_MS,
      endsAt: now + COUNTDOWN_MS + limit * 1000,
      entries,
      results: null,
    };
    this.tvMode = 'round';
    return this.round;
  }

  /** Countdown vorbei → läuft. Liefert true, wenn sich die Phase geändert hat. */
  tick(now) {
    const r = this.round;
    if (!r) return false;
    if (r.phase === 'countdown' && now >= r.startAt) {
      r.phase = 'running';
      return true;
    }
    if (r.phase === 'running' && now >= r.endsAt) {
      this.finishRound(now);
      return true;
    }
    return false;
  }

  live(playerId, view) {
    const e = this.round?.entries[playerId];
    if (!e || this.phase !== 'running' || e.status !== 'typing') return false;
    e.live = sanitizeView(view);
    return true;
  }

  send(playerId, text, now) {
    const r = this.round;
    const e = r?.entries[playerId];
    if (!e || r.phase !== 'running' || e.status !== 'typing') return null;
    e.status = 'sent';
    e.sentText = String(text ?? '').slice(0, 200);
    e.elapsedMs = now - r.startAt;
    const { errors, segments } = compare(r.target, e.sentText);
    e.errors = errors;
    e.segments = segments;
    e.live = null;
    if (Object.values(r.entries).every((x) => x.status !== 'typing')) this.finishRound(now);
    return e;
  }

  finishRound(now) {
    const r = this.round;
    if (!r || r.phase === 'finished') return;
    if (r.phase === 'countdown') {
      // Abbruch vor dem Start: Runde verwerfen.
      this.round = null;
      return;
    }
    for (const e of Object.values(r.entries)) {
      if (e.status !== 'typing') continue;
      e.status = 'dnf';
      e.sentText = e.live ? e.live.text + e.live.composing + e.live.after : '';
      const { errors, segments } = compare(r.target, e.sentText);
      e.errors = errors;
      e.segments = segments;
    }
    r.phase = 'finished';
    r.endedAt = now;
    const names = Object.fromEntries(this.players.map((p) => [p.id, p.name]));
    r.results = rank(
      Object.entries(r.entries).map(([playerId, e]) => ({
        playerId,
        name: names[playerId] ?? '?',
        status: e.status,
        errors: e.errors,
        elapsedMs: e.status === 'sent' ? e.elapsedMs : null,
        sentText: e.sentText,
        segments: e.segments,
      })),
    );
    this.history.push({ no: r.no, target: r.target, at: now, results: r.results });
  }

  /** Gesamtwertung über alle Runden. */
  scoreboard() {
    const rows = new Map(this.players.map((p) => [p.id, { playerId: p.id, name: p.name, wins: 0, clean: 0, best: null, rounds: 0 }]));
    for (const h of this.history) {
      for (const r of h.results) {
        const row = rows.get(r.playerId);
        if (!row) continue;
        row.rounds++;
        if (r.winner) row.wins++;
        if (r.status === 'sent' && r.errors === 0) {
          row.clean++;
          if (row.best === null || r.elapsedMs < row.best) row.best = r.elapsedMs;
        }
      }
    }
    return [...rows.values()].sort(
      (a, b) => b.wins - a.wins || b.clean - a.clean || (a.best ?? Infinity) - (b.best ?? Infinity),
    );
  }

  resetHistory() {
    if (this.busy) throw new Error('Während einer Runde nicht möglich');
    this.history = [];
    this.round = null;
  }

  // ---------- Ansichten ----------

  /** Für TV und Admin: alles außer Tokens. */
  publicState(now) {
    const r = this.round;
    const showTarget = r && r.phase !== 'countdown';
    // Die Rangliste merkt sich die Namen vom Rundenende; wer danach umbenannt wird, heißt auch dort neu.
    const names = new Map(this.players.map((p) => [p.id, p.name]));
    return {
      now,
      phase: this.phase,
      tvMode: this.tvMode,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        connected: (this.connected.get(p.id) ?? 0) > 0,
        entry: r?.entries[p.id] ?? null,
      })),
      round: r && {
        no: r.no,
        phase: r.phase,
        target: showTarget ? r.target : null,
        startAt: r.startAt,
        endsAt: r.endsAt,
        endedAt: r.endedAt ?? null,
        results: r.results?.map((x) => ({ ...x, name: names.get(x.playerId) ?? x.name })) ?? null,
      },
      roundsPlayed: this.history.length,
      scoreboard: this.scoreboard(),
    };
  }

  playerState(playerId, now) {
    const p = this.players.find((x) => x.id === playerId);
    const r = this.round;
    const e = r?.entries[playerId] ?? null;
    const result = r?.results?.find((x) => x.playerId === playerId) ?? null;
    return {
      now,
      phase: this.phase,
      name: p?.name ?? '',
      round: r && {
        no: r.no,
        phase: r.phase,
        target: r.phase !== 'countdown' ? r.target : null,
        startAt: r.startAt,
        endsAt: r.endsAt,
        participating: !!e,
        status: e?.status ?? null,
        elapsedMs: e?.elapsedMs ?? null,
        errors: e?.status === 'sent' || r.phase === 'finished' ? e?.errors : null,
        result,
        players: r.results?.length ?? Object.keys(r.entries).length,
      },
    };
  }
}

function sanitizeView(v) {
  const s = (x, n) => String(x ?? '').slice(0, n);
  return {
    text: s(v?.text, 200),
    composing: s(v?.composing, 40),
    after: s(v?.after, 200),
    kind: v?.kind === 'mt' ? 'mt' : null,
    mode: s(v?.mode, 8),
    screen: s(v?.screen, 16),
  };
}

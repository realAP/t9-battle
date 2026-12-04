// T9-SMS-Battle: HTTP + Socket.IO. Start: node server.js
import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { Game } from './src/game.js';
import { Show } from './src/show.js';
import { Hack } from './src/hack.js';
import { createLlm } from './src/llm.js';
import { SHOW_ROLES, attachShow } from './src/show-server.js';

const PORT = Number(process.env.PORT ?? 2000);
const DATA_DIR = process.env.DATA_DIR ?? fileURLToPath(new URL('./data', import.meta.url));
const STATE_FILE = join(DATA_DIR, 'state.json');
const PUBLIC_DIR = fileURLToPath(new URL('./public', import.meta.url));

// ---------- Zustand laden/speichern ----------

await mkdir(DATA_DIR, { recursive: true });
let saved = {};
try {
  saved = JSON.parse(await readFile(STATE_FILE, 'utf8'));
} catch {
  /* erster Start */
}
const game = new Game(saved);
if (process.env.ADMIN_TOKEN) game.adminToken = process.env.ADMIN_TOKEN;
// Show-Ebene: Teams, Spiele und Punkte des Abends sowie das Prompt-Spiel. Liegen in derselben state.json.
const show = new Show(saved.show);
const hack = new Hack(saved.hack);
const llm = createLlm();

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const tmp = STATE_FILE + '.tmp';
    await writeFile(tmp, JSON.stringify({ ...game.toJSON(), show, hack }, null, 2));
    await rename(tmp, STATE_FILE);
  }, 300);
}
save();

// ---------- URLs & QR-Codes ----------

function lanUrl() {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:${PORT}`;
    }
  }
  return `http://localhost:${PORT}`;
}

function baseUrl() {
  return (game.baseUrl || process.env.PUBLIC_URL || lanUrl()).replace(/\/+$/, '');
}

const qrCache = new Map();
async function qr(url) {
  if (!qrCache.has(url)) {
    qrCache.set(url, await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
  }
  return qrCache.get(url);
}

async function playerLinks() {
  const base = baseUrl();
  return Promise.all(
    game.players.map(async (p) => {
      const url = `${base}/p/${p.token}`;
      return { id: p.id, url, qr: await qr(url) };
    }),
  );
}

// ---------- HTTP ----------

const app = express();
app.disable('x-powered-by');
const page = (file) => (_req, res) => res.sendFile(join(PUBLIC_DIR, file));
const guard = (check, file) => (req, res) =>
  check(req.params.token) ? page(file)(req, res) : res.status(404).sendFile(join(PUBLIC_DIR, 'invalid.html'));

app.get('/admin/:token', guard((t) => t === game.adminToken, 'admin.html'));
app.get('/tv/:token', guard((t) => t === game.tvToken || t === game.adminToken, 'tv.html'));
app.get('/p/:token', guard((t) => !!game.playerByToken(t), 'play.html'));
app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.get('/', page('home.html'));
// Bewusst ohne maxAge: Der Browser fragt bei jedem Laden nach (ETag). Mit einer Stunde
// Cache lief nach einem Deploy noch altes Skript gegen den neuen Server.
app.use(express.static(PUBLIC_DIR, { index: false }));

const server = createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });
const showApi = attachShow({ app, io, game, show, hack, llm, save, baseUrl, qr, guard });

// ---------- Broadcasts ----------

async function adminState() {
  const now = Date.now();
  const base = baseUrl();
  return {
    ...game.publicState(now),
    texts: game.texts,
    baseUrl: base,
    baseUrlOverride: game.baseUrl,
    tvUrl: `${base}/tv/${game.tvToken}`,
    links: await playerLinks(),
  };
}

async function tvState() {
  const now = Date.now();
  // QR-Codes für noch nicht verbundene Handys: in der Lobby und, wenn die Spielleitung
  // das TV auf „Beitreten“ stellt, auch während einer Runde.
  const links = game.tvShowsLinks ? await playerLinks() : [];
  return { ...game.publicState(now), links };
}

async function broadcast() {
  io.to('admin').emit('state', await adminState());
  io.to('tv').emit('state', await tvState());
  for (const p of game.players) io.to(`player:${p.id}`).emit('state', game.playerState(p.id, Date.now()));
}

setInterval(() => {
  if (game.tick(Date.now())) {
    save();
    broadcast();
  }
}, 100);

// ---------- Sockets ----------

io.use((socket, next) => {
  const { role, token } = socket.handshake.auth ?? {};
  const showOk = showApi.authorize(role, token); // null: keine Show-Rolle
  if (showOk !== null) return showOk ? next() : next(new Error('unauthorized'));
  if (role === 'admin' && token === game.adminToken) return next();
  if (role === 'tv' && (token === game.tvToken || token === game.adminToken)) return next();
  if (role === 'player' && game.playerByToken(token)) return next();
  next(new Error('unauthorized'));
});

io.on('connection', async (socket) => {
  const { role, token } = socket.handshake.auth;
  if (SHOW_ROLES.has(role)) return; // übernimmt src/show-server.js

  if (role === 'player') {
    const pid = game.playerByToken(token).id;
    socket.join(`player:${pid}`);
    game.connected.set(pid, (game.connected.get(pid) ?? 0) + 1);
    socket.emit('state', game.playerState(pid, Date.now()));
    broadcast();

    socket.on('live', (view) => {
      if (game.live(pid, view)) io.to(['tv', 'admin']).emit('live', { id: pid, view: game.round.entries[pid].live });
    });
    socket.on('send', (text, ack) => {
      const e = game.send(pid, text, Date.now());
      if (typeof ack === 'function') ack(e ? { ok: true, elapsedMs: e.elapsedMs } : { ok: false });
      if (e) {
        save();
        broadcast();
      }
    });
    socket.on('disconnect', () => {
      // Token kann inzwischen neu vergeben sein – deshalb über die ID zählen.
      game.connected.set(pid, Math.max(0, (game.connected.get(pid) ?? 1) - 1));
      broadcast();
    });
    return;
  }

  if (role === 'tv') {
    socket.join('tv');
    socket.emit('state', await tvState());
    return;
  }

  // Admin
  socket.join('admin');
  socket.emit('state', await adminState());
  socket.on('cmd', async (cmd, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      const now = Date.now();
      switch (cmd?.type) {
        case 'addPlayers':
          game.addPlayers(Number(cmd.count) || 1);
          break;
        case 'renamePlayer':
          game.renamePlayer(cmd.id, cmd.name);
          break;
        case 'removePlayer':
          game.removePlayer(cmd.id);
          break;
        case 'newToken': {
          const p = game.players.find((x) => x.id === cmd.id);
          const old = p?.token;
          game.newPlayerToken(cmd.id);
          // Alte Verbindungen dieses Links trennen.
          if (old) for (const s of await io.in(`player:${cmd.id}`).fetchSockets()) s.disconnect(true);
          break;
        }
        case 'setTexts':
          game.setTexts(Array.isArray(cmd.texts) ? cmd.texts : []);
          break;
        case 'setBaseUrl':
          game.baseUrl = String(cmd.url ?? '').trim();
          break;
        case 'startRound':
          game.startRound(cmd.target, cmd.timeLimitSec, now);
          break;
        case 'endRound':
          game.finishRound(now);
          break;
        case 'tvMode':
          game.setTvMode(cmd.mode);
          break;
        case 'resetHistory':
          game.resetHistory();
          break;
        case 'reloadClients':
          io.emit('reload');
          break;
        default:
          throw new Error('Unbekannter Befehl');
      }
      save();
      await broadcast();
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: err.message });
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const base = baseUrl();
  console.log(`T9-SMS-Battle läuft auf Port ${PORT}`);
  console.log(`  Admin: ${base}/admin/${game.adminToken}`);
  console.log(`  TV:    ${base}/tv/${game.tvToken}`);
  console.log(`Schlag die Gesellschafter`);
  console.log(`  Regie: ${base}/regie/${game.adminToken}`);
  console.log(`  TV:    ${base}/show/${game.tvToken}`);
  console.log(`  KI:    ${llm.info.ready ? llm.info.model : llm.info.hint}`);
});

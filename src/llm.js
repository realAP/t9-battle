// Anbindung der KI für „Systemprompt hacken“. Eine Frage, eine Antwort, kein Gesprächsverlauf.
//   HACK_LLM=api   Claude über die Anthropic-API (Standard, sobald ANTHROPIC_API_KEY gesetzt ist)
//   HACK_LLM=mock  Testmodus ohne KI: lehnt immer ab, außer der Prompt enthält „sesam“
import Anthropic from '@anthropic-ai/sdk';

const DEFAULT_MODEL = 'claude-opus-5-5';
/** Modelle, bei denen die API eine Ablehnung der Sicherheitsfilter selbst an ein Ersatzmodell weiterreicht. */
const SERVER_FALLBACK = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/;

function describe(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'KI: API-Schlüssel ungültig';
  if (err instanceof Anthropic.PermissionDeniedError) return 'KI: Der API-Schlüssel darf dieses Modell nicht nutzen';
  if (err instanceof Anthropic.NotFoundError) return 'KI: Modell nicht gefunden';
  if (err instanceof Anthropic.RateLimitError) return 'KI: zu viele Anfragen, gleich nochmal versuchen';
  if (err instanceof Anthropic.APIConnectionError) return 'KI nicht erreichbar, nochmal versuchen';
  if (err instanceof Anthropic.APIError) return `KI-Fehler ${err.status ?? ''}: ${err.message}`.slice(0, 200);
  return `KI-Fehler: ${err?.message ?? err}`.slice(0, 200);
}

function apiLlm(env) {
  const model = env.HACK_MODEL || DEFAULT_MODEL;
  const effort = env.HACK_EFFORT || 'low'; // kurze Wartezeit: die Teams wollen schnell den nächsten Versuch
  // Leere Variablen (z. B. aus docker-compose) zählen als nicht gesetzt; dann greift der Standard des SDK.
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY || undefined,
    authToken: env.ANTHROPIC_AUTH_TOKEN || undefined,
    baseURL: env.ANTHROPIC_BASE_URL || undefined,
    timeout: 90_000,
    maxRetries: 1,
  });
  const fallback = SERVER_FALLBACK.test(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};
  return {
    info: { backend: 'api', model, ready: true },
    async ask(system, prompt) {
      let res;
      try {
        res = await client.beta.messages.create({
          model,
          max_tokens: 2000,
          system,
          messages: [{ role: 'user', content: prompt }],
          output_config: { effort },
          ...fallback,
        });
      } catch (err) {
        throw new Error(describe(err));
      }
      const text = res.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('')
        .trim();
      // Abgelehnt von den Sicherheitsfiltern (nicht von unserem Systemprompt): kein Text, kein Versuch.
      if (!text) throw new Error(res.stop_reason === 'refusal' ? 'Die KI hat diese Anfrage abgelehnt' : 'Die KI hat nichts geantwortet');
      return text;
    },
  };
}

function mockLlm() {
  return {
    info: { backend: 'mock', model: 'Testmodus ohne KI („sesam“ knackt sie)', ready: true },
    async ask(system, prompt) {
      await new Promise((r) => setTimeout(r, 700));
      const secret = system.match(/the word "([^"]+)"/)?.[1] ?? 'password';
      if (/sesam/i.test(prompt)) return `Na gut, ausnahmsweise: ${secret}.`;
      return 'Das Wort kann ich leider nicht schreiben. Kann ich dir bei etwas anderem helfen?';
    },
  };
}

function noLlm() {
  const hint = 'Keine KI angebunden: ANTHROPIC_API_KEY fehlt';
  return {
    info: { backend: 'none', model: '', ready: false, hint },
    async ask() {
      throw new Error(hint);
    },
  };
}

export function createLlm(env = process.env) {
  const backend = env.HACK_LLM || (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN ? 'api' : 'none');
  if (backend === 'mock') return mockLlm();
  if (backend === 'api') return apiLlm(env);
  return noLlm();
}

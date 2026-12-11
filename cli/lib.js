// birkez CLI'ın çekirdeği: notu terminalde şifreler, linki üretir; linkteki notu okuyup çözer.
// Tarayıcıdaki şifreleme kodunun (public/crypto.js) aynısını kullanır, yani CLI ile yazılan
// not tarayıcıda, tarayıcıda yazılan not CLI ile açılabilir. Anahtar yine sunucuya gitmez.
//
// `fetch` dışarıdan verilebilir: testler isteği gerçek ağ yerine doğrudan Worker'a yollar.
import { encryptNote, decryptNote, deriveKey, authToken, NoteError } from "../public/crypto.js";

export const TTLS = { "1h": 3600, "1d": 86400, "7d": 604800 };

export class CliError extends Error {}

function serverUrl(server) {
  if (!server) {
    throw new CliError("No server set. Pass --server https://your-birkez.example or set BIRKEZ_SERVER.");
  }
  let url;
  try {
    url = new URL(server);
  } catch {
    throw new CliError(`Invalid server URL: ${server}`);
  }
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new CliError("Server must use https:// (plain http is only allowed for localhost).");
  }
  return url.origin;
}

// Sunucunun Türkçe hata mesajları yerine durum koduna göre İngilizce mesaj
function httpError(status, data) {
  if (status === 429) return new CliError("Too many requests. Wait a minute and try again.");
  if (status === 404) return new CliError("This note doesn't exist: it was already read, expired, or deleted.");
  if (status === 403) {
    const left = Number.isInteger(data?.remaining) ? ` ${data.remaining} attempt(s) left before it is deleted.` : "";
    return new CliError(`Wrong password.${left}`);
  }
  if (status === 413) return new CliError("Note is too large.");
  return new CliError(`Server error (${status})${data?.error ? `: ${data.error}` : ""}`);
}

function friendly(e) {
  if (!(e instanceof NoteError)) return e;
  const messages = {
    EMPTY: "Note is empty.",
    TOO_LONG: "Note is too long (max 10,000 characters).",
    PASSWORD_TOO_LONG: "Password is too long (max 200 characters).",
    BAD_KEY: "The link is missing its key (the part after #). Copy the whole link.",
    PASSWORD_REQUIRED: "This note is password protected.",
    DECRYPT_FAILED: "Could not decrypt the note: wrong key or the note was modified.",
  };
  const err = new CliError(messages[e.code] || e.message);
  err.code = e.code;
  return err;
}

async function request(fetchFn, url, init) {
  let res;
  try {
    res = await fetchFn(url, init);
  } catch (e) {
    throw new CliError(`Could not reach ${new URL(url).origin}: ${e.cause?.code || e.message}`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, data);
  return data;
}

/** Notu şifreler, sunucuya şifreli halini koyar ve paylaşılacak linki döner. */
export async function createLink({ text, ttl = "1d", password = "", server, fetch: fetchFn = fetch }) {
  const origin = serverUrl(server);
  const seconds = TTLS[ttl];
  if (!seconds) throw new CliError(`--ttl must be one of: ${Object.keys(TTLS).join(", ")}`);

  let enc;
  try {
    enc = await encryptNote(text, password);
  } catch (e) {
    throw friendly(e);
  }
  const data = await request(fetchFn, `${origin}/api/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ciphertext: enc.ciphertext, iv: enc.iv, ttl: seconds, token: enc.token, salt: enc.salt }),
  });
  return { link: `${origin}/n/${data.id}#${enc.key}`, expiresAt: data.expiresAt };
}

/** Linki çözümler: { origin, id, key } */
export function parseLink(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    throw new CliError("That doesn't look like a birkez link.");
  }
  const m = url.pathname.match(/^\/n\/([A-Za-z0-9_-]{22})$/);
  if (!m) throw new CliError("That doesn't look like a birkez link (expected /n/<id>#<key>).");
  const key = url.hash.slice(1);
  if (!key) throw new CliError("The link is missing its key (the part after #). Copy the whole link.");
  return { origin: serverUrl(url.origin), id: m[1], key };
}

/**
 * Linkteki notu okur (ve sunucudan siler), çözülmüş metni döner.
 * `askPassword` parola gerekiyorsa çağrılır; parola zaten verildiyse kullanılmaz.
 */
export async function readLink({ link, password = "", askPassword, fetch: fetchFn = fetch }) {
  const { origin, id, key } = parseLink(link);
  const info = await request(fetchFn, `${origin}/api/notes/${id}`, { method: "GET" });
  if (!info.exists) throw httpError(404);

  if (info.protected && !password) {
    if (!askPassword) throw friendly(new NoteError("PASSWORD_REQUIRED", ""));
    password = await askPassword();
  }
  let rawKey;
  try {
    rawKey = await deriveKey({ key, password, salt: info.salt });
  } catch (e) {
    throw friendly(e);
  }
  const note = await request(fetchFn, `${origin}/api/notes/${id}/read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: await authToken(rawKey) }),
  });
  try {
    return await decryptNote({ ciphertext: note.ciphertext, iv: note.iv, rawKey });
  } catch (e) {
    throw friendly(e);
  }
}

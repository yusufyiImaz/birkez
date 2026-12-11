// CLI testleri: CLI'ın istekleri ağ yerine doğrudan Worker'a gider (yerel, geçici D1).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { getPlatformProxy } from "wrangler";
import worker from "../src/worker.js";
import { createLink, readLink, parseLink } from "../cli/lib.js";
import { encryptNote } from "../public/crypto.js";

let proxy, env;
const SERVER = "https://birkez.test";
const randomIp = () => `10.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const fetchFn = (url, init = {}) =>
  worker.fetch(new Request(url, { ...init, headers: { "CF-Connecting-IP": randomIp(), ...init.headers } }), env);

before(async () => {
  proxy = await getPlatformProxy({ configPath: "wrangler.jsonc", persist: false });
  env = proxy.env;
  for (const file of readdirSync("migrations").sort()) {
    const sql = readFileSync(`migrations/${file}`, "utf8").replace(/--.*$/gm, "");
    for (const stmt of sql.split(";").map((s) => s.trim()).filter(Boolean)) {
      await env.DB.prepare(stmt).run();
    }
  }
});

after(async () => {
  await proxy?.dispose();
});

test("CLI not oluşturur, link bir kez okunur", async () => {
  const { link, expiresAt } = await createLink({ text: "DB_PASSWORD=çok-gizli\n", ttl: "1h", server: SERVER, fetch: fetchFn });
  assert.match(link, /^https:\/\/birkez\.test\/n\/[A-Za-z0-9_-]{22}#[A-Za-z0-9_-]{43}$/);
  assert.ok(expiresAt > Date.now() / 1000);
  assert.equal(await readLink({ link, fetch: fetchFn }), "DB_PASSWORD=çok-gizli\n");
  await assert.rejects(readLink({ link, fetch: fetchFn }), /already read/);
});

test("parolalı not: parola sorulur, yanlış parola notu yakmaz", async () => {
  const { link } = await createLink({ text: "iban", password: "kedi123", server: SERVER, fetch: fetchFn });
  await assert.rejects(readLink({ link, fetch: fetchFn }), /password protected/);
  await assert.rejects(readLink({ link, password: "yanlis", fetch: fetchFn }), /Wrong password\. 4 attempt/);
  let asked = 0;
  const text = await readLink({ link, fetch: fetchFn, askPassword: async () => (asked++, "kedi123") });
  assert.equal(text, "iban");
  assert.equal(asked, 1);
});

test("CLI ile tarayıcı aynı biçimi kullanır: tarayıcıda yazılan not CLI ile açılır", async () => {
  const enc = await encryptNote("tarayıcıdan");
  const res = await fetchFn(`${SERVER}/api/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ciphertext: enc.ciphertext, iv: enc.iv, ttl: 3600, token: enc.token, salt: null }),
  });
  const { id } = await res.json();
  assert.equal(await readLink({ link: `${SERVER}/n/${id}#${enc.key}`, fetch: fetchFn }), "tarayıcıdan");
});

test("hatalı girdiler anlaşılır hata verir", async () => {
  await assert.rejects(createLink({ text: "x", server: undefined, fetch: fetchFn }), /No server set/);
  await assert.rejects(createLink({ text: "x", server: "http://example.com", fetch: fetchFn }), /https/);
  await assert.rejects(createLink({ text: "x", ttl: "2d", server: SERVER, fetch: fetchFn }), /--ttl/);
  await assert.rejects(createLink({ text: "   ", server: SERVER, fetch: fetchFn }), /empty/);
  assert.throws(() => parseLink("https://birkez.test/n/abc"), /birkez link/);
  assert.throws(() => parseLink(`https://birkez.test/n/${"a".repeat(22)}`), /missing its key/);
  // localhost'ta http'ye izin var (yerel geliştirme / self-host denemesi)
  assert.equal(parseLink(`http://localhost:8787/n/${"a".repeat(22)}#k`).origin, "http://localhost:8787");
});

test("komut satırı: --help, --version, sunucusuz çalıştırma", () => {
  const run = (...args) => spawnSync(process.execPath, ["cli/birkez.js", ...args], { encoding: "utf8", env: { ...process.env, BIRKEZ_SERVER: "" } });
  assert.match(run("--help").stdout, /birkez read <link>/);
  assert.equal(run("--version").stdout.trim(), JSON.parse(readFileSync("package.json", "utf8")).version);
  const r = run("gizli");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /No server set/);
  const bad = run("--nope");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /birkez: Unknown option/);
});

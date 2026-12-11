<h1 align="center">birkez</h1>

<p align="center">
  <b>Share secrets that self-destruct after one read.</b><br>
  End-to-end encrypted, from your browser or your terminal. The server never sees what you wrote.
</p>

<p align="center">
  <a href="https://github.com/yusufiyilmaz/birkez/actions/workflows/tests.yml"><img src="https://github.com/yusufiyilmaz/birkez/actions/workflows/tests.yml/badge.svg" alt="tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/runtime%20deps-0-brightgreen" alt="zero runtime dependencies">
</p>

<p align="center"><b>English</b> | <a href="README.tr.md">Türkçe</a></p>

<p align="center">
  <img src="docs/demo-cli.gif" width="820" alt="cat .env | birkez prints a one-time link; reading it once works, the second read fails">
</p>

```bash
cat .env | npx github:yusufyiImaz/birkez
# → https://…/n/Xk3p9Qa2…#key   (send this, it works once)
```

Stop pasting passwords, API keys and IBANs into Slack, WhatsApp or e-mail where they stay forever. Send a link instead: it can be opened **once**, then the note is gone. *("birkez" means "once" in Turkish.)*

## Why birkez

- 🔑 **The key never leaves your device.** It lives after the `#` in the link, which browsers never send to the server. A stolen database is just ciphertext.
- 💥 **Read once, really.** The note is read and deleted in a single query. Two people opening it at the same moment? Only one gets it.
- 🤖 **Link previews can't burn it.** WhatsApp, Slack and Telegram bots fetch links to build previews. birkez only hands the note out after a button press.
- 🔒 **Optional password, brute-force safe.** Wrong passwords don't burn the note; 5 wrong tries delete it.
- 📏 **Length is hidden.** `yes` and a 200-character private key look the same size to the server.
- 🧾 **Small enough to audit over coffee.** The whole crypto is [one 150-line file](public/crypto.js), shared by the browser and the CLI. No build step, no third-party code in the browser, zero runtime dependencies.
- ☁️ **Runs anywhere.** Free on Cloudflare's free tier with one click, or on your own server with Docker.

## Use it

### From the terminal

```bash
export BIRKEZ_SERVER=https://your-birkez.example     # your instance (see Deploy below)

npx github:yusufyiImaz/birkez "wifi password: hunter2"     # note as an argument
cat id_rsa | npx github:yusufyiImaz/birkez --ttl 1h        # or from stdin, expires in 1 hour
npx github:yusufyiImaz/birkez -p "the vault code"          # ask for an extra password
npx github:yusufyiImaz/birkez read https://your-birkez.example/n/…#…    # open a note
```

> **birkez is not on npm yet.** Don't run plain `npx birkez`: that name is unclaimed, so it could run someone else's code.

The link goes to stdout and everything else to stderr, so piping the output to `pbcopy` copies just the link. Links made in the terminal open in the browser and vice versa. For scripts, set `BIRKEZ_PASSWORD` instead of using the prompt.

### From the browser

<p align="center">
  <img src="docs/demo-web.gif" width="640" alt="Writing a note in the web app, getting a link, opening it once, and seeing it gone on the second visit">
</p>

The web interface is in Turkish for now; English is on the [roadmap](#roadmap).

## Deploy your own

### Cloudflare (free, one click)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yusufiyilmaz/birkez)

Or from a clone:

```bash
npm install
npx wrangler login
npm run deploy        # creates the D1 database on first run, then applies the schema
```

birkez fits comfortably inside the Workers and D1 free tiers.

### Docker (self-hosted)

```bash
docker build -t birkez .
docker run -d -p 8787:8787 -v birkez-data:/data birkez     # http://localhost:8787
```

For a real server, use [`docker-compose.yml`](docker-compose.yml): it puts [Caddy](https://caddyserver.com) in front for automatic HTTPS. Set your domain in the file, then run `docker compose up -d`. **HTTPS is required**: browsers only allow the Web Crypto API on secure origins (and on `localhost`).

The image runs the same Worker code on [workerd](https://github.com/cloudflare/workerd), Cloudflare's open-source runtime, with a local SQLite database in `/data`. It's meant for personal and team use. Behind a reverse proxy all requests may appear to come from the proxy, so the per-IP rate limits become shared limits.

## How it works

```mermaid
sequenceDiagram
    participant S as Sender (browser or CLI)
    participant W as Server (Cloudflare Worker + D1)
    participant R as Recipient (browser or CLI)
    S->>S: random 256-bit key, AES-256-GCM encrypt
    S->>W: ciphertext + iv + read token hash (never the key)
    W-->>S: note id
    Note over S: link = /n/{id}#{key}<br/>the part after # never leaves the device
    S-->>R: link sent via WhatsApp, e-mail...
    R->>W: GET /api/notes/{id} (does it exist? password?)
    R->>W: POST /read with read token (after "Show note")
    W->>W: DELETE ... RETURNING (read and delete in one query)
    W-->>R: ciphertext
    R->>R: decrypt with the key from the link
```

1. You write a note. Your browser (or the CLI) generates a random key and encrypts the note **on your device** (AES-256-GCM).
2. Only the encrypted note reaches the server. You get a link like `https://birkez.example.workers.dev/n/Xk3p9Qa2…#key`.
3. When the recipient clicks "Show note", the encrypted note is fetched from the server and **deleted in the same operation**. The browser decrypts it with the key from the link.

## Security model

- **The server cannot read notes.** The key lives in the part of the link after `#`, which browsers never send to the server. A stolen database contains only ciphertext.
- **Read-once guarantee.** A note is deleted in the same query that reads it (`DELETE ... RETURNING`); even if several people open the link at the same moment, only one of them sees it.
- **Safe from link-preview bots.** When WhatsApp or Telegram fetches the link to build a preview, the note is not burned; it is fetched only after the "Show note" button is pressed, with a `POST` request.
- **Optional extra password.** The real key is the link key XOR a PBKDF2-SHA256 (600,000 rounds) hash of the password, so a leaked link alone cannot open the note. The password never leaves the browser.
- **Wrong passwords don't burn the note.** The browser proves it holds the right key with a read token derived from it; the server stores only the token's SHA-256 and hands the note out only for a matching token. After 5 wrong attempts the note is deleted. Someone who knows only the note id (without the `#` key) cannot burn it either.
- **Note length is hidden.** Notes are padded to fixed sizes (256 B, 1 KB, 4 KB, 16 KB, 40 KB) before encryption, so "yes" and a long IBAN look the same to the server.
- **Rate limiting.** Each IP can create 10 notes and make 30 read attempts per minute, which stops scripted spam and token guessing.
- **Expiry.** Unread notes are deleted when the chosen time (1 hour / 1 day / 7 days) runs out; an hourly job cleans them up.
- **Hardened pages.** Strict Content Security Policy (only the site's own scripts, no inline code), `Referrer-Policy: no-referrer`, no third-party scripts or fonts. The key is removed from the address bar and browser history as soon as the read page loads.

## Known limitations

Being honest about what this design can't protect against:

- **You have to trust the code the server sends.** Like every browser-based end-to-end encryption tool, if the server itself were compromised, an attacker could serve modified JavaScript that leaks keys. The code is open source so it can be audited, but the browser can't verify it on its own. (The CLI doesn't have this problem: its code is on your machine.)
- **Whoever has the full link can read the note.** If the link (and password, if any) leaks before the recipient opens it, someone else can read it first. The recipient will then see "this note no longer exists", which at least reveals that it was read.
- **Metadata is visible to the server:** IP addresses, timing, and the size bucket of the note.
- **The recipient can still copy the note.** Read-once means it's deleted from the server, not that the recipient can't take a screenshot.

## Tech stack

- **Browser:** plain HTML/CSS/JS, Web Crypto API (AES-256-GCM, PBKDF2, SHA-256), no build step, no third-party code
- **CLI:** Node.js 22+, no dependencies; reuses the browser's `crypto.js`
- **Server:** Cloudflare Workers + D1 (SQLite), Workers Rate Limiting, hourly cron for expired notes
- **Self-hosting:** Docker image running the same Worker on workerd
- **Tests:** Node's built-in test runner. Unit, server and CLI tests run against a real local D1 database; browser tests drive headless Chrome/Edge via the DevTools Protocol with no extra dependencies; the Docker image is built and smoke-tested with the CLI. All of it runs on every push in GitHub Actions.

## Project structure

```
public/            static pages served to the browser
  crypto.js        encryption, padding, password and read token (shared with CLI and tests)
  app.js           write page
  read.js          read page
  _headers         security headers (CSP etc.)
src/
  worker.js        API: create, check, read-and-delete; rate limiting; cleanup cron
  limits.js        constants
cli/               command line tool
migrations/        D1 database schema
docker/            container entrypoint (Dockerfile and docker-compose.yml are in the root)
test/              unit + server + CLI tests  (npm test)
e2e/               browser tests, screenshots (npm run test:e2e, npm run screenshots)
```

## Run locally

Requires Node.js 22+.

```bash
npm install
npm run db:local     # create the local database tables (once)
npm run dev          # http://localhost:8791
npm test             # unit + server + CLI tests
npm run test:e2e     # browser tests (needs Chrome or Edge)
```

## Roadmap

- [x] Encryption / decryption in the browser
- [x] Server (Cloudflare Workers + D1 database)
- [x] Read page with the "Show note" step
- [x] Expiry and optional extra password
- [x] Length padding and rate limiting
- [x] Unit, server and browser tests in CI
- [x] CLI
- [x] Docker image and one-click Cloudflare deploy
- [ ] Public instance
- [ ] English web interface
- [ ] Read receipt and cancel link for the sender

## Security

Found a vulnerability? Please see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

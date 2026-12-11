#!/usr/bin/env node
// birkez komut satırı aracı. Örnekler için: birkez --help
import { parseArgs } from "node:util";
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { createLink, readLink, CliError, TTLS } from "./lib.js";

const HELP = `birkez: end-to-end encrypted notes that can be read only once

Usage
  birkez "the secret"                 create a note, print the link
  cat .env | birkez                   read the note from stdin
  birkez read <link>                  open a note (it is deleted after reading)

Options
  -t, --ttl <1h|1d|7d>   expire unread notes after this long (default: 1d)
  -p, --password         ask for an extra password (recipient needs link + password)
  -s, --server <url>     birkez server to use (default: $BIRKEZ_SERVER)
  -h, --help             show this help
  -v, --version          show version

Environment
  BIRKEZ_SERVER          default server, e.g. https://birkez.example.com
  BIRKEZ_PASSWORD        password to use instead of prompting (for scripts)

The note is encrypted on this machine. Only the ciphertext is sent; the key stays
in the part of the link after #, which never reaches the server.`;

function askHidden(question) {
  if (!process.stdin.isTTY) {
    return Promise.reject(new CliError("Can't prompt for a password here (stdin is not a terminal). Set BIRKEZ_PASSWORD instead."));
  }
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    let prompted = false;
    // Yazılan parolayı ekrana basma: sadece soruyu göster
    rl._writeToOutput = (s) => {
      if (!prompted) {
        process.stderr.write(s);
        prompted = true;
      }
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stderr.write("\n");
      resolve(answer);
    });
  });
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  // `echo secret | birkez` sonundaki tek satır sonunu nota katmasın
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ttl: { type: "string", short: "t", default: "1d" },
      password: { type: "boolean", short: "p", default: false },
      server: { type: "string", short: "s" },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });

  if (values.help) return console.log(HELP);
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    return console.log(pkg.version);
  }
  const envPassword = process.env.BIRKEZ_PASSWORD || "";

  if (positionals[0] === "read") {
    if (!positionals[1]) throw new CliError("Usage: birkez read <link>");
    const text = await readLink({
      link: positionals[1],
      password: envPassword,
      askPassword: () => askHidden("Password: "),
    });
    process.stdout.write(text.endsWith("\n") ? text : text + "\n");
    return;
  }

  let text;
  if (positionals.length) text = positionals.join(" ");
  else if (!process.stdin.isTTY) text = await readStdin();
  else return console.log(HELP);

  if (!TTLS[values.ttl]) throw new CliError(`--ttl must be one of: ${Object.keys(TTLS).join(", ")}`);
  let password = "";
  if (values.password) {
    password = envPassword || (await askHidden("Password: "));
    if (!password) throw new CliError("Password is empty.");
  }

  const { link } = await createLink({
    text,
    ttl: values.ttl,
    password,
    server: values.server || process.env.BIRKEZ_SERVER,
  });
  // Link stdout'a, bilgi stderr'e: `birkez secret | pbcopy` sadece linki kopyalar
  console.log(link);
  const when = { "1h": "1 hour", "1d": "24 hours", "7d": "7 days" }[values.ttl];
  process.stderr.write(`One-time link. Expires in ${when} if unread.${password ? " Send the password separately." : ""}\n`);
}

main().catch((e) => {
  if (e instanceof CliError || e?.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION" || e?.code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE") {
    process.stderr.write(`birkez: ${e.message}\n`);
    process.exit(1);
  }
  throw e;
});

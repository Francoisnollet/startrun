// Tests de startrun : node test/run.js
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), assert = require("assert");
const http = require("http");
const { execFileSync, spawn } = require("child_process");
const CLI = path.join(__dirname, "..", "cli.js");
const { decide } = require("../guard.cjs");
let n = 0;
const t = (nom, f) => { f(); n++; console.log("✓ " + nom); };
const projet = (prep) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "startrun-"));
  execFileSync("git", ["init", "-q", d]);
  if (prep) prep(d);
  return d;
};
const run = (d, ...a) => execFileSync(process.execPath, [CLI, "--path", d, ...a], { encoding: "utf8", env: { ...process.env, STARTRUN_PLATFORM: "darwin" } });
const runWin = (d, ...a) => execFileSync(process.execPath, [CLI, "--path", d, ...a], { encoding: "utf8", env: { ...process.env, STARTRUN_PLATFORM: "win32" } });
const settings = (d) => JSON.parse(fs.readFileSync(path.join(d, ".claude", "settings.local.json"), "utf8"));
const md = (d) => fs.readFileSync(path.join(d, "CLAUDE.md"), "utf8");

// ---------- Le garde ----------
const G = { secrets: "deny", push: "ask", commit: "deny", suppr: "ask", outils: "ask" };
const d = (c, g = G) => (decide(c, g) || ["-"])[0];
t("garde : lectures de .env bloquées, sous toutes leurs formes", () => {
  for (const c of ["cat .env", "cat ./.env.local", "type .env", "Get-Content .env.production", "head -n 3 app/.env", "cp .env.example .env", "cat certs/server.key", "grep KEY .env"]) assert.strictEqual(d(c), "deny", c);
});
t("garde : ce qui ne touche pas aux secrets passe", () => {
  for (const c of ["cat .env.example", "grep -r process.env src/", "npm run dev", "ls -la", "git status", "git rm --cached .env", "echo .env >> .gitignore", "git check-ignore .env", "node -e \"console.log(import.meta.env)\""]) assert.strictEqual(d(c), "-", c);
});
t("garde : push et suppressions demandent, même déguisés", () => {
  for (const c of ["git push", "git -C . push origin main", "cd app && git push", "rm -rf dist", "Remove-Item build -Recurse", "git clean -fd", "npm i -D vitest", "pip install requests"]) assert.strictEqual(d(c), "ask", c);
  assert.strictEqual(d("git commit -m x"), "deny");
  assert.strictEqual(d("npm install"), "-");
  assert.strictEqual(d("git rm --cached x"), "-");
});
t("garde : effacer du travail, vraie base, installations sur l'ordinateur", () => {
  const g = { suppr: "ask", bdd: "deny", global: "ask" };
  for (const c of ["git reset --hard", "git checkout -- .", "git restore src/a.js", "git push --force", "git stash drop"]) assert.strictEqual(d(c, g), "ask", c);
  for (const c of ["git checkout main", "git restore --staged a.js", "git status"]) assert.strictEqual(d(c, g), "-", c);
  for (const c of ["supabase db push", "npx supabase db reset", "npx prisma migrate reset", "psql $DATABASE_URL", "echo 'DROP TABLE users;' | psql"]) assert.strictEqual(d(c, g), "deny", c);
  for (const c of ["npm install -g vercel", "brew install jq", "winget install Git.Git"]) assert.strictEqual(d(c, g), "ask", c);
  assert.strictEqual(d("npm install zod", g), "-");
});
t("garde : mise en ligne du site traitée comme un envoi sur GitHub", () => {
  const g = { push: "ask" };
  for (const c of ["vercel --prod", "npx vercel deploy", "vercel", "netlify deploy --prod", "firebase deploy", "fly deploy"]) assert.strictEqual(d(c, g), "ask", c);
  for (const c of ["vercel env pull", "vercel dev", "vercel link"]) assert.strictEqual(d(c, g), "-", c);
});
t("garde : Claude ne peut pas toucher aux règles de startrun", () => {
  const g = { socle: "deny" };
  for (const c of ["echo {} > .claude/settings.local.json", "sed -i s/a/b/ .claude/startrun/etat.json", "npx startrun@latest --retirer", "npx startrun --profil autonome"]) assert.strictEqual(d(c, g), "deny", c);
  assert.strictEqual(d("npm run dev", g), "-");
});
t("garde : rien à surveiller, rien de bloqué", () => { assert.strictEqual(d("cat .env", {}), "-"); assert.strictEqual(d("git push", {}), "-"); });
t("garde : appel réel par Claude Code (stdin JSON)", () => {
  const p = projet();
  run(p, "--profil", "prudent");
  const g = path.join(p, ".claude", "startrun", "guard.cjs");
  const call = (cmd) => execFileSync(process.execPath, [g], { input: JSON.stringify({ tool_name: "Bash", tool_input: { command: cmd } }), encoding: "utf8" });
  assert.strictEqual(JSON.parse(call("cat .env")).hookSpecificOutput.permissionDecision, "deny");
  assert.strictEqual(JSON.parse(call("git push")).hookSpecificOutput.permissionDecision, "deny");
  assert.strictEqual(call("npm run dev"), "");
  assert.strictEqual(execFileSync(process.execPath, [g], { input: "pas du json", encoding: "utf8" }), "");
});

// ---------- Les fichiers ----------
t("respecte les réglages existants et CLAUDE.md", () => {
  const p = projet((x) => {
    fs.mkdirSync(path.join(x, ".claude"));
    fs.writeFileSync(path.join(x, ".claude", "settings.local.json"), JSON.stringify({ model: "sonnet", permissions: { allow: ["Bash(npm run test *)"], defaultMode: "acceptEdits" }, hooks: { PreToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "echo moi" }] }] } }));
    fs.writeFileSync(path.join(x, "CLAUDE.md"), "# Mon projet\n\nMes notes.\n");
  });
  run(p, "--profil", "equilibre");
  const s = settings(p);
  assert.strictEqual(s.model, "sonnet");
  assert.ok(s.permissions.allow.includes("Bash(npm run test *)"));
  assert.ok(s.permissions.deny.includes("Read(.env)"));
  assert.strictEqual(s.permissions.defaultMode, "default");
  assert.ok(s.permissions.deny.includes("Edit(.claude/settings.local.json)"));
  assert.ok(s.permissions.ask.includes("Bash(supabase db push *)"));
  assert.ok(md(p).includes("vérifie que ça marche"));
  assert.strictEqual(s.hooks.PreToolUse.length, 2);
  assert.ok(md(p).startsWith("# Mon projet\n\nMes notes.\n"));
  assert.ok(md(p).includes("## Règles de travail (startrun)"));
  assert.ok(fs.readFileSync(path.join(p, ".gitignore"), "utf8").includes(".claude/settings.local.json"));
  assert.ok(fs.readdirSync(path.join(p, ".claude", "startrun", "copies")).length === 1);
});
t("relancer ne crée pas de doublons, et changer de profil retire les anciennes règles", () => {
  const p = projet();
  run(p, "--profil", "equilibre"); run(p, "--profil", "equilibre");
  let s = settings(p);
  assert.strictEqual(s.permissions.deny.filter((r) => r === "Read(.env)").length, 1);
  assert.strictEqual(s.hooks.PreToolUse.length, 1);
  assert.strictEqual((md(p).match(/startrun:debut/g) || []).length, 1);
  assert.strictEqual((fs.readFileSync(path.join(p, ".gitignore"), "utf8").match(/settings\.local/g) || []).length, 1);
  run(p, "--profil", "prudent");
  s = settings(p);
  assert.ok(!(s.permissions.allow || []).includes("Bash(git commit *)"));
  assert.ok(s.permissions.deny.includes("Bash(git push *)"));
  assert.ok(!(s.permissions.ask || []).includes("Bash(git push *)"));
  assert.strictEqual(s.permissions.defaultMode, "plan");
});
t("--retirer remet le projet comme avant", () => {
  const avant = { model: "sonnet", permissions: { allow: ["Bash(ls *)"], defaultMode: "acceptEdits" } };
  const p = projet((x) => {
    fs.mkdirSync(path.join(x, ".claude"));
    fs.writeFileSync(path.join(x, ".claude", "settings.local.json"), JSON.stringify(avant));
    fs.writeFileSync(path.join(x, "CLAUDE.md"), "# Mon projet\n");
  });
  run(p, "--profil", "autonome"); run(p, "--profil", "prudent");
  run(p, "--retirer");
  assert.deepStrictEqual(settings(p), avant);
  assert.strictEqual(md(p).trim(), "# Mon projet");
  assert.ok(!fs.existsSync(path.join(p, ".claude", "startrun", "guard.cjs")));
});
t("un fichier de réglages abîmé n'est jamais écrasé", () => {
  const p = projet((x) => { fs.mkdirSync(path.join(x, ".claude")); fs.writeFileSync(path.join(x, ".claude", "settings.local.json"), "{ abîmé"); });
  let err = null;
  try { run(p, "--profil", "prudent"); } catch (e) { err = e; }
  assert.ok(err);
  assert.strictEqual(fs.readFileSync(path.join(p, ".claude", "settings.local.json"), "utf8"), "{ abîmé");
  assert.ok(!fs.existsSync(path.join(p, "CLAUDE.md")));
});
t("hors dépôt git : pas de .gitignore créé", () => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), "startrun-nogit-"));
  run(p, "--profil", "equilibre");
  assert.ok(!fs.existsSync(path.join(p, ".gitignore")));
  assert.ok(settings(p).permissions.deny.includes("Read(.env)"));
});
t("protection renforcée : activée et verrouillée sur Mac/Linux", () => {
  const p = projet();
  run(p, "--profil", "equilibre");
  assert.deepStrictEqual(settings(p).sandbox, {
    enabled: true, allowUnsandboxedCommands: false, autoAllowBashIfSandboxed: false, failIfUnavailable: true,
    filesystem: {
      denyRead: ["**/.env", "**/.env.*", "**/*.pem", "**/*.key"],
      denyWrite: ["**/.env", "**/.env.*", "**/*.pem", "**/*.key"],
    },
  });
  run(p, "--profil", "autonome");
  assert.strictEqual(settings(p).sandbox, undefined);
});
t("protection renforcée : jamais écrite sous Windows, et le profil reste reconnu", () => {
  const p = projet();
  const out = runWin(p, "--profil", "prudent");
  assert.strictEqual(settings(p).sandbox, undefined);
  assert.ok(out.includes("profil Prudent"));
});
t("protection renforcée : les réglages sandbox de l'utilisateur sont gardés et restaurés", () => {
  const avant = { sandbox: { enabled: false, network: { allowedDomains: ["registry.npmjs.org"] } } };
  const p = projet((x) => { fs.mkdirSync(path.join(x, ".claude")); fs.writeFileSync(path.join(x, ".claude", "settings.local.json"), JSON.stringify(avant)); });
  run(p, "--profil", "prudent");
  const s = settings(p).sandbox;
  assert.strictEqual(s.enabled, true);
  assert.deepStrictEqual(s.network, { allowedDomains: ["registry.npmjs.org"] });
  run(p, "--retirer");
  assert.deepStrictEqual(settings(p), avant);
});
t("protection renforcée : les chemins interdits de l'utilisateur sont gardés, sans doublon, et restaurés", () => {
  const avant = { sandbox: { filesystem: { denyRead: ["~/.aws", "**/.env"], allowWrite: ["/tmp/build"] } } };
  const p = projet((x) => { fs.mkdirSync(path.join(x, ".claude")); fs.writeFileSync(path.join(x, ".claude", "settings.local.json"), JSON.stringify(avant)); });
  run(p, "--profil", "equilibre");
  const f = settings(p).sandbox.filesystem;
  assert.deepStrictEqual(f.denyRead, ["~/.aws", "**/.env", "**/.env.*", "**/*.pem", "**/*.key"]);
  assert.deepStrictEqual(f.allowWrite, ["/tmp/build"]);
  run(p, "--profil", "prudent");
  assert.deepStrictEqual(settings(p).sandbox.filesystem.denyRead, ["~/.aws", "**/.env", "**/.env.*", "**/*.pem", "**/*.key"]);
  run(p, "--retirer");
  assert.deepStrictEqual(settings(p), avant);
});
t("protection renforcée : un réglage ajouté par l'utilisateur après startrun n'est jamais effacé", () => {
  const p = projet();
  run(p, "--profil", "equilibre");
  const f = path.join(p, ".claude", "settings.local.json");
  const s = settings(p);
  s.sandbox.filesystem.denyRead.push("secrets/**");
  s.sandbox.network = { allowedDomains: ["example.com"] };
  fs.writeFileSync(f, JSON.stringify(s, null, 2));
  run(p, "--profil", "prudent");
  assert.ok(settings(p).sandbox.filesystem.denyRead.includes("secrets/**"));
  assert.deepStrictEqual(settings(p).sandbox.network, { allowedDomains: ["example.com"] });
  run(p, "--retirer");
  assert.deepStrictEqual(settings(p).sandbox, { filesystem: { denyRead: ["secrets/**"] }, network: { allowedDomains: ["example.com"] } });
});
t("conseil clés de test présent dans les consignes", () => {
  const p = projet();
  run(p, "--profil", "equilibre");
  assert.ok(md(p).includes("clés de test"));
});

// ---------- La page locale ----------
const get = (port, host) => new Promise((ok, ko) => http.get({ host: "127.0.0.1", port, path: "/", headers: { host } }, (r) => { r.resume(); ok(r.statusCode); }).on("error", ko));
(async () => {
  const srv = spawn(process.execPath, [CLI, "--path", projet(), "--no-open"], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const port = await new Promise((ok, ko) => {
      let out = "";
      srv.stdout.on("data", (c) => { out += c; const m = out.match(/127\.0\.0\.1:(\d+)\//); if (m) ok(Number(m[1])); });
      srv.on("exit", () => ko(new Error("le serveur s'est arrêté avant de démarrer")));
    });
    assert.strictEqual(await get(port, `127.0.0.1:${port}`), 200);
    assert.strictEqual(await get(port, `localhost:${port}`), 200);
    for (const h of [`piege.example:${port}`, "127.0.0.1", `127.0.0.1.piege.example:${port}`]) assert.strictEqual(await get(port, h), 403, h);
    n++; console.log("✓ page locale : refusée si l'adresse demandée n'est pas 127.0.0.1 ou localhost (DNS rebinding)");
  } finally { srv.kill(); }
  console.log(`\n${n} tests réussis`);
})().catch((e) => { console.error(e); process.exit(1); });

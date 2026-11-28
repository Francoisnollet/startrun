#!/usr/bin/env node
// startrun · garde : appelé par Claude Code avant chaque commande de terminal (hook PreToolUse).
// Il lit les règles choisies dans la page startrun (etat.json, à côté de ce fichier)
// et bloque, ou fait demander, les commandes qui contourneraient ces règles
// (par exemple « cat .env » alors que la lecture des fichiers .env est interdite).
// En cas de problème (fichier illisible, entrée inattendue), il ne bloque rien : silence = fonctionnement normal.
"use strict";
const fs = require("fs"), path = require("path");

// Fichiers secrets : .env, .env.local, .env.production… mais pas .env.example / .sample / .template.
const ENV_TOKEN = /(?:^|[\s'"=<>|;&(),`\/\\])(\.env(?:\.[A-Za-z0-9_-]+)*)(?=$|[\s'"|;&)<>,`])/g;
const ENV_OK = /^\.env(\.[A-Za-z0-9_-]+)*\.(example|sample|template|dist|defaults)$/i;
const KEY_FILE = /(?:^|[\s'"=<>|;&(\/\\])[\w.-]*\.(pem|key)(?=$|[\s'"|;&)<>])/i;

// Une commande « mot » en début de sous-commande (après ; && || | ou une parenthèse).
const SEP = String.raw`(?:^|[;&|(\n]\s*|\$\(\s*|\b(?:sudo|command|exec|xargs|env)\s+)`;
const RULES = {
  push: new RegExp(SEP + String.raw`(?:git\b(?:\s+(?:-[Cc]\s+\S+|-c\s+\S+|--[\w-]+(?:=\S+)?))*\s+push\b|(?:npx\s+|bunx\s+|pnpm\s+dlx\s+)?(?:vercel(?:\s+deploy\b|\s+(?:\S+\s+)*--prod\b|\s*$|\s*[;&|])|netlify\s+deploy\b|firebase\s+deploy\b|fly(?:ctl)?\s+deploy\b|wrangler\s+(?:pages\s+)?deploy\b|railway\s+up\b))`, "i"),
  commit: new RegExp(SEP + String.raw`git\b(?:\s+(?:-[Cc]\s+\S+|-c\s+\S+|--[\w-]+(?:=\S+)?))*\s+commit\b`, "i"),
  suppr: new RegExp(SEP + String.raw`(?:rm|rmdir|unlink|shred|del|erase|rd|Remove-Item|ri)(?=\s|$)|` + SEP + String.raw`git\b(?:\s+\S+)*?\s+clean\b|` + SEP + String.raw`git\s+rm\b(?![^;&|\n]*--cached)|` + SEP + String.raw`git\s+(?:reset\s+(?:\S+\s+)*--hard|checkout\s+(?:\S+\s+)*(?:--\s|\.(?:\s|$))|restore\b(?![^;&|\n]*--staged)|push\b[^;&|\n]*\s(?:--force(?:-with-lease)?|-f)\b|stash\s+(?:drop|clear)\b)`, "i"),
  bdd: new RegExp(SEP + String.raw`(?:(?:npx\s+|bunx\s+|pnpm\s+(?:dlx\s+)?)?(?:supabase\s+(?:db\s+(?:push|reset)|migration\s+up)|prisma\s+(?:migrate\s+(?:reset|deploy)|db\s+push)|drizzle-kit\s+(?:push|migrate))|psql\b|mysql\b)|\b(?:DROP\s+(?:TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b`, "i"),
  global: new RegExp(SEP + String.raw`(?:(?:brew|winget|choco|scoop|apt|apt-get)\s+install\b|(?:npm|pnpm|yarn|bun)\s+(?:install|i|add)\s+(?:\S+\s+)*(?:-g|--global)\b|yarn\s+global\s+add\b)`, "i"),
  outils: new RegExp(SEP + String.raw`(?:(?:npm|cnpm)\s+(?:install|i|add|in)\s+(?:-[\w-]+\s+)*[^-\s]|(?:pnpm|yarn|bun)\s+add\b|pnpm\s+(?:install|i)\s+(?:-[\w-]+\s+)*[^-\s]|(?:pip3?|python3?\s+-m\s+pip)\s+install\b|uv\s+(?:add|pip\s+install)\b|poetry\s+add\b|composer\s+require\b|cargo\s+add\b|gem\s+install\b|go\s+get\b)`, "i"),
};
const WHY = {
  secrets: "startrun : cette commande touche un fichier de codes secrets (.env, clé .pem/.key). Le propriétaire du projet a décidé que Claude ne les ouvre pas et ne les modifie pas. Ne cherche pas à contourner : dis-lui ce dont tu as besoin (par exemple le nom d'une variable), c'est lui qui s'en occupe.",
  push: "startrun : envoyer le code sur GitHub ou mettre le site en ligne est réservé au propriétaire du projet.",
  commit: "startrun : les sauvegardes (commits) sont faites par le propriétaire du projet. Dis-lui quand ce serait un bon moment pour en faire une.",
  suppr: "startrun : la suppression de fichiers est encadrée dans ce projet.",
  bdd: "startrun : les commandes qui touchent la vraie base de données sont réservées au propriétaire du projet. Donne-lui la commande et explique ce qu'elle change : c'est lui qui la lance.",
  outils: "startrun : ajouter un outil (paquet) au projet demande l'accord du propriétaire. Dis-lui lequel, à quoi il sert et s'il est connu.",
};
const ASKWHY = {
  push: "startrun : Claude veut envoyer ton code sur GitHub ou mettre ton site en ligne. Vérifie que c'est bien ce que tu veux.",
  commit: "startrun : Claude veut faire une sauvegarde (commit) de ton projet.",
  suppr: "startrun : Claude veut supprimer quelque chose ou annuler des modifications. Ça ne passe pas par la corbeille.",
  global: "startrun : Claude veut installer un outil sur tout ton ordinateur, pas seulement dans ce projet.",
  bdd: "startrun : Claude veut lancer une commande qui touche ta vraie base de données. Vérifie ce qu'elle change avant d'accepter.",
  outils: "startrun : Claude veut ajouter un outil (paquet) à ton projet ou à ton ordinateur.",
};

function decide(command, garde) {
  if (!command || !garde) return null;
  const cmd = String(command);
  if (garde.secrets === "deny") {
    for (const part of cmd.split(/&&|\|\||[;|\n]/)) {
      // Ces commandes citent le nom du fichier sans l'ouvrir : on les laisse passer
      // (retirer .env du suivi de git, l'ajouter au .gitignore, vérifier qu'il est ignoré).
      if (/^\s*git\s+(rm\s+(-r\s+)?--cached|check-ignore|ls-files|status)\b/i.test(part)) continue;
      if (/^\s*(echo|printf)\b[^>]*>>?\s*["']?\.gitignore["']?\s*$/i.test(part) || /^\s*Add-Content\s+(-Path\s+)?["']?\.gitignore\b/i.test(part)) continue;
      for (const m of part.matchAll(ENV_TOKEN)) if (!ENV_OK.test(m[1])) return ["deny", WHY.secrets];
      if (KEY_FILE.test(part)) return ["deny", WHY.secrets];
    }
  }
  if (garde.socle === "deny" && (/\.claude[\\/](?:settings\.local\.json|startrun\b)/i.test(cmd) || /\bstartrun(?:@\S+)?\b[^;&|\n]*--(?:retirer|profil|path)\b/i.test(cmd)))
    return ["deny", "startrun : les règles de ce projet ne peuvent être changées que par son propriétaire (avec startrun). Ne cherche pas à les modifier ou à les contourner."];
  let ask = null;
  for (const k of ["push", "commit", "suppr", "bdd", "global", "outils"]) {
    if (!garde[k] || !RULES[k].test(cmd)) continue;
    if (garde[k] === "deny") return ["deny", WHY[k] + " Ne cherche pas à contourner : explique ce que tu voulais faire."];
    if (garde[k] === "ask" && !ask) ask = ["ask", ASKWHY[k]];
  }
  return ask;
}

if (require.main === module) {
  let input = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => { input += c; });
  process.stdin.on("end", () => {
    try {
      const data = JSON.parse(input || "{}");
      const etat = JSON.parse(fs.readFileSync(path.join(__dirname, "etat.json"), "utf8"));
      const d = decide(data.tool_input && data.tool_input.command, etat.garde);
      if (d) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: d[0], permissionDecisionReason: d[1] } }));
    } catch { /* en cas de doute, on laisse Claude Code faire comme d'habitude */ }
    process.exit(0);
  });
} else module.exports = { decide };

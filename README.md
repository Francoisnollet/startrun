# startrun

**Avant de travailler avec Claude Code : choisis ce qu'il a le droit de faire. Une commande, 100 % local.**

> **In English:** startrun opens a plain-language page where you choose what Claude Code may do in your project: read your `.env` files, push to GitHub, commit, delete files, install packages, browse the web, leave the project folder. It writes real permission rules (and a small guard hook) into `.claude/settings.local.json`, which Claude Code applies immediately, plus matching instructions in `CLAUDE.md`. Nothing is sent anywhere. Requires Node 18+ and a recent Claude Code. The page and this README are in French for now.

![La page startrun : un profil de départ, puis chaque réglage expliqué simplement](docs/reglages.png)

## Pourquoi

Écrire « ne lis pas mon .env » dans un `CLAUDE.md`, c'est une consigne : Claude la suit en général, mais rien ne l'y oblige. Claude Code sait pourtant **bloquer pour de vrai** certaines actions. Mais il faut savoir écrire ses fichiers de réglages, et la plupart des gens ne savent même pas que ça existe.

startrun fait le pont : tu réponds à quelques questions en langage simple, il écrit les réglages à ta place.

## Comment l'utiliser

Dans Claude Code, à la racine de ton projet, tape :

```
! npx startrun@latest
```

(Le `!` lance la commande depuis Claude Code. Tu peux aussi la lancer dans un terminal ouvert dans le dossier du projet.)

Une page s'ouvre dans ton navigateur :

1. **Choisis un point de départ** : Prudent, Équilibré ou Autonome.
2. **Ajuste chaque réglage** si tu veux. Chacun est expliqué sans jargon.
3. **Regarde ce qui va changer**, fichier par fichier. Rien n'est encore écrit.
4. **Applique.** C'est actif tout de suite, sans redémarrer Claude Code.

Puis vérifie par toi-même : demande à Claude de lire ton `.env`. Il va refuser.

Il faut que **Node.js** soit installé sur ton ordinateur (version 18 ou plus récente) : c'est lui qui fait tourner `npx`. Tu le télécharges sur [nodejs.org](https://nodejs.org).

## Les réglages

Chaque réglage porte un badge :
- **🔒 Bloqué pour de vrai** : Claude Code empêche l'action, même si Claude « oublie ».
- **💬 Demandé à Claude** : c'est écrit dans ses consignes (`CLAUDE.md`). Il les suit en général, mais sans garantie.

| | Réglage | Choix possibles |
|---|---|---|
| 🔒 | Tes mots de passe et codes secrets (`.env`, clés) | Jamais · Oui |
| 🔒 | Les sauvegardes (commits) | Oui, et il en propose · Il demande · Non |
| 🔒 | Mettre ton code ou ton site en ligne (GitHub, Vercel, Netlify…) | Il demande · Non · Oui |
| 🔒 | Avant de modifier ton projet | Plan puis feu vert · Fichier par fichier · Librement |
| 🔒 | Supprimer des fichiers ou effacer ton travail | Il demande · Jamais (il te dit quoi supprimer, tu le fais toi-même) |
| 🔒 | Ta vraie base de données | Il demande · Jamais (il te donne la commande, tu la lances) |
| 🔒 | Ajouter des outils (paquets) | Il demande · Oui (au projet ; pour tout l'ordinateur, il demande toujours) |
| 🔒 | Aller sur internet | Il demande · Oui |
| 🔒 | Rester dans le dossier du projet | Oui · Non |
| 🔒 | Protection renforcée par ton ordinateur (Mac, Linux, WSL2) | Oui · Non |
| 💬 | Expliquer avec des mots simples | Oui · Non |

Les trois profils :

| | Prudent | Équilibré | Autonome |
|---|---|---|---|
| Codes secrets | Jamais | Jamais | Jamais |
| Sauvegardes | Il demande | Oui | Oui |
| Mettre en ligne | C'est moi | Il demande | Il demande |
| Modifier | Plan + feu vert | Fichier par fichier | Librement |
| Supprimer ou effacer | Il demande | Il demande | Il demande |
| Vraie base de données | Il demande | Il demande | Il demande |
| Ajouter des outils | Il demande | Il demande | Librement |
| Internet | Il demande | Librement | Librement |
| Rester dans le projet | Oui | Oui | Oui |
| Protection renforcée | Oui | Oui | Non |
| Mots simples | Oui | Oui | Non |

## Ce que startrun écrit

- **`.claude/settings.local.json`** : les règles de permission, le mode de travail et un petit garde. C'est le fichier de réglages *personnels* de Claude Code pour ce projet. Tes propres réglages restent en place : startrun ajoute les siens et ne retire que ceux qu'il a posés.
- **`CLAUDE.md`** : les consignes, dans un bloc à part entre deux repères (dont une qui revient souvent chez les débutants : vérifier que ça marche avant de dire que c'est fini). Le reste du fichier n'est jamais touché.
- **`.gitignore`** (dans un dépôt git) : pour que tes réglages personnels ne partent pas sur GitHub.
- **`.claude/startrun/`** : le garde, tes choix (repris si tu relances startrun) et une copie de chaque fichier avant modification.

Si ton fichier de réglages est abîmé (JSON invalide), startrun s'arrête sans rien écrire.

### Le garde

Bloquer la lecture du `.env` ne suffit pas : Claude pourrait taper `cat .env` dans le terminal, et ça passerait. Le garde est un petit script (un *hook* de Claude Code) qui regarde chaque commande avant qu'elle parte et bloque celles qui contourneraient tes choix : `cat .env`, `type .env`, `git -C . push`, `rm -rf`… Il laisse passer ce qui ne fait que citer le fichier, comme `git rm --cached .env` ou l'ajout de `.env` au `.gitignore`.

Il surveille aussi les commandes qui effacent du travail pas encore sauvegardé (`git reset --hard`, `git push --force`…), celles qui touchent ta vraie base de données (`supabase db push`, `prisma migrate reset`, `DROP TABLE`…) et les installations sur tout l'ordinateur (`npm install -g`, `brew`, `winget`).

**Claude ne peut pas modifier ces règles lui-même** : startrun bloque toute modification de `.claude/settings.local.json` et de `.claude/startrun/` par Claude. Toi seul peux les changer, en relançant startrun.

## Bon à savoir

- **Les blocages sont actifs tout de suite** : Claude Code recharge ses réglages dès qu'ils changent.
- **Le mode de travail** (plan, fichier par fichier, librement) s'applique à partir de ta prochaine session. Pour la session en cours : `Maj+Tab` dans Claude Code.
- **Les consignes** sont lues par Claude au début de chaque session. Si tu lances startrun depuis Claude Code avec `!`, il les reçoit aussi tout de suite.
- **Le blocage « rester dans le projet »** demande Claude Code 2.1.257 ou plus récent. Sur une version plus ancienne, la consigne reste écrite.
- **La protection renforcée** utilise le *sandbox* de Claude Code : c'est le système de ton ordinateur qui empêche les programmes lancés par Claude d'écrire hors du projet et, si tu as bloqué tes codes secrets, de lire ou modifier tes fichiers `.env`, `.env.*`, `.pem` et `.key`, dans tous les dossiers du projet, quelle que soit la commande. Elle démarre à ta prochaine session (Claude Code 2.1.83 ou plus récent), et Claude Code te demande ton accord la première fois qu'un programme veut joindre un nouveau site internet. Si elle ne peut pas démarrer, Claude Code refuse de se lancer au lieu de travailler sans elle. Elle n'existe pas sous Windows classique (utilise WSL2). Sous Linux, il faut `bubblewrap` et `socat` : la page te prévient s'ils manquent. Les fichiers d'exemple (`.env.example`) restent lisibles par Claude, mais pas par une commande du terminal.
- **Le garde** utilise Node.js à l'endroit où il était installé quand tu as lancé startrun. Si tu réinstalles Node ailleurs, relance startrun.

## Changer d'avis

```
npx startrun@latest            # rouvre la page avec tes choix actuels
npx startrun@latest --retirer  # retire tout ce que startrun a posé
```

Sans ouvrir la page : `npx startrun@latest --profil prudent` (ou `equilibre`, `autonome`).

## Ce que startrun ne fait pas

- **Ce n'est pas une cage.** Ce sont de bonnes conditions de départ. Le garde lit le texte des commandes : un script que Claude écrit dans un fichier puis lance, ou un nom de fichier reconstruit morceau par morceau, peut passer à côté. La protection renforcée (Mac, Linux, WSL2) ferme cette porte au niveau du système.
- **La meilleure protection reste de ne garder que des clés de test dans ton dossier.** Tes vraies clés restent dans Vercel, Supabase ou ton hébergeur : ce qui n'est pas sur ton ordinateur ne peut pas fuiter.
- **Il ne vérifie pas ton projet avant publication.** Pour ça, il y a [shiprun](https://github.com/Francoisnollet/shiprun) : il repère ce qui traîne (clés, `.env`, données) avant que tu publies.

## La famille -run

- **startrun** : avant de commencer, poser les règles.
- [**diagrun**](https://github.com/Francoisnollet/diagrun) : pendant, comprendre où partent tes tokens.
- [**shiprun**](https://github.com/Francoisnollet/shiprun) : avant de publier, repérer ce qui traîne.

## Licence

MIT. Construit avec Claude Code.

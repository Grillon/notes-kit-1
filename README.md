# 🗝️ Portable Notes — Local Vault for Ideas and Documents

**Portable Notes** est un **vault personnel local**, conçu comme un carnet chiffrable et exportable,  
capable d’évoluer vers un véritable **espace de stockage personnel décentralisé**.  
Il fonctionne entièrement **dans le navigateur**, sans serveur ni inscription.

---

## ✨ Objectif

> Créer un **portfolio de fichiers et documents locaux**,  
> pouvant être échangé librement entre utilisateurs,  
> en clair ou sous forme chiffrée.

Portable Notes vise à devenir un **espace personnel de confiance**,  
où l’on peut centraliser des notes, documents, images et idées,  
tout en gardant la possibilité de les **exporter / importer** facilement.

La donnée reste **100 % locale** (IndexedDB + PWA)  
et peut être échangée **par fichiers portables (`.json` ou `.pen.json`)**.

---

## 🚀 Fonctionnalités (`v1.8`)

| Catégorie | Description |
|------------|-------------|
| 💾 Stockage local | Sauvegarde automatique dans IndexedDB (Dexie.js) |
| 📝 Éditeur Markdown | Tout est dans la barre d’outils : titres, listes, tâches, code, tableaux, date et heure, tags, liens, images |
| 🔗 Liens entre notes | `[[Titre]]` ouvre la note et suit ses renommages ; le bouton ←, le Retour du navigateur ou le geste du téléphone ramène à la précédente |
| 📑 Index | Titres, listes et liens d’une note en branches |
| 🧠 Mindmap | Trois vues d’une note : ses liens directs, un à trois niveaux de liens (la carte garde en transparence le chemin parcouru), ou ses tags et les notes qui les partagent |
| 🔎 Résonances | À la demande, dans la mindmap : les cinq notes les plus proches par leurs mots, sans lien ni tag commun, avec leur score et la raison ; en dessous de 10 %, elles restent repliées. On relie ou on ignore ; rien n’est ajouté d’office |
| ◫ Deux volets | Sur grand écran, chaque côté affiche au choix le texte, l’index ou une mindmap ; l’éditeur est à gauche |
| 📋 Kanban | À faire, En cours, En attente, Fait. Une carte est une note avec une étape et une priorité ; cocher une prochaine étape la date et la range dans les étapes effectuées |
| 🎯 Planning annuel | Quatre trimestres au-dessus du kanban. Un objectif est une note ; s’il est aussi une carte, il prend la couleur de son étape |
| 🗂️ Rangement | Dossiers, notes épinglées, tri, tags, recherche |
| 🗑️ Corbeille | Une note supprimée se restaure ; la corbeille ne se vide jamais seule et n’est jamais exportée |
| 🔐 Export | Tout le coffre, un dossier, un tag ou des notes choisies. Chiffré par défaut, en clair sur demande |
| 🔁 Import | Reconnaît les fichiers chiffrés ou non, et fusionne sans doublon. Une note modifiée des deux côtés s’affiche en deux colonnes : on choisit pour chaque différence |
| 🛡️ Protection | Le navigateur est prié de ne pas effacer les notes ; la date du dernier export complet reste affichée |
| ⇄ Échange direct | Le fichier chiffré se transmet avec [PairDrop](https://pairdrop.net/) ou le partage de l’appareil |
| 🧩 PWA | Fonctionne hors ligne, installable en local |

> Les exports sont chiffrés (AES-GCM, PBKDF2-SHA256). Les notes gardées dans le
> navigateur ne le sont pas : protégez l’accès à votre appareil.

---

## 🧰 Stack technique

- **Framework** : [Next.js](https://nextjs.org/) + React (TypeScript)  
- **Stockage local** : [Dexie.js](https://dexie.org/) (IndexedDB)  
- **Markdown** :
  - [`react-markdown`](https://github.com/remarkjs/react-markdown)
  - [`remark-gfm`](https://github.com/remarkjs/remark-gfm)
  - [`remark-attributes`](https://github.com/arobase-che/remark-attributes)
  - [`rehype-highlight`](https://github.com/rehypejs/rehype-highlight)
- **Chiffrement** : API WebCrypto (AES-GCM / PBKDF2)
- **Résonances** : TF-IDF et cosinus, calculés dans le navigateur ; racines des mots par [Snowball](https://github.com/oramasearch/orama) (`@orama/stemmers`), mots courants du français tirés de [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (CC BY-SA 4.0)
- **Hors ligne** : service worker généré après le build (`scripts/build-sw.mjs`)

---

## 🧩 Structure du projet

```text
app/
├─ components/
│  ├─ Sidebar.tsx         → Liste des notes / tags / actions
│  ├─ NoteEditor.tsx      → Éditeur Markdown avec preview et images
│  ├─ NoteToolbar.tsx     → Mise en forme, tags, liens, images, fichiers
│  ├─ ExportDialog.tsx    → Export complet ou sélectif, chiffré par défaut
│  ├─ PasswordDialog.tsx  → Mot de passe d’un fichier importé
│
├─ hooks/
│  └─ useVault.ts         → Logique principale (notes, autosave, recherche)
│
├─ lib/
│  ├─ storage.ts          → IndexedDB (Dexie)
│  ├─ markdown-edit.ts    → Mise en forme de la sélection
│  ├─ organize.ts         → Dossiers et tri
│  ├─ markdown-utils.ts   → Extracteurs de tags, transform Markdown
│  ├─ crypto-pen.ts       → Chiffrement AES-GCM (export/import chiffrés)
│  └─ remarkAttributes.ts → Support des attributs Markdown
│
└─ page.tsx               → Composition principale (Sidebar + NoteEditor)
````

---

## 🏷️ Version

La version et le commit déployés s’affichent en haut du panneau de gauche.
La version vient de `package.json` ; pour la changer :
`npm version 1.0.1 --no-git-tag-version`

## 🚦 Déploiement

| Adresse | Branche | Notes |
| ------- | ------- | ----- |
| `/`     | `main`    | production |
| `/dev/` | `preprod` | test, avec sa propre base de notes |

Pousser l’une des deux branches republie les deux adresses.
Pour revenir en arrière : **Actions → Run workflow**, avec un tag
(par exemple `v0.7.4.3`) dans `prod_ref`. Le prochain push remet `main` en production.

---

## 🔐 Format d’échange (`.pen.json`)

Les fichiers chiffrés sont auto-contenus :

```json
{
  "format": "pen",
  "version": 1,
  "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt_b64": "..." },
  "cipher": { "name": "AES-GCM", "iv_b64": "..." },
  "ct_b64": "...",
  "meta": { "date": "...", "notes": 3 }
}
```

Aucune donnée n’est transmise sur le réseau.
Tout le chiffrement et le déchiffrement s’effectuent dans ton navigateur.

---

## 🗺️ Roadmap

| Phase    | Objectif                                                                | Statut                    |
| -------- | ----------------------------------------------------------------------- | ------------------------- |
| **v0.x** | Prototype fonctionnel : notes + images, import/export clair ou chiffré  | ✅ terminé |
| **v1.0** | Vault organisé : dossiers, corbeille, exports sélectifs, échange par PairDrop | ✅ terminé |
| **v1.1** | Kanban : cartes liées aux notes | ✅ terminé |
| **v1.2** | Kanban vertical sur mobile, avec glisser au doigt | ✅ terminé |
| **v1.3** | Saisie continue, retour à la note précédente, index et mindmap d’une note | ✅ terminé |
| **v1.4** | Confiance : protection des données, date du dernier export, liens suivis, fusion des conflits | ✅ terminé |
| **v1.5** | Bouton « Ajouter au kanban » dans la note | ✅ terminé |
| **v1.6** | Planning annuel relié au kanban | ✅ terminé |
| **v1.7** | Mindmap par niveaux et par tags, contenu au choix dans chaque volet | ✅ terminé |
| **v1.8** | Résonances : liens possibles proposés à la demande | ✅ en cours |
| **v2.0** | Version **locale WebAssembly** (moteur et base embarqués, sans JS)      | 💡 objectif à moyen terme |
| **v3.0** | Synchronisation optionnelle entre vaults (pair-à-pair, chiffrée)        | 🚀 vision finale          |

---

## 💭 Philosophie

> **Local d’abord. Partage ensuite.**

Portable Notes part du principe qu’un outil doit d’abord être **utile seul**,
puis s’ouvrir à l’échange sans sacrifier la simplicité ni la souveraineté des données.
Chaque utilisateur reste **maître de ses fichiers et de ses clés**.

Le chiffrement n’est pas une option de sécurité complexe,
c’est une **brique native de confiance** dans un écosystème libre et ouvert.

---

## 🧭 Vision long terme

* **v0.x – Vault local** : base fonctionnelle, markdown + images + import/export
* **v1.0 – Vault organisé** : gestion multi-objets, filtres, classification intelligente
* **v2.0 – Vault WebAssembly** : fonctionnement entièrement local, offline-first total
* **v3.0 – Vault interopérable** : synchronisation pair-à-pair, sans serveur central

Chaque étape vise à renforcer la **propreté du code**, la **pérennité des données**
et la **fluidité d’usage**, sans dépendance ni friction.

---

## 🪶 Licence

MIT — Libre de copier, modifier et partager.

---

## 🧑‍💻 Projet Outillage

Portable Notes fait partie du projet **Outillage**,
un ensemble d’outils légers et modulaires créés pour amplifier l’efficacité,
l’autonomie et l’impact individuel à travers des logiciels sobres et ouverts.
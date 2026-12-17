# Veille IA

Une veille automatique sur l'intelligence artificielle. Chaque jour, elle lit une liste de sources,
garde les articles qui parlent d'IA, les fait résumer en français et noter par Gemini, puis les publie
sur un site.

[![Page d'accueil du site de la veille : liste d'articles sur l'IA avec barre de recherche et filtres](docs/captures/veille-ia-site.png)](https://arn-nvl.github.io/veille_documentaire/)

🔎 **Le site :** https://arn-nvl.github.io/veille_documentaire/

📡 **Le flux RSS (articles notés 4 et 5) :** https://arn-nvl.github.io/veille_documentaire/flux.xml

## Ce que ça fait

- **Collecte** des articles des sources de `sources.yml` (flux RSS). Les newsletters qui envoient une
  édition entière par jour (TLDR AI) sont découpées article par article.
- **Filtre** par mots-clés (`mots_cles.yml`) : seuls les articles qui parlent d'IA sont gardés.
- **Résumé et note** par Gemini : résumé en français, 1 à 3 tags, note de 0 à 5 et une phrase qui
  justifie la note.
- **L'essentiel du jour** : chaque matin de semaine à 8h, les nouvelles majeures des dernières 24 heures en 3 à 5
  points, chacun relié à son article.
- **L'essentiel de la semaine** : la même chose sur 7 jours, en 5 points.
- **Le site** : recherche instantanée, filtres à choix multiples (plusieurs sources, notes et tags à la
  fois), période, six tris, « À la une » (articles notés 5), favoris, pages Méthodologie et Statistiques.
- **En option** : alertes Discord pour les articles notés 4 ou 5, et favoris par réaction ⭐.

## La note de 0 à 5

Gemini note chaque article selon son intérêt pour quelqu'un qui suit l'actualité de l'IA, à partir du
titre et de l'extrait fourni par la source :

| Note | Sens | Effet |
|---|---|---|
| 0 | ne parle pas vraiment d'IA (ou aucun mot-clé trouvé) | non affiché |
| 1-2 | anecdotique, peu utile | affiché |
| 3 | intéressant | peut entrer dans l'essentiel du jour et de la semaine |
| 4 | important | flux RSS, alerte Discord |
| 5 | incontournable | en plus, « À la une » |

## Les sources

| Source | Catégorie |
|---|---|
| ActuIA, Next, Le Monde Informatique (IA), Journal du Net (IA) | Actualité FR |
| Latent Space, TLDR AI | Newsletter |
| AlphaSignal AI, The Batch (DeepLearning.AI) | Newsletter, adresse de flux à compléter (voir plus bas) |

Pour ajouter une source, ajoute un bloc dans `sources.yml` :

```yaml
  - nom: Nom du site
    url: https://adresse-du-flux-rss
    categorie: Actualité FR
```

## Quand ça tourne

Tout tourne sur **GitHub Actions** (`.github/workflows/veille.yml`), sans ordinateur allumé :

- le **matin** (lancements à 6h07 et 7h07 UTC : l'un des deux tombe à 8h à Paris, en hiver comme en été,
  plus deux rattrapages à 8h07 et 9h07 UTC), avec l'essentiel du jour, écrit une seule fois par jour ;
- le **soir** (17h07 UTC, soit 18h07 à Paris en hiver).

Du lundi au vendredi seulement : rien ne tourne le week-end, et la collecte du lundi matin récupère
les articles publiés entre-temps.

On peut aussi la lancer à la main : onglet Actions > « Veille automatique » > « Run workflow ».

### Bouton « Mettre à jour maintenant » et relais Cloudflare

GitHub saute ou retarde parfois de plusieurs heures ses lancements programmés. Un petit relais gratuit
sur **Cloudflare Workers** (dossier `relais/`) règle ça :

- il lance la veille à l'heure exacte (6h07, 7h07 et 17h07 UTC, du lundi au vendredi) ;
- il fait marcher le bouton **« Mettre à jour maintenant »** du site : n'importe quel visiteur peut
  lancer la veille, sans compte, **une seule fois par créneau** (heure de Paris) : une fois entre 8h et
  15h, puis une fois entre 15h et 8h le lendemain. Le relais refuse aussi si une veille tourne déjà.
  Les lancements programmés ne comptent pas. Pour les reconnaître, le relais lance la veille avec
  `origine: bouton`, et ces lancements s'appellent « Veille lancée depuis le site » dans l'onglet Actions.

Le site étant public, il ne peut pas contenir de jeton GitHub : c'est le relais qui le garde en secret.
Le relais est déployé par `.github/workflows/relais.yml` à chaque changement du dossier `relais/`.
Adresse du relais : `https://veille-relais.arnaud-navellou-940.workers.dev`. Si elle change, la changer dans `docs/app.js` (`RELAIS`)
et dans la Content-Security-Policy de `docs/index.html` (`connect-src`).

## Comment c'est construit

```mermaid
flowchart LR
    A[sources.yml] --> B[collecte.py<br/>+ tldr.py]
    B --> DB[(data/veille.db<br/>SQLite)]
    DB --> C[tri.py<br/>mots-clés + Gemini]
    C --> DB
    DB --> E[essentiel.py<br/>jour et semaine]
    E --> DB
    DB --> D[generer_site.py]
    D --> S[Site GitHub Pages]
```

- Le code est un paquet Python (`src/veille/`), lancé par `python -m veille <commande>`.
- La base SQLite et les fichiers générés du site vivent sur la branche **`data`**. Elle ne garde qu'un
  seul commit, remplacé à chaque veille. Le code reste sur `main`.
- Le site (`docs/`) est en HTML, CSS et JavaScript, sans framework. Il est publié par GitHub Pages avec
  les données de la branche `data`.

## Lancer la veille sur son PC (Windows)

```bash
py -m pip install -r requirements.txt   # bibliothèques (une seule fois)
py -m pip install --no-deps -e .        # le paquet, en mode éditable (une seule fois)
git fetch origin data                   # récupérer les dernières données...
git restore --source=origin/data --worktree -- data/veille.db docs/articles.json docs/flux.xml
py -m veille collecte                   # récupérer les nouveaux articles
py -m veille tri                        # filtrer, résumer et noter
py -m veille essentiel --jour --forcer  # écrire l'essentiel du jour tout de suite
py -m veille essentiel --forcer         # écrire l'essentiel de la semaine tout de suite
py -m veille site                       # régénérer docs/articles.json et docs/flux.xml
py -m http.server --directory docs      # voir le site sur http://localhost:8000
```

`py -m veille --aide` liste toutes les commandes. Les fichiers de données sont ignorés par git sur
`main` : rien ne part par erreur depuis le PC.

## Clés et secrets

Les clés ne sont jamais dans le code. Sur GitHub, elles vont dans Settings > Secrets and variables >
Actions. Sur le PC, elles vont dans des variables d'environnement.

| Nom | Rôle |
|---|---|
| `GEMINI_API_KEY` | clé de l'API Gemini (offre gratuite : rien n'est facturé sans compte de facturation lié) |
| `MISTRAL_API_KEY` | facultatif : IA de secours s'il n'y a pas de clé Gemini |
| `DISCORD_WEBHOOK_URL`, `DISCORD_BOT_TOKEN`, `DISCORD_WEBHOOK_FAVORIS` | facultatifs : alertes et favoris Discord |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | relais Cloudflare : jeton (modèle « Edit Cloudflare Workers ») et identifiant du compte |
| `RELAIS_GITHUB_TOKEN` | relais Cloudflare : jeton GitHub fine-grained limité à ce dépôt, permission « Actions : Read and write » seulement |

## Tests

```bash
py -m unittest -v tests      # tests Python, sans internet ni clé d'API
node --test tests_site.mjs   # tests du JavaScript du site
```

Ils tournent à chaque push (`tests.yml`) et avant chaque veille : si un test échoue, la veille ne tourne pas.

## À savoir

- Les résumés et les notes sont écrits par une IA : ils peuvent se tromper. Le lien vers l'article et
  la justification de la note sont toujours affichés.
- GitHub ne garantit pas l'heure des lancements programmés : il arrive qu'un lancement soit en retard
  ou n'ait pas lieu.
- L'offre gratuite de Gemini limite le débit : 50 articles au plus par lancement, les autres attendent
  le suivant.
- AlphaSignal AI et The Batch n'ont pas encore de vraie adresse de flux RSS dans `sources.yml`. Elles
  apparaissent en erreur dans le journal de la veille.
- La base a été remise à zéro le 09/12/2026 : seuls les articles collectés depuis le 06/12/2026 sont gardés.
- Plus de détails techniques (fiabilité, sécurité, audit) : [docs/OWASP.md](docs/OWASP.md) et
  [CHANGELOG.md](CHANGELOG.md).

## Licence

Code sous licence MIT : voir [LICENSE](LICENSE). Projet dérivé de
[veille-ia](https://github.com/mohamed-ali-akir/veille-ia).

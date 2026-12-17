# Journal des versions

Toutes les évolutions notables du projet sont notées ici.
Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions selon le
[versionnage sémantique](https://semver.org/lang/fr/). Le texte de chaque release GitHub reprend la
section de sa version (voir `.github/workflows/release.yml`).

## [Non publié]

### Modifié

- **Bouton « Mettre à jour maintenant » : une fois par créneau** (heure de Paris) au lieu d'une fois par
  30 minutes : une fois entre 8h et 15h, puis une fois entre 15h et 8h le lendemain, pour éviter les
  mises à jour inutiles. Les lancements du bouton s'appellent « Veille lancée depuis le site » dans
  l'onglet Actions (nouvelle entrée `origine` de `veille.yml`).
- **Veille du lundi au vendredi** : les lancements automatiques ne tournent plus le samedi et le
  dimanche. La collecte du lundi matin récupère les articles du week-end.

### Ajouté

- **Bouton « Mettre à jour maintenant »** sur le site et **relais Cloudflare** (`relais/`) : n'importe
  quel visiteur peut lancer la veille, au plus une fois par 30 minutes, sans que le jeton GitHub soit
  dans la page. Le relais lance aussi la veille à l'heure exacte (6h07, 7h07 et 17h07 UTC en semaine),
  car GitHub saute ou retarde ses propres lancements. Déployé par `.github/workflows/relais.yml`.

- **Filtres à choix multiples et tri** sur le site : sources, notes et tags se cochent à plusieurs (un
  article doit avoir au moins une valeur cochée dans chaque groupe, et passer tous les groupes). Six tris :
  plus récents, plus anciens, mieux notés, moins bien notés, source (A → Z), titre (A → Z). Les choix sont
  gardés dans l'adresse de la page (`?source=Next,TLDR%20AI&note=4,5&tri=note`).

- **TLDR AI article par article** : le flux de TLDR AI ne donne qu'une entrée par jour (l'édition
  entière). Chaque édition est maintenant découpée en articles (titre, lien vers le vrai site, résumé de
  TLDR), sans les encarts « Sponsor » (`tldr.py`, option `decouper: tldr` dans `sources.yml`). Les
  éditions déjà en base comme un seul article sont remplacées par leurs articles.

- **L'essentiel du jour** : chaque matin à 8h (heure de Paris), l'IA résume en 3 à 5 points sourcés les
  nouvelles majeures des dernières 24 heures. Affiché en haut du site, au-dessus de l'essentiel de la
  semaine (pas envoyé sur Discord). Commande `python -m veille essentiel --jour [--forcer]`.

### Modifié

- Veille plus fiable : lancements programmés à la minute 7 (moins chargée que l'heure pile) et deux
  rattrapages le matin (8h07 et 9h07 UTC).

- Site et README simplifiés : présentation générale de la veille, méthodologie réécrite (note, sources, essentiels),
  liens vers ce dépôt et son site (`URL_SITE`, `pyproject.toml`). `EPREUVE.md` supprimé. La consigne
  donnée à l'IA parle d'un développeur qui fait sa veille (consigne simplifiée).

- La veille du matin tourne à 6h et 7h UTC (au lieu de 5h) pour que l'une des deux tombe à 8h à Paris,
  en hiver comme en été.
- Table `essentiels` : nouvelle colonne `periode` (`semaine` ou `jour`), ajoutée automatiquement aux bases existantes.
- Base remise à zéro le 09/12/2026 : seuls les articles collectés depuis le 06/12/2026 à 5h UTC sont gardés.
  La collecte ignore désormais les articles publiés avant cette date (`DATE_DEPART` dans `collecte.py`),
  pour qu'ils ne reviennent pas (ni sur le site, ni sur Discord).

## [1.0.0] - 2026-12-05

Première version publiée : la veille tourne seule deux fois par jour depuis octobre 2026.

### Ajouté

- **Collecte** des articles de 14 flux RSS (`sources.yml`) : articles de plus de 30 jours ignorés,
  doublons repérés par l'adresse ou par le titre dans une même source, flux inchangé non retéléchargé
  (`ETag`, `Last-Modified`).
- **Tri** par mots-clés (`mots_cles.yml`), puis analyse par une IA (Gemini, ou Mistral en secours) :
  résumé en français, tags pris dans une liste fixe, note de 0 à 5 et justification de la note.
- **Base SQLite** partagée par toutes les commandes, avec migration automatique.
- **Site** publié sur GitHub Pages : recherche instantanée, filtres (source, période, note, tag), onglet
  « Favoris », pages « Méthodologie » et « Statistiques » (articles par source et par catégorie).
- **Flux RSS** de la veille (articles notés 4 ou 5).
- **L'essentiel de la semaine** : synthèse en 5 points sourcés tous les 7 jours, sur le site et sur Discord.
- **Discord** : alerte pour chaque article noté 4 ou 5 ; une réaction ⭐ en fait un favori (site et salon #favoris).
- Brouillon de **synthèse mensuelle** en Markdown et **recherche en ligne de commande**.
- **Automatisation** par GitHub Actions : veille deux fois par jour, favoris, publication du site, tests à
  chaque push ; les données vivent sur une branche `data` séparée du code.
- **Tests** automatiques sans internet ni clé d'API (Python et JavaScript du site), dont une attaque de
  bout en bout par un article piégé.
- **Audit OWASP Top 10 (2025)** du dépôt (`docs/OWASP.md`) et revue de sécurité par IA de chaque pull request.
- **Paquet Python `veille-ia`** (`src/veille/`, `pyproject.toml`) avec un point d'entrée unique
  `python -m veille <commande>`, et commande `export` (articles en JSON et CSV).
- **Release** automatique à chaque tag `v*`, avec l'export de la base en pièces jointes.

### Sécurité

- Seuls les liens `http` et `https` sont enregistrés et rendus cliquables.
- Content-Security-Policy sur chaque page du site ; textes insérés avec `textContent`, jamais comme du HTML.
- Consigne de l'IA séparée du texte des articles (injection de prompt) ; réponse de l'IA vérifiée avant
  d'être enregistrée.
- Messages Discord sans mention possible, caractères Markdown neutralisés.
- Requêtes SQL paramétrées ; noms de colonnes de la migration vérifiés.
- Taille maximale de 5 Mo et délai maximal pour toute réponse reçue du réseau.
- Actions GitHub épinglées par commit (SHA), bibliothèques Python par empreinte SHA-256, permissions
  minimales pour chaque job.
- Description du flux RSS échappée ; dans l'export CSV, une cellule ne peut pas devenir une formule.

### Corrigé

- Un article déjà envoyé sur Discord n'est plus renvoyé en double : le travail fait est sauvegardé même
  après un plantage, et la veille et les favoris n'écrivent jamais la base en même temps.
- Un article que l'IA n'arrive pas à analyser n'est plus réessayé sans fin ; une réponse mal formée ou
  en UTF-8 invalide n'arrête plus la veille.
- Un message refusé par Discord ne bloque plus les suivants ; la synthèse de la semaine est renvoyée si
  son envoi a échoué et n'est jamais coupée au milieu d'un lien.
- Dates futures ou inconnues mieux rangées, liens avec espace refusés, nombre d'articles borné par flux.
- Recherche en ligne de commande : `%` et `_` cherchés tels quels.
- Flux Reddit désactivés (réponses 404 et 429 aux serveurs de GitHub).

[1.0.0]: https://github.com/mohamed-ali-akir/veille-ia/releases/tag/v1.0.0

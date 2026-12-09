"""
=============================================================
 DÉCOUPAGE DES ÉDITIONS DE LA NEWSLETTER TLDR AI
=============================================================
Le flux RSS de TLDR AI donne UNE entrée par jour : l'édition
entière (par exemple https://tldr.tech/ai/2026-12-08), dont le
titre est une liste de sujets. Sur le site, cela donnait un seul
« article » par jour, impossible à noter correctement.

Ce module lit la page de l'édition et en sort chaque article :
son titre, son adresse (le vrai site de l'article) et le petit
résumé écrit par TLDR. Les encarts publicitaires (« Sponsor »)
sont ignorés.

Sur la page, chaque article ressemble à :
    <a href="https://site.com/article?utm_source=tldrai">
        <h3>Titre de l'article (3 minute read)</h3>
    </a>
    <div class="newsletter-html">Résumé de l'article...</div>
=============================================================
"""

import re
from html.parser import HTMLParser
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

# Texte ajouté par TLDR à la fin des titres : « (3 minute read) », « (GitHub Repo) »...
MENTION_TLDR = re.compile(
    r"\s*\((?:\d+\s+minutes?\s+read|GitHub Repo|Website|Podcast|Video|Tool|Paper)\)\s*$",
    re.IGNORECASE,
)

# Longueur maximum gardée pour un résumé (comme nettoyer_texte dans collecte.py)
LONGUEUR_MAX_RESUME = 1000

# Nombre maximum d'articles gardés pour une édition (une édition en compte une vingtaine)
MAX_ARTICLES_PAR_EDITION = 60


def est_sponsor(titre, url):
    """Renvoie True pour un encart publicitaire : « (Sponsor) » dans le titre, ou lien payé."""
    if "sponsor" in titre.lower():
        return True
    parametres = dict(parse_qsl(urlsplit(url).query))
    support = parametres.get("utm_medium", "").lower()
    return "sponsor" in support or "paid" in support


def nettoyer_url(url):
    """Enlève les paramètres de suivi (utm_...) : le même article cité ailleurs a la même adresse."""
    morceaux = urlsplit(url)
    parametres = [(cle, valeur) for cle, valeur in parse_qsl(morceaux.query, keep_blank_values=True)
                  if not cle.lower().startswith("utm_")]
    return urlunsplit(morceaux._replace(query=urlencode(parametres)))


def nettoyer_titre(titre):
    """Enlève « (3 minute read) » et les espaces en trop."""
    titre = re.sub(r"\s+", " ", titre).strip()
    return MENTION_TLDR.sub("", titre).strip()


class LecteurEdition(HTMLParser):
    """
    Parcourt la page d'une édition et relève les articles.
    Un article = un lien <a> qui contient un titre <h3>, ou dont le texte
    finit par « (N minute read) ». Son résumé = le texte qui suit, jusqu'au
    prochain titre.
    """

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.articles = []
        self.lien = None          # adresse du lien <a> en cours (None = hors lien)
        self.texte_lien = []      # texte du lien en cours
        self.titre_dans_lien = False
        self.resume = None        # morceaux du résumé de l'article en cours (None = rien à lire)
        self.ignorer = 0          # > 0 dans <script> ou <style>

    def handle_starttag(self, balise, attributs):
        if balise in ("script", "style"):
            self.ignorer += 1
        elif balise == "a":
            self.lien = dict(attributs).get("href") or ""
            self.texte_lien = []
            self.titre_dans_lien = False
        elif balise in ("h1", "h2", "h3", "h4", "footer"):
            if self.lien is not None and balise == "h3":
                self.titre_dans_lien = True
            else:
                self.resume = None  # titre de rubrique : le résumé précédent est fini

    def handle_endtag(self, balise):
        if balise in ("script", "style"):
            self.ignorer = max(0, self.ignorer - 1)
        elif balise == "a" and self.lien is not None:
            texte = "".join(self.texte_lien)
            if self.titre_dans_lien or MENTION_TLDR.search(texte):
                self.ajouter_article(texte, self.lien)
            elif self.resume is not None:
                self.resume.append(texte)  # simple lien dans le résumé : on garde son texte
            self.lien = None

    def handle_data(self, texte):
        if self.ignorer:
            return
        if self.lien is not None:
            self.texte_lien.append(texte)
        elif self.resume is not None:
            self.resume.append(texte)

    def ajouter_article(self, texte, url):
        titre = nettoyer_titre(texte)
        if not titre or not url.startswith(("http://", "https://")) or est_sponsor(titre, url):
            self.resume = None
            return
        self.resume = []
        self.articles.append({"titre": titre, "url": nettoyer_url(url), "resume": self.resume})


def extraire_articles(page_html):
    """
    Renvoie la liste des articles d'une édition TLDR :
    [{"titre": ..., "url": ..., "resume": ...}, ...], sans doublon ni sponsor.
    """
    lecteur = LecteurEdition()
    lecteur.feed(page_html)
    lecteur.close()

    articles = []
    adresses = set()
    for article in lecteur.articles:
        if article["url"] in adresses:
            continue
        adresses.add(article["url"])
        resume = re.sub(r"\s+", " ", "".join(article["resume"])).strip()
        articles.append({"titre": article["titre"], "url": article["url"],
                         "resume": resume[:LONGUEUR_MAX_RESUME] or None})
    return articles[:MAX_ARTICLES_PAR_EDITION]

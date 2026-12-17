// =============================================================
//  TESTS DU SITE (docs/app.js), sans navigateur
// -------------------------------------------------------------
//  app.js est chargé dans un « faux document » : juste assez pour
//  appeler ses fonctions et lire ce qu'elles fabriquent.
//  Pour les lancer :  node --test tests_site.mjs
// =============================================================

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

/** Faux élément HTML : garde ses enfants et son texte. */
function fauxElement(balise = "div") {
    return {
        balise, enfants: [], textContent: "", hidden: false, dataset: {}, value: "",
        appendChild(enfant) { this.enfants.push(enfant); return enfant; },
        replaceChildren(...enfants) { this.enfants = enfants; },
        addEventListener() {}, setAttribute() {}, focus() {},
        querySelectorAll() { return []; },
    };
}

/** Charge docs/app.js dans un contexte isolé et renvoie ce contexte. */
function chargerApp() {
    const code = readFileSync(new URL("./docs/app.js", import.meta.url), "utf8");
    const contexte = {
        document: {
            getElementById: () => fauxElement(),
            createElement: balise => fauxElement(balise),
            createTextNode: texte => ({ balise: "#texte", textContent: texte }),
            addEventListener() {},
            querySelector: () => fauxElement(),
            activeElement: null,
        },
        // Pas de réseau : le chargement de articles.json échoue, app.js l'affiche et s'arrête
        fetch: () => Promise.reject(new Error("pas de réseau dans les tests")),
        location: { search: "", pathname: "/" },
        history: { replaceState() {} },
        window: { scrollTo() {} },
        URL, URLSearchParams, console,
    };
    vm.createContext(contexte);
    vm.runInContext(code, contexte);
    return contexte;
}

/** Surligne `mots` dans `texte` et renvoie les morceaux : [[balise, texte], ...]. */
function surligner(texte, mots) {
    const app = chargerApp();
    const element = fauxElement();
    app.ajouterTexteSurligne(element, texte, mots);
    return element.enfants.map(enfant => [enfant.balise, enfant.textContent]);
}

test("le mot cherché sans accent surligne le mot accentué", () => {
    assert.deepEqual(surligner("La sécurité des agents", ["securite"]),
        [["#texte", "La "], ["mark", "sécurité"], ["#texte", " des agents"]]);
});

test("un accent écrit en deux caractères (NFD) reste avec sa lettre", () => {
    // « e » suivi de l'accent aigu combinant (U+0301) : avant, le <mark> s'arrêtait après le « e »
    // et l'accent partait dans le morceau suivant, détaché de sa lettre.
    const texte = "Café IA";
    assert.deepEqual(surligner(texte, ["cafe"]),
        [["mark", "Café"], ["#texte", " IA"]]);
});

test("le compteur affiche les sources actives du fichier, pas celles vues dans les articles", () => {
    const app = chargerApp();
    // 3 noms dans les articles (dont une ancienne source Reddit), mais 2 sources actives
    const articles = [{ source: "A" }, { source: "B" }, { source: "Reddit r/LocalLLaMA" }];
    assert.equal(app.compterSources({ nombre_sources: 2, articles }), 2);
});

test("sans nombre_sources (ancien fichier), le compteur retombe sur les sources des articles", () => {
    const app = chargerApp();
    assert.equal(app.compterSources({ articles: [{ source: "A" }, { source: "A" }, { source: "B" }] }), 2);
});

/** Exécute docs/statistiques.js avec un faux articles.json et renvoie les tableaux remplis. */
async function chargerStatistiques(donnees) {
    const elements = {};
    const contexte = {
        document: {
            getElementById: id => (elements[id] ??= fauxElement()),
            createElement: balise => fauxElement(balise),
        },
        fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(donnees) }),
        Math, Object, Date,
    };
    vm.createContext(contexte);
    vm.runInContext(readFileSync(new URL("./docs/statistiques.js", import.meta.url), "utf8"), contexte);
    await new Promise(resolve => setTimeout(resolve, 20));  // laisse finir les promesses de fetch
    return elements;
}

const textesDeLigne = ligne => ligne.enfants.map(cellule => cellule.textContent);

test("la page statistiques affiche une ligne par source et par catégorie", async () => {
    const elements = await chargerStatistiques({
        genere_le: "2026-12-01T10:00:00+00:00", nombre_sources: 2, articles: [{}, {}, {}, {}, {}],
        repartition: {
            par_source: [{ nom: "A", categorie: "Blogs", nombre: 3 }, { nom: "B", categorie: "Blogs", nombre: 0 }],
            par_categorie: [{ nom: "Blogs", nombre: 3 }],
            retirees: [{ nom: "Reddit ancien", categorie: "Communauté", nombre: 2 }],
            total_actives: 3, total_retirees: 2,
        },
    });
    // Le total annoncé est celui des sources actives (3), pas celui de tous les articles (5)
    assert.equal(elements["stat-total"].textContent, 3);
    assert.equal(elements["stat-retirees"].textContent, 2);
    assert.equal(elements["section-retirees"].hidden, false);
    const retirees = elements["tableau-retirees"].enfants;
    assert.equal(retirees.length, 1);
    assert.deepEqual([textesDeLigne(retirees[0])[0], textesDeLigne(retirees[0])[3]], ["Reddit ancien", "2"]);
    assert.equal(elements["stat-sources"].textContent, 2);
    const sources = elements["tableau-sources"].enfants;
    assert.equal(sources.length, 2);
    assert.deepEqual([textesDeLigne(sources[0])[0], textesDeLigne(sources[0])[1], textesDeLigne(sources[0])[3]], ["A", "Blogs", "3"]);
    assert.equal(sources[0].enfants[2].enfants[0].value, 3);   // barre pleine
    assert.equal(sources[1].enfants[2].enfants[0].value, 0);
    assert.equal(elements["tableau-categories"].enfants.length, 1);
});

test("sans source retirée, la section reste cachée", async () => {
    const elements = await chargerStatistiques({
        genere_le: "2026-12-01T10:00:00+00:00", nombre_sources: 1, articles: [{}],
        repartition: { par_source: [{ nom: "A", categorie: "X", nombre: 1 }], par_categorie: [{ nom: "X", nombre: 1 }],
                       retirees: [], total_actives: 1, total_retirees: 0 },
    });
    // La section (cachée dans le HTML) n'est pas touchée : elle reste cachée
    assert.equal(elements["section-retirees"], undefined);
    assert.equal(elements["tableau-retirees"], undefined);
    assert.equal(elements["stat-total"].textContent, 1);
});

test("un nom de source piégé reste du texte (jamais du HTML)", async () => {
    const piege = '<img src=x onerror="alert(1)">';
    const elements = await chargerStatistiques({
        genere_le: "2026-12-01T10:00:00+00:00", nombre_sources: 1, articles: [{}],
        repartition: { par_source: [{ nom: piege, categorie: "X", nombre: 1 }], par_categorie: [{ nom: "X", nombre: 1 }] },
    });
    assert.equal(elements["tableau-sources"].enfants[0].enfants[0].textContent, piege);
});

test("un articles.json sans répartition affiche un message au lieu d'un tableau vide", async () => {
    const elements = await chargerStatistiques({ genere_le: "2026-12-01T10:00:00+00:00", articles: [] });
    assert.match(elements["tableau-sources"].enfants[0].enfants[0].textContent, /Impossible de charger/);
});

// ---------- Article piégé (OWASP LLM05 : sortie de l'IA affichée sans risque) ----------

/** Tous les éléments d'un arbre de faux éléments (l'élément lui-même compris). */
function tousLesElements(element) {
    return [element, ...(element.enfants ?? []).flatMap(tousLesElements)];
}

test("un article piégé (titre, résumé, lien) s'affiche comme du texte, sans lien dangereux", () => {
    const app = chargerApp();
    const piege = '<img src=x onerror="alert(1)">';
    const carte = app.creerCarte({
        titre: `Titre ${piege}`, url: "javascript:alert(1)", source: "Test",
        resume: `Résumé ${piege} [Clique](https://pirate.test)`, justification: `<b>5/5</b> ${piege}`,
        note: 5, tags: ["LLM"], date: "2026-12-01T10:00:00+00:00", collecte: "2026-12-01T10:00:00+00:00",
    }, ["titre"]);
    const elements = tousLesElements(carte);
    // Seules les balises prévues par app.js : aucune balise venue des données
    const balisesPrevues = new Set(["article", "div", "span", "h3", "a", "mark", "#texte", "p",
        "details", "summary", "button"]);
    for (const element of elements) assert.ok(balisesPrevues.has(element.balise), element.balise);
    // Le lien "javascript:" n'est jamais rendu cliquable
    const liens = elements.filter(element => element.balise === "a");
    assert.equal(liens.length, 1);
    assert.equal(liens[0].href, undefined);
    // Le texte piégé est bien là, tel quel, comme du texte
    const texte = elements.map(element => element.textContent).join("");
    assert.ok(texte.includes(piege));
    assert.ok(texte.includes("<b>5/5</b>"));
});

test("le JavaScript du site n'insère jamais de HTML (innerHTML, outerHTML, document.write...)", () => {
    for (const fichier of ["app.js", "methodologie.js", "statistiques.js"]) {
        const code = readFileSync(new URL(`./docs/${fichier}`, import.meta.url), "utf8");
        assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/, fichier);
    }
});

test("l'essentiel du jour s'affiche s'il a moins de 36 heures", () => {
    const app = chargerApp();
    const synthese = { fin: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString() };
    assert.equal(app.essentielDuJourRecent(synthese), synthese);
});

test("l'essentiel d'avant-hier n'est pas affiché comme celui du jour", () => {
    const app = chargerApp();
    assert.equal(app.essentielDuJourRecent({ fin: new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString() }), null);
    assert.equal(app.essentielDuJourRecent(null), null);
    assert.equal(app.essentielDuJourRecent(undefined), null);
});

// ---------- Filtres à choix multiples et tri ----------

const ARTICLES_FILTRES = [
    { titre: "Bêta", source: "Next", note: 4, tags: ["LLM"], date: "2026-12-10T08:00:00+00:00", texteRecherche: "beta" },
    { titre: "alpha", source: "TLDR AI", note: 5, tags: ["Agents IA", "LLM"], date: "2026-12-09T08:00:00+00:00", texteRecherche: "alpha" },
    { titre: "Gamma", source: "ActuIA", note: 3, tags: ["Sécurité"], date: "2026-12-11T08:00:00+00:00", texteRecherche: "gamma" },
    { titre: "Delta", source: "Next", note: 2, tags: ["Robotique"], date: "2026-12-01T08:00:00+00:00", texteRecherche: "delta" },
];
const titres = articles => articles.map(article => article.titre);

test("plusieurs sources cochées : un article doit venir de l'une d'elles", () => {
    const app = chargerApp();
    const resultat = app.filtrerEtTrier(ARTICLES_FILTRES, { sources: new Set(["Next", "ActuIA"]) });
    assert.deepEqual(titres(resultat), ["Gamma", "Bêta", "Delta"]);
});

test("les critères se combinent : sources ET notes ET tags", () => {
    const app = chargerApp();
    const resultat = app.filtrerEtTrier(ARTICLES_FILTRES, {
        sources: new Set(["Next", "TLDR AI"]), notes: new Set([4, 5]), tags: new Set(["LLM", "Sécurité"]),
    });
    assert.deepEqual(titres(resultat), ["Bêta", "alpha"]);
    // Plusieurs tags cochés : un seul suffit
    assert.deepEqual(titres(app.filtrerEtTrier(ARTICLES_FILTRES, { tags: new Set(["Agents IA", "Robotique"]) })),
        ["alpha", "Delta"]);
});

test("aucun critère coché : tous les articles, du plus récent au plus ancien", () => {
    const app = chargerApp();
    assert.deepEqual(titres(app.filtrerEtTrier(ARTICLES_FILTRES, {})), ["Gamma", "Bêta", "alpha", "Delta"]);
});

test("les six tris", () => {
    const app = chargerApp();
    const trier = tri => titres(app.filtrerEtTrier(ARTICLES_FILTRES, { tri }));
    assert.deepEqual(trier("date-asc"), ["Delta", "alpha", "Bêta", "Gamma"]);
    assert.deepEqual(trier("note"), ["alpha", "Bêta", "Gamma", "Delta"]);
    assert.deepEqual(trier("note-asc"), ["Delta", "Gamma", "Bêta", "alpha"]);
    assert.deepEqual(trier("source"), ["Gamma", "Bêta", "Delta", "alpha"]);
    assert.deepEqual(trier("titre"), ["alpha", "Bêta", "Delta", "Gamma"]);
    assert.deepEqual(trier("inconnu"), ["Gamma", "Bêta", "alpha", "Delta"]);  // repli : plus récents
});

test("la période se combine avec les autres critères", () => {
    const app = chargerApp();
    const resultat = app.filtrerEtTrier(ARTICLES_FILTRES, {
        jours: 7, sources: new Set(["Next"]), maintenant: Date.parse("2026-12-11T12:00:00+00:00"),
    });
    assert.deepEqual(titres(resultat), ["Bêta"]);
});

// ---------- Bouton "Mettre à jour" et relais Cloudflare ----------

test("le bouton affiche le message du relais puis se réactive", async () => {
    const app = chargerApp();
    let appel = null;
    app.fetch = (adresse, options) => {
        appel = [adresse, options.method];
        return Promise.resolve({ json: () => Promise.resolve({ ok: true, message: "Mise à jour lancée" }) });
    };
    let rappel = null;
    app.setTimeout = fonction => { rappel = fonction; };
    const bouton = fauxElement("button");
    const message = fauxElement("span");
    await app.demanderMiseAJour(bouton, message);
    assert.equal(appel[0], "https://veille-relais.arnaud-navellou-940.workers.dev/lancer");
    assert.equal(appel[1], "POST");
    assert.equal(message.textContent, "Mise à jour lancée");
    assert.equal(bouton.disabled, true);
    rappel();
    assert.equal(bouton.disabled, false);
});

test("le bouton gère un relais injoignable", async () => {
    const app = chargerApp();
    app.setTimeout = () => {};
    const message = fauxElement("span");
    await app.demanderMiseAJour(fauxElement("button"), message);
    assert.match(message.textContent, /ne répond pas/);
});

test("le relais découpe la journée en créneaux 8h-15h et 15h-8h (heure de Paris)", async () => {
    const { creneau } = await import("./relais/worker.mjs");
    const iso = ms => new Date(ms).toISOString();
    // Hiver (UTC+1) : 10h à Paris -> créneau 8h-15h
    let c = creneau(Date.parse("2026-12-17T09:00:00Z"));
    assert.deepEqual([iso(c.debut), iso(c.fin)], ["2026-12-17T07:00:00.000Z", "2026-12-17T14:00:00.000Z"]);
    // 16h à Paris -> 15h-8h le lendemain
    c = creneau(Date.parse("2026-12-17T15:00:00Z"));
    assert.deepEqual([iso(c.debut), iso(c.fin)], ["2026-12-17T14:00:00.000Z", "2026-12-18T07:00:00.000Z"]);
    // 6h à Paris -> créneau commencé la veille à 15h
    c = creneau(Date.parse("2026-12-17T05:00:00Z"));
    assert.deepEqual([iso(c.debut), iso(c.fin)], ["2026-12-16T14:00:00.000Z", "2026-12-17T07:00:00.000Z"]);
    // Été (UTC+2) : 9h à Paris -> 8h-15h
    c = creneau(Date.parse("2026-07-01T07:00:00Z"));
    assert.deepEqual([iso(c.debut), iso(c.fin)], ["2026-07-01T06:00:00.000Z", "2026-07-01T13:00:00.000Z"]);
    // Nuit du changement d'heure (29 mars 2026) : 1h30 UTC = 3h30 à Paris
    c = creneau(Date.parse("2026-03-29T01:30:00Z"));
    assert.deepEqual([iso(c.debut), iso(c.fin)], ["2026-03-28T14:00:00.000Z", "2026-03-29T06:00:00.000Z"]);
});

test("le bouton ne lance la veille qu'une fois par créneau", async () => {
    const { refusLancement } = await import("./relais/worker.mjs");
    const maintenant = Date.parse("2026-12-17T09:00:00Z");  // 10h à Paris
    const bouton = date => ({ display_title: "Veille lancée depuis le site", created_at: date });
    const programme = date => ({ display_title: "Veille automatique", created_at: date });
    assert.equal(refusLancement(false, [], maintenant), null);
    assert.match(refusLancement(true, [], maintenant), /déjà en cours/);
    // Déjà lancé par le bouton à 8h30 -> refus jusqu'à 15h
    assert.match(refusLancement(false, [bouton("2026-12-17T07:30:00Z")], maintenant),
        /déjà été demandée.*à partir de 15h/);
    // Les lancements programmés ne comptent pas
    assert.equal(refusLancement(false, [programme("2026-12-17T07:07:00Z")], maintenant), null);
    // Un lancement du créneau précédent (hier 20h) ne compte pas
    assert.equal(refusLancement(false, [bouton("2026-12-16T19:00:00Z")], maintenant), null);
    // L'après-midi : prochain créneau demain 8h
    assert.match(refusLancement(false, [bouton("2026-12-17T14:30:00Z")], Date.parse("2026-12-17T20:00:00Z")),
        /à partir de demain 8h/);
});

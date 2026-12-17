// =============================================================
//  RELAIS CLOUDFLARE : lance la veille sur GitHub
// =============================================================
//  Deux rôles :
//    1. Le bouton « Mettre à jour » du site appelle POST /lancer.
//       Le site est public : il ne peut pas contenir de jeton GitHub.
//       Le relais garde ce jeton en secret (variable GITHUB_TOKEN) et lance
//       le workflow veille.yml à la place du visiteur.
//    2. Lancements programmés (voir wrangler.toml) : Cloudflare les
//       déclenche à l'heure, alors que GitHub saute ou retarde les siens.
//
//  Garde-fou du bouton : un seul lancement par créneau, heure de Paris :
//    de 8h à 15h, puis de 15h au lendemain 8h. Les lancements du bouton
//    portent le titre TITRE_BOUTON (run-name de veille.yml) : le relais
//    les retrouve sur GitHub, sans stockage. Les lancements programmés
//    ne comptent pas. Refus aussi si une veille tourne déjà.
// =============================================================

const DEPOT = "arn-nvl/veille_documentaire";
const WORKFLOW = "veille.yml";
const BRANCHE = "main";
const SITE = "https://arn-nvl.github.io";
const TITRE_BOUTON = "Veille lancée depuis le site";  // = run-name de veille.yml
const HEURES_CRENEAUX = [8, 15];  // début des créneaux, heure de Paris

const API = `https://api.github.com/repos/${DEPOT}/actions/workflows/${WORKFLOW}`;

function entetesGithub(env) {
    return {
        "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "veille-relais",
    };
}

// Réponse JSON lisible par le site (et seulement par lui : CORS).
function repondre(statut, message) {
    return new Response(JSON.stringify({ ok: statut < 300, message }), {
        status: statut,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": SITE,
            "Vary": "Origin",
        },
    });
}

// Décalage de Paris par rapport à UTC (en ms) à un instant donné : +1 h l'hiver, +2 h l'été.
function decalageParis(instant) {
    const morceaux = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Paris", hourCycle: "h23",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(instant)).map(m => [m.type, Number(m.value)]));
    const commeUTC = Date.UTC(morceaux.year, morceaux.month - 1, morceaux.day,
        morceaux.hour, morceaux.minute, morceaux.second);
    return commeUTC - Math.floor(instant / 1000) * 1000;
}

// Instant (ms) de l'heure `heure` à Paris, le jour de Paris de `jour` décalé de `deltaJours`.
function heureDeParis(jour, deltaJours, heure) {
    const local = new Date(jour + decalageParis(jour));  // champs UTC = heure de Paris
    const approx = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(),
        local.getUTCDate() + deltaJours, heure);
    return approx - decalageParis(approx - decalageParis(approx));
}

// Créneau en cours : { debut, fin } en ms. 8h-15h, ou 15h-8h le lendemain (heure de Paris).
export function creneau(maintenant) {
    const [matin, apresMidi] = HEURES_CRENEAUX;
    const heure = new Date(maintenant + decalageParis(maintenant)).getUTCHours();
    if (heure >= matin && heure < apresMidi) {
        return { debut: heureDeParis(maintenant, 0, matin), fin: heureDeParis(maintenant, 0, apresMidi) };
    }
    if (heure >= apresMidi) {
        return { debut: heureDeParis(maintenant, 0, apresMidi), fin: heureDeParis(maintenant, 1, matin) };
    }
    return { debut: heureDeParis(maintenant, -1, apresMidi), fin: heureDeParis(maintenant, 0, matin) };
}

// "15h" ou "demain 8h", pour dire quand le bouton remarchera.
function quand(fin, maintenant) {
    const heure = new Date(fin + decalageParis(fin)).getUTCHours();
    const memeJour = new Date(fin + decalageParis(fin)).getUTCDate()
        === new Date(maintenant + decalageParis(maintenant)).getUTCDate();
    return `${memeJour ? "" : "demain "}${heure}h`;
}

/**
 * Décide si le bouton peut lancer la veille. Renvoie un message de refus, ou null.
 *   enCours : une veille tourne ou attend déjà
 *   lancements : lancements de la veille créés depuis le début du créneau
 */
export function refusLancement(enCours, lancements, maintenant) {
    if (enCours) {
        return "Une mise à jour est déjà en cours. Recharge la page dans quelques minutes.";
    }
    const { debut, fin } = creneau(maintenant);
    const parLeBouton = lancements.filter(lancement => lancement.display_title === TITRE_BOUTON
        && Date.parse(lancement.created_at) >= debut);
    if (parLeBouton.length > 0) {
        return `La mise à jour a déjà été demandée sur ce créneau. Prochaine possible à partir de ${quand(fin, maintenant)}.`;
    }
    return null;
}

async function lireLancements(env, parametres) {
    const reponse = await fetch(`${API}/runs?${parametres}`, { headers: entetesGithub(env) });
    if (!reponse.ok) throw new Error(`GitHub a répondu ${reponse.status}`);
    return (await reponse.json()).workflow_runs || [];
}

// Une veille tourne ou attend-elle déjà ?
async function veilleEnCours(env) {
    const [dernier] = await lireLancements(env, "per_page=1");
    return Boolean(dernier && dernier.status !== "completed");
}

async function lancer(env, origine) {
    const reponse = await fetch(`${API}/dispatches`, {
        method: "POST",
        headers: { ...entetesGithub(env), "Content-Type": "application/json" },
        body: JSON.stringify({ ref: BRANCHE, inputs: { origine } }),
    });
    if (reponse.status !== 204) throw new Error(`GitHub a répondu ${reponse.status}`);
}

export default {
    // Le bouton du site
    async fetch(requete, env) {
        const url = new URL(requete.url);
        if (requete.method === "OPTIONS") {
            return new Response(null, {
                status: 204,
                headers: {
                    "Access-Control-Allow-Origin": SITE,
                    "Access-Control-Allow-Methods": "POST",
                    "Access-Control-Max-Age": "86400",
                },
            });
        }
        if (url.pathname !== "/lancer" || requete.method !== "POST") {
            return repondre(404, "Adresse inconnue.");
        }
        try {
            const maintenant = Date.now();
            const depuis = new Date(creneau(maintenant).debut).toISOString().replace(/\.\d{3}Z$/, "Z");
            const refus = refusLancement(await veilleEnCours(env),
                await lireLancements(env, `event=workflow_dispatch&per_page=100&created=${encodeURIComponent(">=" + depuis)}`),
                maintenant);
            if (refus) return repondre(429, refus);
            await lancer(env, "bouton");
            return repondre(202, "Mise à jour lancée : recharge la page dans 5 à 10 minutes.");
        } catch (erreur) {
            console.error(erreur);
            return repondre(502, "GitHub ne répond pas, réessaie plus tard.");
        }
    },

    // Les lancements programmés (crons de wrangler.toml)
    async scheduled(evenement, env) {
        if (await veilleEnCours(env)) {
            console.log("Veille déjà en cours : pas de nouveau lancement.");
            return;
        }
        await lancer(env, "programme");
        console.log(`Veille lancée (cron ${evenement.cron}).`);
    },
};

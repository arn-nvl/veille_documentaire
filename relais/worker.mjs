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
//  Garde-fou : un seul lancement par DELAI_MINUTES. Le relais regarde le
//  dernier lancement sur GitHub : pas besoin de stockage.
// =============================================================

const DEPOT = "arn-nvl/veille_documentaire";
const WORKFLOW = "veille.yml";
const BRANCHE = "main";
const SITE = "https://arn-nvl.github.io";
const DELAI_MINUTES = 30;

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

// Dernier lancement de la veille, ou null.
async function dernierLancement(env) {
    const reponse = await fetch(`${API}/runs?per_page=1`, { headers: entetesGithub(env) });
    if (!reponse.ok) throw new Error(`GitHub a répondu ${reponse.status}`);
    const donnees = await reponse.json();
    return donnees.workflow_runs?.[0] || null;
}

// Décide si un lancement est permis maintenant. Renvoie un message de refus, ou null.
export function refusLancement(dernier, maintenant) {
    if (!dernier) return null;
    if (dernier.status !== "completed") {
        return "Une mise à jour est déjà en cours. Recharge la page dans quelques minutes.";
    }
    const minutes = (maintenant - Date.parse(dernier.created_at)) / 60000;
    if (minutes < DELAI_MINUTES) {
        const reste = Math.ceil(DELAI_MINUTES - minutes);
        return `Mise à jour déjà faite il y a ${Math.floor(minutes)} min. Réessaie dans ${reste} min.`;
    }
    return null;
}

async function lancer(env) {
    const reponse = await fetch(`${API}/dispatches`, {
        method: "POST",
        headers: { ...entetesGithub(env), "Content-Type": "application/json" },
        body: JSON.stringify({ ref: BRANCHE }),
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
            const refus = refusLancement(await dernierLancement(env), Date.now());
            if (refus) return repondre(429, refus);
            await lancer(env);
            return repondre(202, "Mise à jour lancée : recharge la page dans 5 à 10 minutes.");
        } catch (erreur) {
            console.error(erreur);
            return repondre(502, "GitHub ne répond pas, réessaie plus tard.");
        }
    },

    // Les lancements programmés (crons de wrangler.toml)
    async scheduled(evenement, env) {
        const dernier = await dernierLancement(env);
        if (dernier && dernier.status !== "completed") {
            console.log("Veille déjà en cours : pas de nouveau lancement.");
            return;
        }
        await lancer(env);
        console.log(`Veille lancée (cron ${evenement.cron}).`);
    },
};

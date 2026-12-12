/**
 * Régénère src/jeux/wikidata-jeux.json : les jeux vidéo les plus connus selon Wikidata (nombre de
 * Wikipédias qui en parlent), avec titre français, année, nombre de personnages connus et
 * couverture (Wikipédia en anglais). Sert à l'Explorer et au Défilé du sujet « Jeux vidéo » sans
 * compte ni clé ; les personnages de chaque jeu sont demandés en direct (src/jeux/wikidata.ts).
 * Usage : node scripts/jeux-wikidata.mjs (quelques minutes ; à relancer de temps en temps).
 * Wikidata demande des requêtes raisonnables : une à la fois, avec des pauses.
 */
import { writeFileSync } from 'node:fs';

const UA = 'regle-des-persos/1.0 (application familiale ; https://github.com/Hyradrox/regle-des-persos)';
const SPARQL = 'https://query.wikidata.org/sparql';
const API = 'https://www.wikidata.org/w/api.php';
const WIKI = 'https://en.wikipedia.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
/** Images acceptées (comme src/domain/rules.ts) : Wikipédia et Commons. */
const imageOk = (src) => /^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\//.test(src ?? '') && !/['"<>\s]/.test(src) && !src.includes('..') && src.length <= 500;
const COUNT = 900;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, params, tries = 4) {
  const u = `${url}?${new URLSearchParams(params)}`;
  for (let i = 0; i < tries; i += 1) {
    const res = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'application/json, application/sparql-results+json' } });
    // Une réponse peut être « 200 » avec une erreur de l'API (trop de requêtes, maxlag…).
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (body && !body.error) return body;
    const wait = Number(res.headers.get('retry-after')) || 15 * (i + 1);
    console.warn(`${res.status} ${body?.error?.code ?? ''} : nouvel essai dans ${wait} s`);
    await sleep(wait * 1000);
  }
  throw new Error(`échec : ${u.slice(0, 120)}`);
}
const sparql = (query) => get(SPARQL, { query, format: 'json' }).then((d) => d.results.bindings);
const qid = (uri) => Number(uri.split('/').pop().slice(1));
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

// 1. Les jeux les plus connus (nombre de Wikipédias).
const top = await sparql(`SELECT ?jeu ?liens WHERE { ?jeu wdt:P31 wd:Q7889 ; wikibase:sitelinks ?liens . FILTER(?liens >= 15) } ORDER BY DESC(?liens) LIMIT ${COUNT}`);
const games = new Map(top.map((b) => [qid(b.jeu.value), { q: qid(b.jeu.value), liens: Number(b.liens.value) }]));
console.log(`${games.size} jeux`);

// 2. Titres, année, article Wikipédia, personnages de la propriété « personnages » (P674).
for (const batch of chunks([...games.keys()], 50)) {
  const d = await get(API, { action: 'wbgetentities', ids: batch.map((q) => `Q${q}`).join('|'), props: 'labels|sitelinks|claims', languages: 'fr|en|mul', sitefilter: 'enwiki|frwiki', format: 'json' });
  for (const e of Object.values(d.entities)) {
    const g = games.get(Number(e.id.slice(1)));
    if (!g) continue;
    // « mul » : titre commun à toutes les langues (beaucoup de jeux n'ont que lui).
    g.titre = e.labels?.fr?.value ?? e.labels?.en?.value ?? e.labels?.mul?.value ?? e.id;
    g.en = e.sitelinks?.enwiki?.title ?? null;
    const dates = (e.claims?.P577 ?? []).map((c) => c.mainsnak?.datavalue?.value?.time).filter(Boolean);
    const years = dates.map((t) => Number(t.slice(1, 5))).filter((y) => y > 1950);
    g.annee = years.length ? Math.min(...years) : null;
    g.persos = (e.claims?.P674 ?? []).length;
    // Image de la fiche (P18), sinon logo (P154) : si l'article n'a pas d'image.
    g.fichier = [...(e.claims?.P18 ?? []), ...(e.claims?.P154 ?? [])].map((c) => c.mainsnak?.datavalue?.value).find((v) => typeof v === 'string') ?? null;
  }
  await sleep(300);
}

// 3. Personnages « présents dans » le jeu (P1441), comptés par la recherche de Wikidata.
for (const g of games.values()) {
  const d = await get(API, { action: 'query', list: 'search', srsearch: `haswbstatement:P1441=Q${g.q} haswbstatement:P31=Q1569167|P31=Q95074|P31=Q15632617`, srlimit: 1, srprop: '', format: 'json' }).catch(() => null);
  g.persos += d?.query?.searchinfo?.totalhits ?? 0;
  await sleep(250);
}

// 4. Couvertures (images des articles Wikipédia, couvertures non libres comprises).
const withArticle = [...games.values()].filter((g) => g.en);
for (const batch of chunks(withArticle, 50)) {
  const d = await get(WIKI, { action: 'query', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: 400, pilicense: 'any', titles: batch.map((g) => g.en).join('|'), format: 'json', redirects: 1 });
  const norm = new Map([...(d.query.normalized ?? []), ...(d.query.redirects ?? [])].map((n) => [n.to, n.from]));
  for (const p of Object.values(d.query.pages)) {
    const src = p.thumbnail?.source?.split('?')[0];
    const title = norm.get(p.title) ?? p.title;
    const g = batch.find((x) => x.en === title || x.en === norm.get(title));
    if (g && imageOk(src)) g.image = src;
  }
  await sleep(300);
}

// 5. Sans image d'article : l'image ou le logo de la fiche, sur Wikimedia Commons.
for (const batch of chunks([...games.values()].filter((g) => !g.image && g.fichier), 50)) {
  const d = await get(COMMONS, { action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: 400, titles: batch.map((g) => `File:${g.fichier}`).join('|'), format: 'json' });
  const norm = new Map((d.query.normalized ?? []).map((n) => [n.to, n.from]));
  for (const p of Object.values(d.query.pages)) {
    const info = p.imageinfo?.[0];
    const src = (info?.thumburl ?? info?.url)?.split('?')[0];
    const file = (norm.get(p.title) ?? p.title).replace(/^File:/, '');
    for (const g of batch) if (g.fichier === file && imageOk(src)) g.image = src;
  }
  await sleep(300);
}

// [q, titre, année, popularité, nombre de personnages, couverture]
const out = [...games.values()].filter((g) => g.titre).map((g) => [g.q, g.titre, g.annee ?? null, g.liens, g.persos, g.image ?? null]);
writeFileSync('src/jeux/wikidata-jeux.json', JSON.stringify({ source: 'Wikidata et Wikipédia', genere: new Date().toISOString().slice(0, 10), jeux: out }) + '\n');
console.log(`${out.length} jeux, ${out.filter((g) => g[4] >= 3).length} avec au moins 3 personnages, ${out.filter((g) => g[5]).length} avec couverture`);

/* Vernissage — moteur du jeu (1 à 4 joueurs, solo par défaut), dérivé de Mind the Gap.
   Plateau = palette de peintre : anneau de 42 touches de couleur, 6 rayons, chef-d'œuvre au centre.
   Les questions viennent de questions/*.js, les légendes des tableaux de oeuvres.js. */
(() => {
"use strict";

const CATS = (window.CATEGORIES || []).slice(0, 6);
const QUESTIONS = window.QUESTIONS || [];
// affiché sous le titre : permet de voir si l'iPad a bien la dernière version
// (ligne créée ici et non dans index.html : le navigateur peut garder une ancienne page une dizaine de minutes)
document.querySelector(".sous-titre").innerHTML = `Le jeu des amateurs d’art<br><b id="nb-questions">${QUESTIONS.length.toLocaleString("fr-FR")} questions</b>`;
const Sons = window.Sons || new Proxy({}, { get: () => () => false });  // sons.js absent : silence
const OEUVRES = window.OEUVRES || {};
const TEINTES = {
  rouge: "#b8322a", bleu: "#2b5c9e", jaune: "#e0a526",
  vert: "#3d7f4f", violet: "#7c4a8d", orange: "#d9702b",
  noir: "#3a2a20", argent: "#7d7468", victoire: "#c9982e",
};
const ACCENTS = { // couleur lisible sur le crème de la carte
  rouge: "#a32a23", bleu: "#2b5c9e", jaune: "#85600c",
  vert: "#2f6a40", violet: "#6e3f7e", orange: "#a84f14",
  noir: "#3a2a20", argent: "#5a5247", victoire: "#85600c",
};
const NAVY = "#3a2a20";   // brun foncé : contours
const OR = "#d8b45a";
const CLE = "vernissage.v1";
const CLE_RECORD = "vernissage.record";
const CLE_NOMS = "vernissage.joueurs";
const MAX_JOUEURS = 4;
// couleurs des pions, choisies pour ne pas se confondre avec les 6 thèmes
const COULEURS_J = ["#ffffff", "#2b2b2b", "#ff7eb6", "#3fd0e0"];

/* ===================== géométrie du plateau ===================== */
const C = 500, N = 42;
const R_ANN_IN = 372, R_ANN_OUT = 468;      // voie de la ligne circulaire
const R_CASE_IN = 389, R_CASE_OUT = 451;    // partie colorée
const R_ANN = (R_CASE_IN + R_CASE_OUT) / 2;
const R_MED = 54;                            // médaillons des thèmes
const R_HUB = 96;
const RAYON_R = [308, 261, 214, 167, 120];   // centres des 5 cases de rayon
const deg = (a) => a * Math.PI / 180;
const pol = (r, a) => [C + r * Math.cos(deg(a)), C + r * Math.sin(deg(a))];
const angleAnneau = (i) => -90 + i * 360 / N;
const angleRayon = (k) => -90 + k * 60;

// nœuds : r0..r41 (anneau), s{k}_{j} (rayon k, j=1 près du médaillon … 5 près du centre), c
const NOEUDS = {};
function ajoute(id, x, y, type, cat) { NOEUDS[id] = { id, x, y, type, cat, voisins: [] }; }
function lie(a, b) { NOEUDS[a].voisins.push(b); NOEUDS[b].voisins.push(a); }

for (let i = 0; i < N; i++) {
  const [x, y] = pol(R_ANN, angleAnneau(i));
  const o = i % 7, k = Math.floor(i / 7);
  if (o === 0) ajoute("r" + i, x, y, "medaillon", k);
  else if (o === 3) ajoute("r" + i, x, y, "relance", null);
  else ajoute("r" + i, x, y, "normale", (k + o) % 6);
}
for (let i = 0; i < N; i++) lie("r" + i, "r" + ((i + 1) % N));
ajoute("c", C, C, "centre", null);
for (let k = 0; k < 6; k++) {
  for (let j = 1; j <= 5; j++) {
    const [x, y] = pol(RAYON_R[j - 1], angleRayon(k));
    ajoute(`s${k}_${j}`, x, y, "normale", (k + j) % 6);
  }
  lie("r" + 7 * k, `s${k}_1`);
  for (let j = 1; j < 5; j++) lie(`s${k}_${j}`, `s${k}_${j + 1}`);
  lie(`s${k}_5`, "c");
}

/* ===================== état ===================== */
let etat;
function nouveauJoueur(p, i) {
  return { nom: p.nom, couleur: COULEURS_J[i], pos: "c", segs: [false, false, false, false, false, false],
           tours: 1, bonnes: 0, ratees: 0, manques: [] };
}
function nouvelEtat(joueurs) {
  joueurs = joueurs && joueurs.length ? joueurs : [{ nom: "Joueur 1" }];
  return {
    joueurs: joueurs.map(nouveauJoueur), courant: 0,
    phase: "lancer", de: null,
    // les paquets continuent d'une partie à l'autre : on ne revoit une question qu'une fois le thème épuisé
    paquets: (etat && etat.paquets) || {}, rates: (etat && etat.rates) || {}, signature: signatureQuestions(), fini: false, gagnant: null,
  };
}
const J = () => etat.joueurs[etat.courant];          // joueur dont c'est le tour
const solo = () => etat.joueurs.length === 1;
function signatureQuestions() { return QUESTIONS.length + ":" + QUESTIONS.map(q => (q.q || "").length).join(","); }
function sauve() { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) {} }
function charge() {
  try {
    const e = JSON.parse(localStorage.getItem(CLE));
    if (e && Array.isArray(e.joueurs) && e.joueurs.length && e.joueurs.every(j => NOEUDS[j.pos] && Array.isArray(j.segs))) {
      if (e.signature !== signatureQuestions()) {   // questions modifiées : les numéros ont pu bouger
        e.paquets = {}; e.rates = {}; e.signature = signatureQuestions();
        e.joueurs.forEach(j => { j.manques = []; });
      }
      e.joueurs.forEach(j => { j.manques = j.manques || []; });
      e.paquets = e.paquets || {}; e.rates = e.rates || {};
      if (!(e.courant >= 0 && e.courant < e.joueurs.length)) e.courant = 0;
      if (e.phase !== "fin") e.phase = "lancer";  // on reprend toujours au lancer
      return e;
    }
  } catch (e) {}
  return null;
}

/* ===================== vérification des questions ===================== */
const choixDe = (q) => Array.isArray(q.choix) ? q.choix.map(String)
  : Array.isArray(q.faux) ? [String(q.reponse), ...q.faux.map(String)] : null;

function verifieQuestions() {
  const pbs = [];
  if (CATS.length !== 6) pbs.push(`Il faut exactement 6 thèmes dans questions.js (trouvé ${CATS.length}).`);
  const ids = new Set(CATS.map(c => c.id));
  CATS.forEach(c => { if (!TEINTES[c.couleur]) pbs.push(`Thème « ${c.nom} » : couleur « ${c.couleur} » inconnue (rouge, bleu, jaune, vert, violet, orange).`); });
  QUESTIONS.forEach((q, i) => {
    const ou = `Question n° ${i + 1}${q && q.q ? " (« " + String(q.q).slice(0, 40) + "… »)" : ""}`;
    if (!q || typeof q !== "object") { pbs.push(`${ou} : pas un objet { … }.`); return; }
    if (!ids.has(q.cat)) pbs.push(`${ou} : thème « ${q.cat} » inconnu.`);
    [q.image, q.apres, ...(q.tableaux ? choixDe(q) || [] : [])].filter(Boolean).forEach(o => { if (!OEUVRES[o]) pbs.push(`${ou} : œuvre « ${o} » inconnue.`); });
    if (q.detail && !(OEUVRES[q.image] || {}).de) pbs.push(`${ou} : pas de détail pour « ${q.image} ».`);
    if (q.probleme) pbs.push(`${ou} : ${q.probleme}.`);
    if (!q.q) pbs.push(`${ou} : texte « q » manquant.`);
    if (q.reponse === undefined || q.reponse === "") pbs.push(`${ou} : « reponse » manquante.`);
    const ch = choixDe(q);
    if (ch) {
      if (ch.length < 2) pbs.push(`${ou} : il faut au moins une mauvaise réponse dans « faux ».`);
      else if (!ch.includes(String(q.reponse))) pbs.push(`${ou} : la réponse « ${q.reponse} » n'est pas écrite à l'identique dans « choix ».`);
      else if (new Set(ch).size !== ch.length) pbs.push(`${ou} : deux réponses proposées sont identiques.`);
    }
  });
  CATS.forEach(c => { if (!QUESTIONS.some(q => q && q.cat === c.id)) pbs.push(`Aucune question pour ${c.nom}.`); });
  if (pbs.length) {
    const el = document.getElementById("alerte");
    el.innerHTML = `<b>questions.js — à corriger :</b><ul>${pbs.slice(0, 12).map(p => `<li>${esc(p)}</li>`).join("")}</ul>${pbs.length > 12 ? `… et ${pbs.length - 12} autres.` : ""}<button aria-label="Fermer">×</button>`;
    el.hidden = false;
    el.querySelector("button").onclick = () => { el.hidden = true; };
  }
}

/* ===================== dessin du plateau (palette de peintre) ===================== */
const svg = document.getElementById("plateau");

function secteur(r1, r2, a1, a2) {
  const [x1, y1] = pol(r2, a1), [x2, y2] = pol(r2, a2), [x3, y3] = pol(r1, a2), [x4, y4] = pol(r1, a1);
  return `M${x1},${y1} A${r2},${r2} 0 0 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 0 0 ${x4},${y4} Z`;
}
function teinte(cat) { return TEINTES[CATS[cat] && CATS[cat].couleur] || "#777"; }

function dessinePlateau() {
  let h = `<defs>
    <clipPath id="clip-disque"><circle cx="${C}" cy="${C}" r="487"/></clipPath>
    <clipPath id="clip-centre"><circle cx="${C}" cy="${C}" r="43"/></clipPath>
    <radialGradient id="g-bois" cx="42%" cy="36%" r="75%">
      <stop offset="0" stop-color="#d9ab74"/><stop offset=".6" stop-color="#bd8850"/><stop offset="1" stop-color="#8d5d31"/>
    </radialGradient>
    <linearGradient id="g-or" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f6e3a4"/><stop offset=".5" stop-color="#c79a3e"/><stop offset="1" stop-color="#8a6320"/>
    </linearGradient>
    <linearGradient id="g-brille" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity=".12"/>
    </linearGradient>
  </defs>`;
  // fond : palette de bois (ou décor img/plateau-fond.jpg s'il existe), veines, cadre doré
  let veines = "";
  for (let v = 0; v < 15; v++) { const y = 20 + v * 68; veines += `M0,${y} C250,${y - 46 + v % 3 * 24} 420,${y + 52} 640,${y + 6} S900,${y - 30} 1000,${y + 18}`; }
  h += `<g clip-path="url(#clip-disque)">
    <rect width="1000" height="1000" fill="url(#g-bois)"/>
    <path d="${veines}" fill="none" stroke="#7b4d25" stroke-width="3" opacity=".22"/>
    <g id="taches">${[[300, 385, 0], [610, 262, 1], [735, 500, 2], [625, 742, 3], [385, 735, 4], [262, 560, 5]].map(([x, y, k], n) =>
      `<path transform="translate(${x} ${y}) rotate(${n * 67}) scale(${1 + n % 3 * .18})" d="M-34,2 C-40,-22 -14,-36 6,-28 S40,-20 34,4 S14,34 -6,28 S-29,24 -34,2Z M46,-20 a7,7 0 1 0 .1,0Z M-46,26 a5,5 0 1 0 .1,0Z" fill="${teinte(k)}" opacity=".55"/>`).join("")}</g>
    <image id="decor" href="img/plateau-fond.jpg" x="8" y="8" width="984" height="984" preserveAspectRatio="xMidYMid slice"/>
  </g>
  <circle cx="${C}" cy="${C}" r="488" fill="none" stroke="url(#g-or)" stroke-width="15"/>
  <circle cx="${C}" cy="${C}" r="480" fill="none" stroke="${NAVY}" stroke-width="2" opacity=".6"/>`;

  // anneau : moulure dorée sur fond brun
  h += `<circle cx="${C}" cy="${C}" r="${R_ANN}" fill="none" stroke="${NAVY}" stroke-width="${R_ANN_OUT - R_ANN_IN}"/>
    <circle cx="${C}" cy="${C}" r="${R_ANN_IN + 5}" fill="none" stroke="url(#g-or)" stroke-width="6"/>
    <circle cx="${C}" cy="${C}" r="${R_ANN_OUT - 5}" fill="none" stroke="url(#g-or)" stroke-width="6"/>`;

  // cases de l'anneau
  const pas = 360 / N;
  for (let i = 0; i < N; i++) {
    const n = NOEUDS["r" + i];
    if (n.type === "medaillon") continue;
    const a = angleAnneau(i);
    const d = secteur(R_CASE_IN, R_CASE_OUT, a - pas / 2 + .7, a + pas / 2 - .7);
    if (n.type === "relance") {
      h += `<g class="case" data-n="${n.id}"><path class="forme" d="${d}" fill="#fff" stroke="#fff" stroke-width="3"/>
        <text x="${n.x}" y="${n.y}" font-size="25" text-anchor="middle" dominant-baseline="central" transform="rotate(${a + 90} ${n.x} ${n.y})">🎲</text></g>`;
    } else {
      h += `<g class="case" data-n="${n.id}"><path class="forme" d="${d}" fill="${teinte(n.cat)}" stroke="#fff" stroke-width="3"/>
        <path d="${d}" fill="url(#g-brille)" pointer-events="none"/></g>`;
    }
  }

  // les 6 rayons vers le centre
  for (let k = 0; k < 6; k++) {
    const a = angleRayon(k);
    const [x1, y1] = pol(R_ANN_IN - 2, a), [x2, y2] = pol(R_HUB - 4, a);
    h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${OR}" stroke-width="72"/>`;
    h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${NAVY}" stroke-width="62"/>`;
    for (let j = 1; j <= 5; j++) {
      const n = NOEUDS[`s${k}_${j}`];
      h += `<g class="case" data-n="${n.id}" transform="rotate(${a + 90} ${n.x} ${n.y})">
        <rect class="forme" x="${n.x - 25}" y="${n.y - 20}" width="50" height="40" rx="7" fill="${teinte(n.cat)}" stroke="#fff" stroke-width="3"/>
        <rect x="${n.x - 25}" y="${n.y - 20}" width="50" height="40" rx="7" fill="url(#g-brille)" pointer-events="none"/></g>`;
    }
  }

  // les 6 toiles : cadre doré, couleur du thème
  for (let k = 0; k < 6; k++) {
    const n = NOEUDS["r" + 7 * k];
    const cat = CATS[k] || {};
    h += `<g class="case medaillon" data-n="${n.id}">
      <circle cx="${n.x}" cy="${n.y}" r="${R_MED + 9}" fill="url(#g-or)" stroke="${NAVY}" stroke-width="4"/>
      <circle class="forme" cx="${n.x}" cy="${n.y}" r="${R_MED - 3}" fill="${teinte(k)}" stroke="#fff" stroke-width="3"/>
      <circle cx="${n.x}" cy="${n.y}" r="${R_MED - 3}" fill="url(#g-brille)" pointer-events="none"/>
      <text x="${n.x}" y="${n.y + 2}" font-size="40" text-anchor="middle" dominant-baseline="central">${esc(cat.icone || "★")}</text>
      <g id="m-ok-${k}" opacity="0"><circle cx="${n.x + 40}" cy="${n.y - 40}" r="17" fill="#fff" stroke="${NAVY}" stroke-width="3"/>
        <path d="M${n.x + 32},${n.y - 40} l6,6 l11,-12" fill="none" stroke="#2f8a3b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>
    </g>`;
  }

  // centre = le chef-d'œuvre, entouré des 6 pigments
  h += `<g class="case" data-n="c">
    <circle class="forme" cx="${C}" cy="${C}" r="${R_HUB}" fill="#fbf6ea" stroke="${OR}" stroke-width="8"/>`;
  for (let k = 0; k < 6; k++) {
    const a = angleRayon(k);
    h += `<path id="hub-${k}" d="${secteur(52, 87, a - 30 + 2, a + 30 - 2)}" fill="${teinte(k)}" stroke="#fff" stroke-width="2" opacity=".2"/>`;
  }
  h += `<image href="img/oeuvres/joconde.jpg" x="${C - 47}" y="${C - 46}" width="94" height="140" preserveAspectRatio="xMidYMin slice" clip-path="url(#clip-centre)"/>
    <circle cx="${C}" cy="${C}" r="45" fill="none" stroke="url(#g-or)" stroke-width="7"/></g>`;

  h += `<g id="halos"></g>`;
  h += `<g id="pions"></g>`;
  svg.innerHTML = h;
  // pas de décor Gemini : on retire l'image pour garder la palette dessinée
  const decor = svg.querySelector("#decor");
  const test = new Image();
  test.onerror = () => decor.remove();
  test.onload = () => svg.querySelector("#taches").remove();
  test.src = "img/plateau-fond.jpg";

  svg.addEventListener("click", (ev) => {
    const g = ev.target.closest(".case");
    if (g && g.classList.contains("cible")) choisitDestination(g.dataset.n);
  });
}

/* ===================== jauge (la palette et ses 6 pigments) ===================== */
function dessineJauge() {
  const j = document.getElementById("jauge-svg");
  // positions des 6 touches de peinture sur la palette (dans l'ordre des thèmes)
  const P = [[150, 130], [262, 96], [374, 134], [424, 240], [118, 246], [146, 362]];
  const touche = "M-46,4 C-52,-30 -20,-48 8,-40 S54,-26 46,6 S18,46 -8,40 S-40,34 -46,4Z";
  let h = `<defs><linearGradient id="j-bois" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2b883"/><stop offset="1" stop-color="#a06c3a"/></linearGradient></defs>
    <path d="M262,24 C410,24 492,130 490,250 C488,330 436,346 384,338 C330,330 300,356 316,408 C332,462 300,490 242,488 C110,482 22,384 22,256 C22,120 126,24 262,24Z" fill="url(#j-bois)" stroke="${OR}" stroke-width="10"/>
    <ellipse cx="238" cy="424" rx="34" ry="27" fill="#1c120c" stroke="#7b4d25" stroke-width="5"/>`;
  P.forEach(([x, y], k) => {
    const t = `transform="translate(${x} ${y}) rotate(${k * 53})"`;
    h += `<g ${t}><path d="${touche}" fill="#000" opacity=".16"/><path id="j-${k}" class="vide" d="${touche}" fill="${teinte(k)}" stroke="#fff" stroke-width="3" stroke-opacity=".5"/>
      <path id="jb-${k}" class="vide" d="M-26,-6 C-22,-22 -6,-28 10,-26" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/></g>`;
  });
  j.innerHTML = h;

  document.getElementById("legende").innerHTML = CATS.map((c, k) =>
    `<li id="leg-${k}"><i style="background:${teinte(k)}"></i>${esc(c.icone || "")} ${esc(c.nom)}</li>`).join("");
}

function majAffichage(nouveauSeg) {
  const j = J();
  j.segs.forEach((ok, k) => {
    ["j-", "jb-"].forEach(p => {
      const el = document.getElementById(p + k);
      el.classList.toggle("vide", !ok);
      if (k === nouveauSeg) { el.classList.remove("gagne"); void el.getBBox(); el.classList.add("gagne"); }
    });
    document.getElementById("hub-" + k).setAttribute("opacity", ok ? "1" : ".2");
    document.getElementById("m-ok-" + k).setAttribute("opacity", ok ? "1" : "0");
    document.getElementById("leg-" + k).classList.toggle("ok", ok);
  });
  document.body.classList.toggle("multi", !solo());
  document.getElementById("c-tours").textContent = j.tours;
  document.getElementById("c-bonnes").textContent = j.bonnes;
  document.getElementById("c-ratees").textContent = j.ratees;
  document.querySelector("#c-tours + span").textContent = j.tours > 1 ? "tours" : "tour";
  document.getElementById("joueurs").innerHTML = solo() ? "" : etat.joueurs.map((x, i) =>
    `<li class="${i === etat.courant && etat.phase !== "fin" ? "actif" : ""}${etat.gagnant === i ? " gagnant" : ""}">
      <i class="pastille" style="background:${x.couleur}"></i><span class="nom">${esc(x.nom)}</span>
      <span class="mini">${x.segs.map((ok, k) => `<b style="${ok ? `background:${teinte(k)}` : ""}"></b>`).join("")}</span></li>`).join("");
  document.getElementById("jauge").title = `Pigments de ${j.nom}`;
  const rec = Number(localStorage.getItem(CLE_RECORD));
  document.getElementById("record").textContent = solo() && rec ? `Record en solo : partie gagnée en ${rec} tour${rec > 1 ? "s" : ""}` : "";
  const btn = document.getElementById("btn-de");
  btn.disabled = etat.phase !== "lancer";
  btn.classList.toggle("pret", etat.phase === "lancer");
}

// crée les pions (un par joueur)
function creePions() {
  document.getElementById("pions").innerHTML = etat.joueurs.map((x, i) =>
    `<g class="pion" id="pion-${i}"><g class="corps">
      <ellipse cx="3" cy="8" rx="40" ry="40" fill="#000" opacity=".25"/>
      <circle r="40" fill="${x.couleur}" stroke="${NAVY}" stroke-width="7"/>
      <circle r="27" fill="none" stroke="${NAVY}" stroke-width="2" opacity=".35"/>
      <text y="2" font-size="${solo() ? 34 : 32}" font-weight="700" fill="${x.couleur === "#2b2b2b" ? "#fff" : NAVY}"
        text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">${solo() ? "★" : i + 1}</text>
    </g></g>`).join("");
}

// place tous les pions ; plusieurs pions sur une même case s'écartent en cercle
function placePions() {
  const parCase = {};
  etat.joueurs.forEach((x, i) => (parCase[x.pos] = parCase[x.pos] || []).push(i));
  const calque = document.getElementById("pions");
  Object.entries(parCase).forEach(([id, liste]) => {
    const n = NOEUDS[id];
    liste.forEach((i, r) => {
      const ecart = liste.length > 1 ? (id === "c" ? 40 : 30) : 0;
      // écart perpendiculaire au rayon : côte à côte sur la case plutôt que sur les cases voisines
      const base = id === "c" ? -Math.PI / 2 : Math.atan2(n.y - C, n.x - C) + Math.PI / 2;
      const a = base + (2 * Math.PI * r) / liste.length;
      deplacePion(i, n.x + ecart * Math.cos(a), n.y + ecart * Math.sin(a));
    });
  });
  // le joueur courant passe au-dessus des autres
  const g = document.getElementById("pion-" + etat.courant);
  if (g) calque.appendChild(g);
}
function deplacePion(i, x, y) {
  const g = document.getElementById("pion-" + i);
  const actif = i === etat.courant;
  const s = solo() ? 0.9 : actif ? 0.78 : 0.6;
  g.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  g.classList.toggle("actif", actif && !solo());
}

function message(html) { document.getElementById("message").innerHTML = html; }

/* ===================== dé ===================== */
const POINTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function afficheDe(v) {
  const f = document.querySelector("#btn-de .faces");
  if (!f.children.length) f.innerHTML = "<i></i>".repeat(9);
  f.classList.toggle("vide", !v);
  [...f.children].forEach((el, i) => el.classList.toggle("on", !!v && POINTS[v].includes(i)));
}

function lance() {
  if (etat.phase !== "lancer") return;
  etat.phase = "roule";
  majAffichage();
  const btn = document.getElementById("btn-de");
  btn.classList.remove("roule"); void btn.offsetWidth; btn.classList.add("roule");
  Sons.de();
  let n = 0;
  const t = setInterval(() => {
    afficheDe(1 + Math.floor(Math.random() * 6));
    if (++n >= 8) {
      clearInterval(t);
      const v = 1 + Math.floor(Math.random() * 6);
      etat.de = v;
      afficheDe(v);
      proposeDestinations(v);
    }
  }, 65);
}

/* ===================== déplacements ===================== */
let chemins = {};
function destinations(depart, d) {
  const res = {};
  const marche = (id, chemin) => {
    if (chemin.length - 1 === d) { if (!res[id]) res[id] = chemin.slice(); return; }
    for (const v of NOEUDS[id].voisins) {
      if (chemin.includes(v)) continue;
      chemin.push(v); marche(v, chemin); chemin.pop();
    }
  };
  marche(depart, [depart]);
  // avec les 6 pigments, on peut s'arrêter au centre même si le dé dépasse
  if (J().segs.every(Boolean) && depart !== "c" && !res.c) {
    const prec = { [depart]: null }, file = [depart];
    while (file.length) {
      const u = file.shift();
      if (u === "c") break;
      for (const v of NOEUDS[u].voisins) if (!(v in prec)) { prec[v] = u; file.push(v); }
    }
    const ch = []; for (let u = "c"; u !== null; u = prec[u]) ch.unshift(u);
    if (ch.length - 1 <= d) res.c = ch;
  }
  return res;
}

function proposeDestinations(v) {
  chemins = destinations(J().pos, v);
  etat.phase = "choisir";
  majAffichage();
  const ids = Object.keys(chemins);
  // un voile assombrit le plateau ; une copie agrandie de chaque case jouable bat par-dessus le plateau
  const calque = document.getElementById("halos");
  calque.innerHTML = `<circle class="voile" cx="${C}" cy="${C}" r="495"/>`;
  ids.forEach(id => {
    const g = svg.querySelector(`.case[data-n="${id}"]`), n = NOEUDS[id];
    g.classList.add("cible");
    const copie = g.cloneNode(true);
    copie.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
    // contour qui suit la forme : sombre dehors, blanc dedans
    const forme = copie.querySelector("circle, .forme");
    ["contour-sombre", "contour-clair"].forEach(c => {
      const o = forme.cloneNode(); o.setAttribute("class", c); o.removeAttribute("stroke"); o.removeAttribute("stroke-width");
      copie.insertBefore(o, forme);
    });
    const place = (x, y) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "g"); e.setAttribute("transform", `translate(${x} ${y})`); return e; };
    const dehors = place(n.x, n.y), bat = place(0, 0), dedans = place(-n.x, -n.y);
    bat.setAttribute("class", "bat" + (n.type === "medaillon" || n.type === "centre" ? " grand" : ""));
    dedans.append(copie); bat.append(dedans); dehors.append(bat); calque.append(dehors);
  });
  Sons.cible();
  message(solo() ? `Vous avez fait <b>${v}</b>. Touchez une case éclairée.` : `${qui()}<b>${v}</b> ! Touche une case éclairée.`);
}

function effaceCibles() {
  document.getElementById("halos").innerHTML = "";
  svg.querySelectorAll(".case.cible").forEach(g => g.classList.remove("cible"));
}

function choisitDestination(id) {
  if (etat.phase !== "choisir" || !chemins[id]) return;
  const chemin = chemins[id];
  effaceCibles();
  etat.phase = "marche";
  message("…");
  const i0 = etat.courant;
  const g = document.getElementById("pion-" + i0);
  let i = 1;
  const pas = () => {
    if (i >= chemin.length) { J().pos = id; sauve(); placePions(); setTimeout(() => arrive(id), 250); return; }
    const n = NOEUDS[chemin[i]];
    deplacePion(i0, n.x, n.y);
    g.classList.remove("saute"); void g.getBBox(); g.classList.add("saute");
    Sons.pas();
    i++;
    setTimeout(pas, 210);
  };
  pas();
}

/* ===================== questions ===================== */
function melange(t) { for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; }

// une question ratée repasse en fin de paquet : elle revient quand les autres du thème sont passées.
// Une seule fois par tour de paquet ; sinon (ou s'il ne reste presque plus de cartes) elle attend la fin du paquet suivant.
function remetEnFin(cle, idx) {
  const p = etat.paquets[cle] || (etat.paquets[cle] = []);
  const r = etat.rates[cle] || (etat.rates[cle] = { remis: [], attente: [] });
  if (p.length >= 10 && !r.remis.includes(idx)) { p.unshift(idx); r.remis.push(idx); }
  else if (!r.attente.includes(idx)) r.attente.unshift(idx);
}

function tireQuestion(k) {
  const id = CATS[k].id;
  const cle = id;
  let p = etat.paquets[cle];
  let remelange = false;
  if (!p || !p.length) {
    const tous = QUESTIONS.map((q, i) => (q && q.cat === id ? i : -1)).filter(i => i >= 0);
    if (!tous.length) return { q: null };
    remelange = !!p;   // le paquet existait et a été épuisé
    const fin = (etat.rates[cle] || { attente: [] }).attente;   // ratées du paquet précédent : tout au fond
    p = etat.paquets[cle] = fin.concat(melange(tous.filter(i => !fin.includes(i))));
    delete etat.rates[cle];
  }
  const idx = p.pop();
  const revision = !!(etat.rates[cle] && etat.rates[cle].remis.includes(idx));
  sauve();
  return { q: QUESTIONS[idx], idx, remelange, revision };
}

function arrive(id) {
  const n = NOEUDS[id];
  if (n.type === "relance") {
    etat.phase = "lancer"; sauve(); majAffichage();
    Sons.relance();
    message(`Case <b>🎲 Relance</b> : ${solo() ? "rejouez" : nomJ() + " rejoue"} !`);
    return;
  }
  if (n.type === "centre") {
    if (J().segs.every(Boolean)) {
      const k = Math.floor(Math.random() * 6);
      poseQuestion(k, { finale: true });
    } else {
      choixCategorie();
    }
    return;
  }
  poseQuestion(n.cat, { medaillon: n.type === "medaillon" });
}

const voile = document.getElementById("voile");
const carte = document.getElementById("carte");
const contenu = document.getElementById("carte-contenu");
const bandeau = document.getElementById("carte-bandeau");

// couleur : rouge…orange (thèmes), noir (réglages, centre), argent (règles), victoire
// L'illustration img/theme-<couleur>.jpg s'affiche dans le bandeau si elle existe.
function ouvreCarte(couleur, titre, html) {
  carte.style.setProperty("--accent", ACCENTS[couleur] || NAVY);
  carte.style.setProperty("--teinte", TEINTES[couleur] || NAVY);
  bandeau.style.backgroundImage = `url("img/theme-${couleur}.jpg")`;
  bandeau.innerHTML = titre;
  contenu.classList.remove("repondu");
  carte.classList.remove("avec-image");
  contenu.innerHTML = html;
  contenu.scrollTop = 0;
  voile.hidden = false;
  carte.style.animation = "none"; void carte.offsetWidth; carte.style.animation = "";
  Sons.carte();
}
function fermeCarte() { voile.hidden = true; carte.classList.remove("avec-image"); }
const titreBandeau = (icone, texte, sous) =>
  `<span class="b-icone">${esc(icone)}</span><span class="b-texte">${esc(texte)}</span>${sous ? `<span class="b-sous">${sous}</span>` : ""}`;

function choixCategorie() {
  etat.phase = "question"; majAffichage();
  ouvreCarte("noir", titreBandeau("🖼️", "Le chef-d’œuvre"), `<div class="carte-texte">
    <p style="text-align:center">${solo() ? "Il vous manque" : esc(J().nom) + ", il te manque"} encore des pigments.<br>Choisissez le thème de la question :</p></div>
    <div class="choix">${CATS.map((c, k) => `<button data-k="${k}" style="border-left:2.4cqw solid ${teinte(k)}">${esc(c.icone)} ${esc(c.nom)}</button>`).join("")}</div>`);
  contenu.querySelectorAll(".choix button").forEach(b => b.onclick = () => poseQuestion(+b.dataset.k, {}));
}

function poseQuestion(k, opts) {
  etat.phase = "question"; majAffichage();
  const cat = CATS[k];
  const j = J();
  const { q, idx, remelange, revision } = tireQuestion(k);
  const etiquettes = [];
  if (opts.medaillon && !j.segs[k]) etiquettes.push("🎨 pigment à gagner");
  if (opts.finale) etiquettes.push("finale");
  if (revision) etiquettes.push("🔁 révision");
  if (!solo()) etiquettes.push(esc(j.nom));
  const titre = titreBandeau(cat.icone, cat.nom, etiquettes.join(" · "));

  if (!q) {
    ouvreCarte(cat.couleur, titre, `<p class="carte-q">Pas encore de question dans ce thème.</p>
      <p class="carte-info">Ajoutez-en dans questions.js. En attendant, la case est offerte.</p>
      <div class="boutons"><button class="btn-carte">Continuer</button></div>`);
    contenu.querySelector(".btn-carte").onclick = () => resultat(true, k, opts, null);
    return;
  }

  const note = remelange ? `<p class="carte-info">Toutes les questions de ce thème sont passées : on remélange le paquet.</p>` : "";
  const choix0 = choixDe(q);
  if (choix0) {
    const choix = melange(choix0.slice());
    const juste = String(q.reponse);
    ouvreCarte(cat.couleur, titre, `${note}${q.image ? vue(q.image, q.detail) : ""}<p class="carte-q">${typo(q.q)}</p>
      <div class="choix${q.tableaux ? " tableaux" : choix.every(c => c.length <= 24) ? " court" : ""}">${choix.map((c, i) => q.tableaux
        ? `<button data-i="${i}" aria-label="Tableau ${i + 1}"><img src="${src(c)}" alt=""><span class="cartel"></span></button>`
        : `<button data-i="${i}">${typo(c)}</button>`).join("")}</div>
      <div id="apres"></div>`);
    carte.classList.toggle("avec-image", !!(q.image || q.tableaux));
    const boutons = [...contenu.querySelectorAll(".choix button")];
    boutons.forEach(b => b.onclick = () => {
      const bon = choix[+b.dataset.i] === juste;
      contenu.classList.add("repondu");
      boutons.forEach(x => {
        const c = choix[+x.dataset.i];
        if (c === juste) x.classList.add("juste");
        else if (x === b) x.classList.add("faux");
        else if (!q.tableaux) x.hidden = true;
        if (q.tableaux) {   // après la réponse, chaque tableau montre son titre et s'agrandit au toucher
          const o = OEUVRES[c] || {};
          x.querySelector(".cartel").textContent = `${o.t}, ${o.a}`;
          x.onclick = () => agrandit(c);
        } else x.disabled = true;
      });
      bon ? Sons.bon() : Sons.faux();
      // le tableau entier (après un détail), ou l'œuvre dont on parle
      const o = q.image || q.apres;
      if (o) {
        const ancien = contenu.querySelector(".oeuvre");
        if (ancien) ancien.remove();
        contenu.insertAdjacentHTML("afterbegin", vue(o, false, true));
        carte.classList.add("avec-image");
      }
      const ap = document.getElementById("apres");
      ap.innerHTML = `${q.info ? `<p class="carte-info">💡 ${typo(q.info)}</p>` : ""}
        <div class="boutons"><span class="carte-verdict ${bon ? "ok" : "ko"}">${bon ? "Bravo !" : "Raté…"}</span><button class="btn-carte">Continuer</button></div>`;
      ap.querySelector(".btn-carte").onclick = () => resultat(bon, k, opts, idx);
      contenu.scrollTop = 0;
    });
  }
}

/* ===================== tableaux ===================== */
const src = (id, detail) => `img/${detail ? "details" : "oeuvres"}/${id}.jpg`;
// une œuvre sur la carte ; sa légende n'apparaît qu'après la réponse
function vue(id, detail, legende) {
  const o = OEUVRES[id] || {};
  return `<figure class="oeuvre"><img src="${src(id, detail)}" data-id="${esc(id)}" data-detail="${detail ? 1 : ""}" alt="${legende ? esc(o.t) : "Œuvre à identifier"}">
    ${legende ? `<figcaption><i>${esc(o.t)}</i>, ${esc(o.a)}, ${esc(o.d)}</figcaption>` : detail ? `<figcaption>Détail d’un tableau</figcaption>` : ""}</figure>`;
}
const loupe = document.getElementById("loupe");
function agrandit(id, detail) {
  const o = OEUVRES[id] || {};
  const connu = contenu.classList.contains("repondu");
  loupe.innerHTML = `<img src="${src(id, detail)}" alt="">${connu ? `<p><i>${esc(o.t)}</i>, ${esc(o.a)}, ${esc(o.d)}${o.c ? `<small>Photo : ${esc(o.c)}</small>` : ""}</p>` : ""}`;
  loupe.hidden = false;
}
loupe.onclick = () => { loupe.hidden = true; };
contenu.addEventListener("click", (ev) => {
  const im = ev.target.closest(".oeuvre img");
  if (im) agrandit(im.dataset.id, !!im.dataset.detail);
});

function credits() {
  const l = Object.values(OEUVRES).filter(o => o.c);
  ouvreCarte("argent", titreBandeau("📷", "Crédits"), `<div class="carte-texte credits">
    <p>Reproductions : Wikimedia Commons. Les tableaux sont dans le domaine public ; les photos ci-dessous sont sous licence libre (réduites, parfois recadrées).</p>
    <ul>${l.map(o => `<li><a href="${esc(o.p)}" target="_blank" rel="noopener">${esc(o.t)}</a> : ${esc(o.c)}${o.l ? ` (<a href="${esc(o.l)}" target="_blank" rel="noopener">licence</a>)` : ""}</li>`).join("")}</ul></div>
    <div class="boutons"><button class="btn-carte">Fermer</button></div>`);
  contenu.querySelector(".btn-carte").onclick = regles;
}

function resultat(bon, k, opts, idx) {
  fermeCarte();
  const j = J();
  let nouveau = null;
  if (idx !== null && idx !== undefined) {
    if (!bon) {
      remetEnFin(CATS[k].id, idx);
      if (!j.manques.includes(idx)) j.manques.push(idx);
    }
  }
  if (bon) {
    j.bonnes++;
    if (opts.finale) { return victoire(); }
    if (opts.medaillon && !j.segs[k]) { j.segs[k] = true; nouveau = k; setTimeout(Sons.bobine, 350); }
    const reste = j.segs.filter(s => !s).length;
    const rejoue = solo() ? "Rejouez." : `${nomJ()} rejoue.`;
    if (nouveau !== null) {
      message(reste ? `Pigment <b>${esc(CATS[k].nom)}</b> gagné ! Encore ${reste}. ${rejoue}`
                    : `Palette complète ! ${solo() ? "Rejoignez" : nomJ() + " doit rejoindre"} le <b>chef-d'œuvre</b> au centre pour la question finale.`);
    } else {
      message(j.segs.every(Boolean) ? `Bonne réponse ! Cap sur le <b>chef-d'œuvre</b> au centre. ${rejoue}` : `Bonne réponse : ${solo() ? "rejouez." : nomJ() + " rejoue."}`);
    }
  } else {
    j.ratees++;
    j.tours++;
    if (solo()) {
      message(opts.finale ? "Raté ! Ressortez et revenez au centre pour une autre question finale." : `Raté. Tour n° ${j.tours} : lancez le dé.`);
    } else {
      etat.courant = (etat.courant + 1) % etat.joueurs.length;
      setTimeout(Sons.tour, 900);
      message(`Raté${opts.finale ? " (question finale)" : ""}. ${qui()}à toi de jouer !`);
      placePions();
    }
  }
  etat.phase = "lancer";
  sauve();
  majAffichage(nouveau);
}

// la liste des questions ratées d'un joueur, pour réviser après la partie
function listeARevoir(x) {
  const l = (x.manques || []).map(i => QUESTIONS[i]).filter(Boolean).slice(-6);
  if (!l.length) return "";
  return `<p class="reg-titre">À revoir${solo() ? "" : " : " + esc(x.nom)}</p><ul class="a-revoir">${l.map(q => {
    const o = q.tableaux ? q.reponse : q.image || q.apres;
    const rep = q.tableaux ? `${OEUVRES[o].t}, ${OEUVRES[o].a}` : q.reponse;
    return `<li>${o ? `<img src="${src(o)}" alt="">` : ""}<span>${typo(q.q)} <b>${typo(rep)}</b></span></li>`;
  }).join("")}</ul>`;
}

function victoire() {
  const j = J();
  etat.phase = "fin"; etat.fini = true; etat.gagnant = etat.courant; sauve();
  setTimeout(Sons.victoire, 300);
  let corps;
  if (solo()) {
    const rec = Number(localStorage.getItem(CLE_RECORD));
    const record = !rec || j.tours < rec;
    if (record) localStorage.setItem(CLE_RECORD, j.tours);
    corps = `<p style="text-align:center">La palette est complète et le chef-d'œuvre est à vous !</p>
      <p style="text-align:center"><b>${j.tours}</b> tour${j.tours > 1 ? "s" : ""} · ${j.bonnes} bonnes réponses · ${j.ratees} ratées</p>
      ${record ? `<p class="carte-verdict ok">Nouveau record !</p>` : `<p class="carte-info">Record : ${rec} tours</p>`}`;
  } else {
    const classement = etat.joueurs.map((x, i) => ({ ...x, i }))
      .sort((a, b) => (b.i === etat.gagnant) - (a.i === etat.gagnant) || b.segs.filter(Boolean).length - a.segs.filter(Boolean).length || b.bonnes - a.bonnes);
    corps = `<p style="text-align:center">Palette complète et question finale réussie : bravo !</p>
      <ol class="classement">${classement.map(x => `<li><i class="pastille" style="background:${x.couleur}"></i>${esc(x.nom)}
        <span>${x.segs.filter(Boolean).length} 🎨 · ${x.bonnes} ✓</span></li>`).join("")}</ol>`;
  }
  corps += etat.joueurs.map(listeARevoir).join("");
  majAffichage();
  message(solo() ? "Partie gagnée !" : `${nomJ()} a gagné la partie !`);
  ouvreCarte("victoire", titreBandeau("🏆", solo() ? "Partie gagnée !" : "Victoire " + (/^[aeiouyhàâéèêëîïôöûü]/i.test(j.nom) ? "d’" : "de ") + j.nom + " !"),
    `<div class="carte-texte">${corps}</div>
    <div class="boutons"><button class="btn-carte">Nouvelle partie</button></div>`);
  contenu.querySelector(".boutons .btn-carte").onclick = () => { fermeCarte(); reglages(false); };
}

/* ===================== règles, nouvelle partie ===================== */
// dé ou pion en mouvement : on attend la fin avant d'ouvrir une carte
const enMouvement = () => etat.phase === "roule" || etat.phase === "marche";
function regles() {
  if (enMouvement()) return;
  ouvreCarte("argent", titreBandeau("📖", "Règles"), `<div class="carte-texte">
    <p>On part du <b>chef-d'œuvre</b>, au centre. Lancez le dé, puis touchez une case éclairée : on avance exactement du nombre indiqué, sans revenir en arrière.</p>
    <p>Chaque couleur est un thème. Bonne réponse : on rejoue. Mauvaise réponse : ${solo() ? "un tour de plus au compteur" : "la main passe au joueur suivant"}.</p>
    <p>Sur un grand <b>médaillon</b>, une bonne réponse donne le <b>pigment</b> de sa couleur pour votre palette. Les cases 🎲 font rejouer.</p>
    <p>Avec les 6 pigments, revenez au centre (pas besoin du compte exact) pour une question finale : ${solo() ? "c'est gagné" : "le premier qui y répond juste gagne"}.</p>
    <p>Touchez un tableau pour l'<b>agrandir</b>. Les questions ratées repassent <b>en fin de paquet</b>, après les autres questions du thème.</p></div>
    <div class="boutons"><button class="btn-carte discret" id="voir-credits">Crédits photo</button><button class="btn-carte" id="compris">Compris</button></div>`);
  contenu.querySelector("#voir-credits").onclick = credits;
  contenu.querySelector("#compris").onclick = () => { fermeCarte(); majAffichage(); };
}

// écran de début : nombre de joueurs (solo par défaut) et prénoms
function reglages(annulable) {
  let liste;
  try { liste = JSON.parse(localStorage.getItem(CLE_NOMS)); } catch (e) {}
  if (!Array.isArray(liste) || !liste.length) liste = [{ nom: "Joueur 1" }];
  liste = liste.map((p, i) => ({ nom: p.nom || "Joueur " + (i + 1) }));
  let n = 1;
  const avant = etat && etat.phase;
  if (etat) { etat.phase = "reglages"; majAffichage(); }
  const ligne = (i) => {
    const p = liste[i] || { nom: "Joueur " + (i + 1) };
    liste[i] = p;
    return `<div class="ligne-joueur"><i class="pastille" style="background:${COULEURS_J[i]}"></i>
      <input type="text" maxlength="14" value="${esc(p.nom)}" data-i="${i}" autocomplete="off" aria-label="Prénom du joueur ${i + 1}"></div>`;
  };
  ouvreCarte("noir", titreBandeau("🎨", "Nouvelle partie"), `
    <p class="reg-titre">Combien de joueurs ?</p>
    <div class="nb-joueurs">${Array.from({ length: MAX_JOUEURS }, (_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join("")}</div>
    <p class="reg-titre">Prénoms</p>
    <div class="noms"></div>
    <div class="boutons">${annulable ? `<button class="btn-carte discret" id="reg-annule">Annuler</button>` : ""}<button class="btn-carte" id="reg-ok">Jouer</button></div>`);
  const zone = contenu.querySelector(".noms");
  const lit = () => zone.querySelectorAll("input").forEach(x => { liste[+x.dataset.i].nom = x.value.trim() || "Joueur " + (+x.dataset.i + 1); });
  const affiche = () => {
    lit();
    zone.innerHTML = Array.from({ length: n }, (_, i) => ligne(i)).join("");
    contenu.querySelectorAll(".nb-joueurs button").forEach(b => b.classList.toggle("choisi", +b.dataset.n === n));
  };
  contenu.querySelectorAll(".nb-joueurs button").forEach(b => b.onclick = () => { n = +b.dataset.n; affiche(); });
  affiche();
  contenu.querySelector("#reg-ok").onclick = () => {
    lit();
    const choisis = liste.slice(0, n);   // les prénoms des autres joueurs restent mémorisés
    try { localStorage.setItem(CLE_NOMS, JSON.stringify(liste)); } catch (e) {}
    demarre(nouvelEtat(choisis));
    message(solo() ? "Nouvelle partie. Lancez le dé !" : `Nouvelle partie à ${n}. ${qui()}à toi de commencer !`);
  };
  if (annulable) contenu.querySelector("#reg-annule").onclick = () => { fermeCarte(); etat.phase = avant === "reglages" ? "lancer" : avant; majAffichage(); };
}

function nouvellePartie() {
  if (enMouvement()) return;
  const enCours = etat && !etat.fini && etat.joueurs.some(x => x.bonnes || x.ratees);
  if (enCours && !confirm("Abandonner la partie en cours et en commencer une nouvelle ?")) return;
  reglages(true);
}

function demarre(e) {
  etat = e;
  chemins = {}; effaceCibles(); fermeCarte();
  creePions(); placePions(); afficheDe(etat.de); sauve(); majAffichage();
}

// « Prénom : » coloré, ou rien en solo
function nomJ() { return `<b class="nom-j" style="--c:${J().couleur}">${esc(J().nom)}</b>`; }
function qui() { return solo() ? "" : nomJ() + ", "; }

// texte affiché sur les cartes : échappé + espaces insécables de la typographie française
function typo(s) {
  return esc(s).replace(/« /g, "«&nbsp;").replace(/ ([»?!:;])/g, "&nbsp;$1");
}
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/* ===================== démarrage ===================== */
dessinePlateau();
dessineJauge();
verifieQuestions();
const sauvee = charge();
if (sauvee) {
  demarre(sauvee);
  if (etat.phase === "fin") message("Partie terminée. Touchez « Nouvelle partie » pour rejouer.");
  else if (etat.joueurs.some(x => x.bonnes || x.ratees)) message(`Partie reprise. ${qui()}${solo() ? "Lancez" : "lance"} le dé.`);
} else {
  demarre(nouvelEtat());
  reglages(false);
}

document.getElementById("btn-de").onclick = lance;
document.getElementById("btn-regles").onclick = regles;
const btnSon = document.getElementById("btn-son");
const majSon = () => { const on = !window.Sons || Sons.actif(); btnSon.textContent = on ? "🔔" : "🔕"; btnSon.title = on ? "Couper les bruitages" : "Remettre les bruitages"; btnSon.setAttribute("aria-label", btnSon.title); };
btnSon.onclick = () => { if (window.Sons) Sons.bascule(); majSon(); };
majSon();
document.getElementById("btn-nouvelle").onclick = nouvellePartie;
document.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && etat.phase === "lancer" && voile.hidden) { e.preventDefault(); lance(); }
});
})();

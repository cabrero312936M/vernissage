/* Mind the Gap — sons du jeu, fabriqués à la volée avec la Web Audio API.
   Aucun fichier audio : rien à télécharger, ça marche hors ligne.
   Sur iPad, le son ne peut démarrer qu'après un premier toucher : on « réveille »
   le contexte audio au premier geste de l'utilisateur. */
(() => {
"use strict";

const CLE = "vernissage.son";
let actif = localStorage.getItem(CLE) !== "off";
let ctx = null, sortie = null, bruitBuf = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    sortie = ctx.createGain();
    sortie.gain.value = 0.55;
    sortie.connect(ctx.destination);
  }
  if (ctx.state !== "running") relance();   // « suspended », ou « interrupted » sur iPad
  return ctx;
}
function relance() { try { const p = ctx.resume(); if (p) p.catch(() => {}); } catch (e) {} }
// Quand on quitte le jeu, l'iPad coupe le contexte audio et ne le rend pas toujours : il reste « interrupted »,
// ou se dit « running » avec une horloge figée. On le ferme donc en partant ; le premier toucher au retour en crée un neuf.
let arret = 0, repere = null;
function ferme() {
  const c = ctx; ctx = sortie = bruitBuf = repere = null; arret = 0;
  if (c) try { const p = c.close(); if (p) p.catch(() => {}); } catch (e) {}
}
// à chaque geste (iOS n'autorise le son qu'à ce moment-là) : on réveille le contexte, ou on le remplace s'il est mort
function geste() {
  if (!actif) return;
  const t = performance.now();
  if (ctx) {
    const marche = ctx.state === "running";
    if (marche) arret = 0; else if (!arret) arret = t;
    const fige = marche && repere && t - repere.t > (repere.c ? 500 : 3000) && ctx.currentTime === repere.c;
    if (fige || (arret && t - arret > 1000)) ferme();
  }
  const c = audio();
  if (c && c.state === "running" && (!repere || t - repere.t > 500)) repere = { t: performance.now(), c: c.currentTime };   // l'horloge peut rester à 0 une bonne seconde au démarrage
}
["pointerdown", "touchstart", "pointerup", "touchend", "click", "keydown"].forEach(ev =>
  window.addEventListener(ev, geste, { capture: true, passive: true }));
document.addEventListener("visibilitychange", () => { if (document.hidden) ferme(); });
window.addEventListener("pagehide", ferme);

/* --- briques de base --- */
// note : fréquence f (Hz), départ t (s après maintenant), durée d, forme, volume, glissando vers f2
function note(f, t = 0, d = 0.2, forme = "sine", vol = 0.3, f2 = null, filtre = null) {
  const c = audio(); if (!c) return;
  const t0 = c.currentTime + t;
  const o = c.createOscillator(), g = c.createGain();
  o.type = forme;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, d / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  let dernier = o;
  if (filtre) {
    const fl = c.createBiquadFilter();
    fl.type = "lowpass"; fl.frequency.value = filtre;
    o.connect(fl); dernier = fl;
  }
  dernier.connect(g); g.connect(sortie);
  o.start(t0); o.stop(t0 + d + 0.05);
}
function bruit(t = 0, d = 0.1, vol = 0.3, type = "bandpass", f1 = 1000, f2 = null, q = 1) {
  const c = audio(); if (!c) return;
  if (!bruitBuf) {
    bruitBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = bruitBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t0 = c.currentTime + t;
  const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
  s.buffer = bruitBuf;
  fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f1, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  s.connect(fl); fl.connect(g); g.connect(sortie);
  s.start(t0, Math.random() * 0.5); s.stop(t0 + d + 0.05);
}
const NOTES = { C4: 261.6, E4: 329.6, G4: 392, A4: 440, C5: 523.3, D5: 587.3, E5: 659.3, F5: 698.5, G5: 784, A5: 880, C6: 1046.5, E3: 164.8, G3: 196, Eb3: 155.6 };

/* --- les sons du jeu --- */
const sons = {
  // dé qui roule dans la main puis tombe : claquements secs irréguliers
  de() {
    for (let i = 0; i < 8; i++) bruit(i * 0.065 + Math.random() * 0.02, 0.045, 0.35, "bandpass", 1800 + Math.random() * 1600, null, 3);
    bruit(0.54, 0.09, 0.5, "bandpass", 900, null, 2);
    note(180, 0.54, 0.08, "triangle", 0.25, 90);
  },
  // un pas du pion : petit « toc » boisé
  pas() { note(520, 0, 0.07, "triangle", 0.22, 260); bruit(0, 0.03, 0.12, "highpass", 3000); },
  // carte tirée : glissement de papier
  carte() { bruit(0, 0.28, 0.28, "bandpass", 600, 3500, 0.8); note(1200, 0.18, 0.08, "sine", 0.05, 1800); },
  // bonne réponse : arpège clair
  bon() { [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6].forEach((f, i) => note(f, i * 0.08, 0.35, "triangle", 0.22)); },
  // mauvaise réponse : « wah-wah » qui descend
  faux() {
    note(NOTES.G3, 0, 0.28, "sawtooth", 0.16, NOTES.Eb3 * 1.05, 900);
    note(NOTES.Eb3, 0.3, 0.5, "sawtooth", 0.16, NOTES.Eb3 * 0.85, 700);
  },
  // bobine gagnée : petite fanfare de cuivres
  bobine() {
    const f = [NOTES.G4, NOTES.C5, NOTES.E5, NOTES.G5];
    f.forEach((x, i) => { note(x, i * 0.11, i === 3 ? 0.6 : 0.16, "sawtooth", 0.13, null, 2400); note(x * 2, i * 0.11, i === 3 ? 0.6 : 0.16, "sine", 0.05); });
  },
  // victoire : fanfare plus longue avec accord final et roulement
  victoire() {
    const m = [[NOTES.C5, 0, 0.14], [NOTES.C5, 0.15, 0.14], [NOTES.C5, 0.3, 0.14], [NOTES.E5, 0.45, 0.3], [NOTES.D5, 0.78, 0.14], [NOTES.E5, 0.93, 0.14], [NOTES.G5, 1.08, 0.9]];
    m.forEach(([f, t, d]) => { note(f, t, d, "sawtooth", 0.13, null, 2600); note(f / 2, t, d, "triangle", 0.1); });
    [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6].forEach(f => note(f, 1.08, 1.2, "triangle", 0.08));
    for (let i = 0; i < 14; i++) bruit(1.08 + i * 0.05, 0.06, 0.12, "bandpass", 300, null, 1);
  },
  // case « Relance » : deux bips qui montent
  relance() { note(NOTES.A5, 0, 0.09, "square", 0.08, null, 3000); note(NOTES.E5 * 2, 0.1, 0.14, "square", 0.08, null, 3000); },
  // la main passe au joueur suivant : clochette douce
  tour() { note(NOTES.A5, 0, 0.9, "sine", 0.16); note(NOTES.A5 * 1.5, 0, 0.6, "sine", 0.05); },
  // cases accessibles : léger scintillement
  cible() { note(NOTES.E5 * 2, 0, 0.12, "sine", 0.06); note(NOTES.G5 * 2, 0.06, 0.14, "sine", 0.05); },
};

window.Sons = {};
Object.keys(sons).forEach(k => { window.Sons[k] = () => { if (actif) try { sons[k](); } catch (e) {} }; });
window.Sons.actif = () => actif;
window.Sons.bascule = () => {
  actif = !actif;
  localStorage.setItem(CLE, actif ? "on" : "off");
  if (actif) { audio(); sons.bon(); }
  return actif;
};
})();

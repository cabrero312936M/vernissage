/* =====================================================================
   VERNISSAGE — LES THÈMES ET LE FORMAT DES QUESTIONS
   =====================================================================
   Les questions sont dans questions/<thème>.js, UNE PAR LIGNE :

     Question ? | bonne réponse | faux | faux | faux | anecdote

   Le jeu mélange les réponses. Au début de la ligne, on peut ajouter :
     @perle  Question…    montre l'œuvre « perle » avec la question
     @@perle Question…    n'en montre qu'un détail (img/details/perle.jpg)
     #  Question…         les 4 réponses sont 4 œuvres à toucher (identifiants)
   Au début de l'anecdote :
     +perle Anecdote…     montre l'œuvre seulement après la réponse

   Les identifiants (perle, joconde…) sont ceux de outils/oeuvres.txt.
   À éviter dans le texte : le caractère | et l'accent grave seul (`).
   ===================================================================== */

// L'ordre compte : 1er = médaillon du haut, puis dans le sens des aiguilles d'une montre.
window.CATEGORIES = [
  { id: "anciens",   nom: "Maîtres anciens",  couleur: "rouge",  icone: "🏛️" },
  { id: "xix",       nom: "Le XIXe siècle",   couleur: "bleu",   icone: "🌅" },
  { id: "moderne",   nom: "Art moderne",      couleur: "jaune",  icone: "🎨" },
  { id: "sculpture", nom: "Sculpture", couleur: "vert",  icone: "🗿" },
  { id: "vies",      nom: "Vies d’artistes",  couleur: "violet", icone: "🕵️" },
  { id: "musees",    nom: "Musées", couleur: "orange", icone: "🔍" },
];

window.QUESTIONS = [];
window.questions = function (cat, texte) {
  texte.split("\n").map(l => l.trim()).filter(Boolean).forEach(ligne => {
    const p = ligne.replace(/'/g, "’").split("|").map(x => x.trim());
    const q = { cat, q: p[0], reponse: p[1], faux: p.slice(2, 5), info: p[5] };
    if (p.length !== 6) q.probleme = `il faut 6 parties séparées par | (trouvé ${p.length})`;
    let m;
    if ((m = q.q.match(/^(@@?)(\w+)\s+(.*)$/))) { q.image = m[2]; q.detail = m[1] === "@@"; q.q = m[3]; }
    else if ((m = q.q.match(/^#\s+(.*)$/))) { q.tableaux = true; q.q = m[1]; }
    if ((m = (q.info || "").match(/^\+(\w+)\s+(.*)$/))) { q.apres = m[1]; q.info = m[2]; }
    window.QUESTIONS.push(q);
  });
};

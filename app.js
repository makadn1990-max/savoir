/* Le Tour du Savoir — app iPad hors ligne.
   Tout est stocké sur l'appareil : progression dans localStorage, dessins du carnet dans IndexedDB.
   Écrans (navigation par #) : #/ accueil · #/semaine/N · #/lecon/sN-L[/etape] · #/revision · #/carnet[/clé] */
"use strict";
const W = window.CONTENU;
const VERSION = (document.currentScript && new URL(document.currentScript.src).searchParams.get("v")) || "dev";
const COUL = { soc: "var(--soc)", monde: "var(--monde)", esprit: "var(--esprit)", sci: "var(--sci)", vie: "var(--vie)" };
const FAM = { soc: "Société & pouvoir", monde: "Le monde", esprit: "L'esprit", sci: "Sciences", vie: "Art de vivre" };
const JOURS = { Lun: "Lundi", Mar: "Mardi", Mer: "Mercredi", Jeu: "Jeudi", Ven: "Vendredi" };
const ETAPES = [["histoire", "Histoire"], ["metaphore", "Métaphore"], ["quotidien", "Au quotidien"], ["mots", "Mots du jour"], ["quiz", "Quiz"]];
const INTERVALLES = [1, 2, 4, 8, 16, 32]; // jours avant la prochaine révision, selon la « boîte » du mot
const LECONS = W.flatMap((w, i) => w.lecons.map((l, j) => ({ ...l, w: i, j })));
const PAR_ID = Object.fromEntries(LECONS.map(l => [l.id, l]));
const $ = s => document.querySelector(s);
const cleValide = k => !!PAR_ID[k] || /^defi-s([1-9]|1[0-8])$/.test(k);
const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pad = n => String(n).padStart(2, "0");
const jour = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plusJours = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return jour(x); };

/* ---------- Progression (localStorage) ---------- */
const CLE = "tds.v1";
// Ne garde que des valeurs attendues : protège l'app contre une sauvegarde abîmée ou modifiée.
const DATE = /^\d{4}-\d{2}-\d{2}$/, CLE_MOT = /^(s\d{1,2}-[1-5]):(fr|en)([0-2])$/;
function nettoyer(s) {
  const o = { done: {}, jours: {}, quiz: {}, mots: {}, vu: {} }; if (!s || typeof s !== "object") return o;
  const obj = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
  for (const [k, v] of Object.entries(obj(s.done))) if (PAR_ID[k] && DATE.test(v)) o.done[k] = v;
  for (const k of Object.keys(obj(s.jours))) if (DATE.test(k)) o.jours[k] = true;
  for (const [k, v] of Object.entries(obj(s.quiz))) if (PAR_ID[k] && Array.isArray(v)) o.quiz[k] = v.slice(0, 2).map(x => x === 0 || x === 1 ? x : null);
  for (const [k, v] of Object.entries(obj(s.mots))) { const m = CLE_MOT.exec(k); if (m && PAR_ID[m[1]] && v && Number.isInteger(v.box) && v.box >= 0 && v.box < INTERVALLES.length && DATE.test(v.due)) o.mots[k] = { box: v.box, due: v.due }; }
  for (const [k, v] of Object.entries(obj(s.vu))) if (PAR_ID[k] && Number.isInteger(v) && v >= 0 && v <= 4) o.vu[k] = v;
  return o;
}
function charger() { try { return nettoyer(JSON.parse(localStorage.getItem(CLE))); } catch (e) { return nettoyer(null); } }
let S = charger();
function sauver() { try { localStorage.setItem(CLE, JSON.stringify(S)); } catch (e) { toast("Espace plein : impossible d'enregistrer"); } }
const nbFaites = w => W[w].lecons.filter(l => S.done[l.id]).length;
const prochaine = () => LECONS.find(l => !S.done[l.id]) || null;
const cleMot = (id, lang, i) => `${id}:${lang}${i}`;
function motsDus() {
  const auj = jour();
  return Object.entries(S.mots).filter(([, m]) => m.due <= auj).map(([k]) => k);
}
function motDepuisCle(k) {
  const [id, r] = k.split(":"); const lang = r.slice(0, 2), i = +r.slice(2); const l = PAR_ID[id];
  return l ? { ...l.mots[lang][i], lang, l } : null;
}
function marquerJour() { S.jours[jour()] = true; }
function terminerLecon(id) {
  const l = PAR_ID[id], avant = nbFaites(l.w);
  if (!S.done[id]) {
    S.done[id] = jour();
    ["fr", "en"].forEach(lang => l.mots[lang].forEach((_, i) => { const k = cleMot(id, lang, i); if (!S.mots[k]) S.mots[k] = { box: 0, due: plusJours(1) }; }));
  }
  marquerJour(); sauver();
  return avant < 5 && nbFaites(l.w) === 5;
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- Carnet (IndexedDB) ---------- */
const DB = new Promise((ok, ko) => {
  const r = indexedDB.open("tds", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("notes");
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
const idb = (mode, fn) => DB.then(db => new Promise((ok, ko) => { const t = db.transaction("notes", mode); const q = fn(t.objectStore("notes")); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error); }));
const lireNote = k => idb("readonly", s => s.get(k));
const ecrireNote = (k, blob) => idb("readwrite", s => blob ? s.put(blob, k) : s.delete(k));
const toutesNotes = () => DB.then(db => new Promise(ok => { const out = []; const c = db.transaction("notes").objectStore("notes").openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out.push([x.key, x.value]); x.continue(); } else ok(out); }; }));

/* ---------- Utilitaires d'interface ---------- */
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); }
function setTab(tab) { document.querySelectorAll("#nav .pill").forEach(a => a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")); }
function setHalos(c) { document.querySelectorAll("#halos i").forEach((i, k) => i.style.background = k === 0 && c ? c : ""); }
function modeCorps(m) { document.body.className = m || ""; }
const minutes = l => Math.max(5, Math.round(JSON.stringify(l).split(/\s+/).length / 130));

/* ---------- Accueil ---------- */
const POS = [[70, 540], [175, 450], [120, 330], [245, 250], [375, 305], [480, 205], [405, 95], [560, 60], [670, 135], [625, 270], [735, 345], [860, 280], [935, 160], [905, 430], [770, 495], [625, 445], [520, 545], [370, 585]];
function constellation(eclat) {
  const p = prochaine(), cur = p ? p.w : -1;
  let h = `<defs><filter id="glow" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="9"/></filter></defs>`;
  for (let i = 0; i < 17; i++) {
    const [a, b] = [POS[i], POS[i + 1]], lit = nbFaites(i) === 5;
    h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${lit ? "rgba(255,255,255,.45)" : "rgba(255,255,255,.12)"}" stroke-width="${lit ? 2 : 1.5}" ${lit ? "" : 'stroke-dasharray="3 7"'}/>`;
  }
  W.forEach((w, i) => {
    const [x, y] = POS[i], c = COUL[w.famille], n = nbFaites(i), on = n > 0 || i === cur, big = i === cur || (n > 0 && n < 5);
    h += `<a href="#/semaine/${i + 1}" aria-label="Semaine ${i + 1}, ${esc(w.theme)} : ${n} leçon${n > 1 ? "s" : ""} sur 5">`;
    h += `<circle class="hit" cx="${x}" cy="${y}" r="44" fill="transparent"/>`;
    if (n === 5) h += `<circle cx="${x}" cy="${y}" r="24" fill="${c}" opacity=".7" filter="url(#glow)"/><circle cx="${x}" cy="${y}" r="13" fill="${c}"/><circle cx="${x}" cy="${y}" r="5" fill="#fff"/>`;
    else if (big) {
      const C = 2 * Math.PI * 24;
      if (i === cur) h += `<circle class="pulse" cx="${x}" cy="${y}" r="24" fill="${c}"/>`;
      h += `<circle cx="${x}" cy="${y}" r="24" fill="#05060A" stroke="rgba(255,255,255,.15)" stroke-width="4"/><circle cx="${x}" cy="${y}" r="24" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - n / 5)}" transform="rotate(-90 ${x} ${y})"/><circle cx="${x}" cy="${y}" r="8" fill="${c}"/>`;
    } else h += `<circle cx="${x}" cy="${y}" r="8" fill="#2A2D38"/><circle cx="${x}" cy="${y}" r="3" fill="${c}" opacity=".7"/>`;
    if (eclat === i) h += `<circle class="eclat" cx="${x}" cy="${y}" r="24" fill="none" stroke="${c}" stroke-width="6"/>`;
    h += `<text class="num${on ? " on" : ""}" x="${x}" y="${y + (big ? 50 : 38)}" text-anchor="middle">${pad(i + 1)}</text><text class="lbl${on ? " on" : ""}" x="${x}" y="${y + (big ? 73 : 61)}" text-anchor="middle">${esc(w.theme)}</text></a>`;
  });
  return h;
}
function calendrier() {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth(), nb = new Date(y, m + 1, 0).getDate(), decal = (new Date(y, m, 1).getDay() + 6) % 7;
  let h = "", compte = 0;
  for (let k = 0; k < decal; k++) h += '<i class="x"></i>';
  for (let j = 1; j <= nb; j++) { const k = `${y}-${pad(m + 1)}-${pad(j)}`, f = !!S.jours[k]; if (f) compte++; h += `<i class="${f ? "f" : ""}${j === d.getDate() ? " t" : ""}" title="${j}"></i>`; }
  const mois = d.toLocaleDateString("fr-FR", { month: "long" });
  return { h, compte, mois: mois[0].toUpperCase() + mois.slice(1) };
}
function vueAccueil(eclat) {
  modeCorps(""); setTab("accueil"); setHalos();
  const p = prochaine(), total = Object.keys(S.done).length, dus = motsDus().length, cal = calendrier(), C = 2 * Math.PI * 27;
  const today = p ? `<article class="widget today" style="--c:${COUL[W[p.w].famille]}">
      <div class="eyebrow"><span class="dot"></span>Semaine ${pad(p.w + 1)} · ${JOURS[p.jour]}</div>
      <h2>${esc(p.titre)}</h2><p>${esc(p.accroche)}</p>
      <a class="btn primary" href="#/lecon/${p.id}">${total ? "Continuer" : "Commencer"} · ${minutes(p)} min</a></article>`
    : `<article class="widget today" style="--c:var(--monde)"><div class="eyebrow"><span class="dot"></span>Voyage terminé</div>
      <h2>Les 18 étoiles brillent ✦</h2><p>Dernier défi : le grand oral. Relie les 18 thèmes entre eux en 5 minutes.</p>
      <a class="btn primary" href="#/semaine/18">Voir le grand oral</a></article>`;
  $("#app").innerHTML = `<div class="page"><div class="accueil">
    <section class="sky" aria-label="Les 18 semaines du voyage"><h1 class="titre">Le Tour du Savoir</h1>
      <p class="sub">18 semaines, 18 étoiles. Chaque semaine terminée s'allume.</p>
      <svg viewBox="10 20 980 640" role="group" aria-label="Constellation des 18 semaines">${constellation(eclat)}</svg></section>
    <aside class="colonne">${today}
      <div class="row2">
        <article class="widget"><div class="eyebrow">Leçons</div><div class="ringw">
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="8"/>
          <circle cx="32" cy="32" r="27" fill="none" stroke="var(--monde)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - total / 90)}" transform="rotate(-90 32 32)" ${total ? "" : 'opacity="0"'}/></svg>
          <div class="big">${total}<small>/90</small></div></div><p class="small">${total * 6} mots appris</p></article>
        <article class="widget"><div class="eyebrow">À réviser</div><div class="big" style="margin-top:14px">${dus}<small>mot${dus > 1 ? "s" : ""}</small></div>
          ${dus ? `<a class="btn ghost small-btn" style="width:100%;margin-top:12px" href="#/revision">Réviser</a>` : `<p class="small">${Object.keys(S.mots).length ? "Rien à revoir aujourd'hui." : "Les mots de tes leçons reviendront ici."}</p>`}</article>
      </div>
      <article class="widget"><div class="eyebrow">${cal.mois}</div><div class="cal" aria-hidden="true">${cal.h}</div>
        <p class="small">${cal.compte} jour${cal.compte > 1 ? "s" : ""} d'apprentissage ce mois-ci</p></article>
    </aside></div></div>`;
}

/* ---------- Semaine ---------- */
function vueSemaine(n) {
  const w = W[n - 1]; if (!w) return go("#/");
  modeCorps(""); setTab("accueil"); setHalos(COUL[w.famille]);
  const fait = nbFaites(n - 1);
  $("#app").innerHTML = `<div class="page"><div class="semaine" style="--c:${COUL[w.famille]}">
    <a class="retour" href="#/">‹ Constellation</a>
    <header><div class="eyebrow"><span class="dot"></span>Semaine ${pad(n)} · ${FAM[w.famille]} · ${fait}/5</div>
      <h1 class="titre" style="margin-top:8px">${esc(w.theme)}</h1><p class="sub">${esc(w.pourquoi)}</p></header>
    <section class="card c-top">${w.lecons.map((l, j) => `<a class="lecon-row${S.done[l.id] ? " fait" : ""}" href="#/lecon/${l.id}">
      <span class="etat" aria-hidden="true">${S.done[l.id] ? "✓" : j + 1}</span>
      <div><b>${JOURS[l.jour]} · ${esc(l.titre)}</b><span>${esc(l.accroche)}</span></div><span aria-hidden="true">›</span></a>`).join("")}</section>
    <section class="card defi"><div class="eyebrow">Défi du vendredi</div><p>${esc(w.defi)}</p>
      <a class="btn ghost small-btn" href="#/carnet/defi-s${n}">✎ Répondre dans mon carnet</a></section>
    <details class="card vocab"><summary class="eyebrow" style="cursor:pointer;min-height:28px">Les 30 mots de la semaine</summary>
      ${w.lecons.map(l => `<h3 style="margin-top:18px;font-size:16px">${JOURS[l.jour]} · ${esc(l.titre)}</h3><dl>${["fr", "en"].flatMap(lg => l.mots[lg].map(m => `<div><dt><span class="lang">${lg.toUpperCase()}</span>${esc(m.mot)}</dt><dd>${esc(m.definition)}</dd></div>`)).join("")}</dl>`).join("")}
    </details></div></div>`;
}

/* ---------- Leçon ---------- */
let canvasActif = null;
function vueLecon(id, etape) {
  const l = PAR_ID[id]; if (!l) return go("#/");
  const w = W[l.w], c = COUL[w.famille]; let k = Math.min(4, Math.max(0, +etape || 0));
  modeCorps("lecture"); setHalos(c);
  S.vu[id] = Math.max(S.vu[id] || 0, k); sauver();
  $("#app").innerHTML = `
    <nav class="glassbar top" aria-label="Étapes de la leçon"><a class="back" href="#/semaine/${l.w + 1}" aria-label="Retour à la semaine">‹</a><div class="steps" id="steps"></div></nav>
    <div class="lecon" style="--c:${c}">
      <article class="card c-top" id="card" aria-live="polite"></article>
      <section class="notes" aria-label="Mes notes Apple Pencil">${outilsNotes(`Mes notes · ${JOURS[l.jour]}`, true)}<div class="paperwrap"><div class="paper" id="paper"><div class="ph" id="ph">Écris ou dessine ici<br>avec l'Apple Pencil</div><canvas id="cvl" width="900" height="1200" style="opacity:.28;pointer-events:none"></canvas><canvas id="cv" width="900" height="1200"></canvas></div></div></section>
    </div>
    <nav class="glassbar bottom" aria-label="Navigation dans la leçon">
      <button class="btn ghost" id="prev">‹ Précédent</button><button class="btn ghost notesbtn" id="notesbtn">✎ Notes</button><button class="btn primary" id="next"></button></nav>`;
  const e = esc, P = a => `<div class="read">${a.map(x => `<p>${e(x)}</p>`).join("")}</div>`;
  function corps() {
    switch (ETAPES[k][0]) {
      case "histoire": return P(l.histoire);
      case "metaphore": return P(l.metaphore);
      case "quotidien": return l.quotidien.map(x => `<div class="ex"><b>${e(x.titre)}</b><p>${e(x.texte)}</p></div>`).join("");
      case "mots": return `<div class="words">${["fr", "en"].flatMap(lg => l.mots[lg].map(m => `<div class="word"><span class="lang">${lg.toUpperCase()}</span><b>${e(m.mot)}</b><p>${e(m.definition)}</p><i>« ${e(m.exemple)} »</i></div>`)).join("")}</div><div class="retenir"><b>À retenir</b>${e(l.aRetenir)}</div>`;
      case "quiz": {
        const r = S.quiz[id] || [];
        return l.questions.map((q, i) => `<div class="q"><h3>${e(q.question)}</h3>${r[i] != null ? `<div class="ans">${e(q.reponse)}</div><div class="acts"><span class="verdict">${r[i] ? "✓ Je savais" : "↺ À revoir"}</span><button class="btn ghost small-btn" data-redo="${i}">Changer</button></div>`
          : `<div class="acts"><button class="btn ghost small-btn" data-show="${i}">Voir la réponse</button></div>`}</div>`).join("") + (S.done[id] ? `<p class="fin">Leçon terminée le ${new Date(S.done[id]).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}.</p>` : "");
      }
    }
  }
  function rendu() {
    $("#steps").innerHTML = ETAPES.map((s, i) => `<button class="st${i < k || (S.vu[id] || 0) > i ? " vu" : ""}" data-k="${i}" data-n="${i + 1}" ${i === k ? 'aria-current="step"' : ""} aria-label="${s[1]}"><span class="lab">${s[1]}</span></button>`).join("");
    $("#card").innerHTML = `<div class="step-eye">Semaine ${pad(l.w + 1)} · ${JOURS[l.jour]} · ${k + 1}/5 · ${ETAPES[k][1]}</div><h1>${esc(l.titre)}</h1><p class="hook">${esc(l.accroche)}</p>${corps()}`;
    $("#card").scrollTop = 0;
    $("#prev").style.display = k ? "" : "none";
    $("#next").textContent = k < 4 ? `Suivant : ${ETAPES[k + 1][1]} ›` : S.done[id] ? "Retour à la constellation" : "Terminer la leçon ✓";
    history.replaceState(null, "", `#/lecon/${id}/${k}`);
  }
  function aller(n) { k = n; S.vu[id] = Math.max(S.vu[id] || 0, k); sauver(); rendu(); }
  $("#app").onclick = ev => {
    const t = ev.target.closest("button"); if (!t) return;
    if (t.dataset.k) aller(+t.dataset.k);
    else if (t.id === "prev" && k > 0) aller(k - 1);
    else if (t.id === "next") {
      if (k < 4) aller(k + 1);
      else { const deja = !!S.done[id], semaineFinie = terminerLecon(id); if (!deja) toast(semaineFinie ? `Semaine ${l.w + 1} terminée : une étoile s'allume ✦` : "Leçon terminée ✓ +6 mots"); go("#/", { eclat: deja ? null : l.w }); }
    }
    else if (t.dataset.show) { (S.quiz[id] = S.quiz[id] || [])[+t.dataset.show] = null; const q = t.closest(".q"); t.parentNode.outerHTML = `<div class="ans">${esc(l.questions[+t.dataset.show].reponse)}</div><div class="acts"><button class="btn ok small-btn" data-rep="${t.dataset.show}:1">Je savais</button><button class="btn ko small-btn" data-rep="${t.dataset.show}:0">À revoir</button></div>`; q.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    else if (t.dataset.rep) { const [i, v] = t.dataset.rep.split(":"); (S.quiz[id] = S.quiz[id] || [])[+i] = +v; marquerJour(); sauver(); rendu(); }
    else if (t.dataset.redo) { S.quiz[id][+t.dataset.redo] = null; sauver(); rendu(); }
    else if (t.id === "notesbtn") document.body.classList.toggle("notes-open");
    else if (t.classList.contains("nclose")) document.body.classList.remove("notes-open");
  };
  let sx = null; const card = $("#card");
  card.addEventListener("touchstart", ev => { const t = ev.touches[0]; sx = ev.touches.length === 1 && t.touchType !== "stylus" && Date.now() - (window.dernierCrayon || 0) > 1500 ? [t.clientX, t.clientY] : null; }, { passive: true });
  card.addEventListener("touchend", ev => { if (!sx) return; const dx = ev.changedTouches[0].clientX - sx[0], dy = ev.changedTouches[0].clientY - sx[1]; sx = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) { if (dx < 0 && k < 4) aller(k + 1); else if (dx > 0 && k > 0) aller(k - 1); } });
  rendu();
  canvasActif = monterCarnet(id);
}

/* ---------- Dessin au stylet ---------- */
function outilsNotes(titre, fermer) {
  return `<div class="nhead"><div class="eyebrow">${esc(titre)}</div><div class="tools" role="group" aria-label="Outils">
    <button class="tool" data-outil="stylo" aria-pressed="true" aria-label="Stylo">✎</button>
    <button class="tool" data-outil="surligneur" aria-pressed="false" aria-label="Surligneur">▍</button>
    <button class="tool" data-outil="gomme" aria-pressed="false" aria-label="Gomme">⌫</button>
    <button class="tool" data-outil="effacer" aria-label="Tout effacer">🗑</button>
    ${fermer ? '<button class="tool nclose" aria-label="Fermer les notes">✕</button>' : ""}</div></div>`;
}
function monterCarnet(cle) {
  // desynchronized : le navigateur affiche les traits sans attendre le reste de la page (moins de latence)
  const cv = $("#cv"), cvl = $("#cvl"), ph = $("#ph"), ctx = cv.getContext("2d", { desynchronized: true }), lv = cvl.getContext("2d", { desynchronized: true });
  let outil = "stylo", modifie = false, minuteur = null, vide = true;
  // la feuille garde toujours le format 3:4 du dessin, quelle que soit la taille du panneau
  const paper = $("#paper"), wrap = paper.parentNode;
  const ajuster = () => { const cs = getComputedStyle(wrap), lw = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), lh = wrap.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom); if (lw <= 0 || lh <= 0) return; const w = Math.min(lw, lh * .75); paper.style.width = w + "px"; paper.style.height = w / .75 + "px"; };
  const ro = new ResizeObserver(ajuster); ro.observe(wrap); ajuster();
  for (const c of [ctx, lv]) { c.lineCap = "round"; c.lineJoin = "round"; }
  lireNote(cle).then(b => { if (!b) return; const img = new Image(); img.onload = () => { ctx.drawImage(img, 0, 0); ph.style.display = "none"; vide = false; URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(b); }).catch(() => {});
  let rect = null; const pt = e => [(e.clientX - rect.left) * cv.width / rect.width, (e.clientY - rect.top) * cv.height / rect.height];
  // Enregistrement discret : 1,5 s après le dernier trait, sans analyser l'image (aucune saccade entre deux mots)
  function sauverMaintenant() { if (!modifie) return; modifie = false; if (vide) ecrireNote(cle, null).catch(() => {}); else cv.toBlob(b => ecrireNote(cle, b).catch(() => toast("Impossible d'enregistrer le dessin")), "image/png"); }
  function enregistrer() { clearTimeout(minuteur); minuteur = setTimeout(sauverMaintenant, 1500); }

  // Rejet de la paume : on suit UN seul pointeur à la fois (son identifiant), et dès qu'un Apple Pencil
  // a été utilisé sur cet iPad, les doigts et la paume n'écrivent plus jamais (mémorisé d'une fois sur l'autre).
  let actif = null, avantTrait = null, file = [], image = 0;
  const stylo = () => localStorage.getItem("tds.stylet") === "1";
  const largeur = pr => outil === "gomme" ? 34 : 1.4 + Math.pow(pr, .8) * 5.2;
  // Dessin lissé : courbes entre les milieux des points (comme une vraie plume), largeur qui suit la pression en douceur
  function dessiner() {
    image = 0; if (!actif) return;
    const pts = actif.pts;
    for (const q of file) {
      pts.push(q);
      if (outil === "surligneur") continue;
      const n = pts.length; if (n < 3) continue;
      const [a, b, c] = [pts[n - 3], pts[n - 2], pts[n - 1]];
      const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
      const w = actif.w = actif.w * .6 + largeur(c[2]) * .4;
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(m1[0], m1[1]); ctx.quadraticCurveTo(b[0], b[1], m2[0], m2[1]); ctx.stroke();
    }
    file = [];
    if (outil === "surligneur" && pts.length > 1) { // tout le trait d'un coup, pour une couleur uniforme
      lv.clearRect(0, 0, cvl.width, cvl.height); lv.beginPath(); lv.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) lv.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      lv.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); lv.stroke();
    }
  }
  const planifier = () => { if (!image) image = requestAnimationFrame(dessiner); };
  function styleOutil() {
    ctx.globalCompositeOperation = outil === "gomme" ? "destination-out" : "source-over";
    ctx.strokeStyle = outil === "gomme" ? "#000" : "#F2F3F7"; ctx.globalAlpha = 1;
    lv.strokeStyle = "#F5E13B"; lv.lineWidth = 26; lv.lineCap = "round";
  }
  cv.addEventListener("pointerdown", ev => {
    ev.preventDefault();
    if (ev.pointerType === "pen") {
      window.dernierCrayon = Date.now();
      if (!stylo()) localStorage.setItem("tds.stylet", "1");
      // si une paume avait commencé un « trait » juste avant, on l'efface
      if (actif && actif.type !== "pen" && avantTrait) { ctx.putImageData(avantTrait, 0, 0); lv.clearRect(0, 0, cvl.width, cvl.height); actif = null; }
    } else if (stylo() || actif) return; // paume ou doigt : ignoré quand on écrit au crayon
    if (actif && actif.type === "pen") return; // un seul trait à la fois
    rect = cv.getBoundingClientRect(); styleOutil();
    avantTrait = ev.pointerType !== "pen" ? ctx.getImageData(0, 0, cv.width, cv.height) : null;
    const p = pt(ev), pr = ev.pointerType === "pen" ? (ev.pressure || .5) : .5;
    actif = { id: ev.pointerId, type: ev.pointerType, pts: [[p[0], p[1], pr]], w: largeur(pr) };
    if (outil !== "surligneur") { ctx.beginPath(); ctx.fillStyle = outil === "gomme" ? "#000" : "#F2F3F7"; ctx.arc(p[0], p[1], actif.w / 2, 0, 7); ctx.fill(); } // un point si on tapote
    try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
    ph.style.display = "none"; if (outil !== "gomme") vide = false;
  });
  cv.addEventListener("pointermove", ev => {
    if (!actif || ev.pointerId !== actif.id) return; // les mouvements de la paume ne touchent pas au trait du crayon
    ev.preventDefault();
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : []; // tous les points captés par le crayon (jusqu'à 240 par seconde)
    for (const e of (evs.length ? evs : [ev])) { const p = pt(e); file.push([p[0], p[1], actif.type === "pen" ? (e.pressure || .5) : .5]); }
    modifie = true; if (actif.type === "pen") window.dernierCrayon = Date.now();
    planifier();
  });
  const fin = ev => {
    if (!actif || ev.pointerId !== actif.id) return;
    if (image) { cancelAnimationFrame(image); } dessiner();
    const pts = actif.pts;
    if (outil !== "surligneur" && pts.length > 1) { const a = pts[pts.length - 2], b = pts[pts.length - 1]; ctx.lineWidth = actif.w; ctx.beginPath(); ctx.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    if (outil === "surligneur") { ctx.globalAlpha = .28; ctx.drawImage(cvl, 0, 0); ctx.globalAlpha = 1; lv.clearRect(0, 0, cvl.width, cvl.height); }
    actif = null; avantTrait = null; enregistrer();
  };
  cv.addEventListener("pointerup", fin); cv.addEventListener("pointercancel", fin);
  // la paume posée à côté de la feuille ne doit ni faire défiler, ni déclencher de loupe ou de menu
  const panneau = cv.closest(".notes");
  ["touchstart", "touchmove"].forEach(t => panneau.addEventListener(t, ev => { if (ev.target.closest(".paper")) ev.preventDefault(); }, { passive: false }));
  document.querySelectorAll(".tool[data-outil]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.outil === "effacer") { if (confirm("Effacer toute la page de notes ?")) { ctx.clearRect(0, 0, cv.width, cv.height); ph.style.display = ""; vide = true; modifie = true; sauverMaintenant(); } return; }
    outil = b.dataset.outil; document.querySelectorAll(".tool[data-outil]").forEach(x => x.dataset.outil !== "effacer" && x.setAttribute("aria-pressed", x === b));
  }));
  return { flush: () => { clearTimeout(minuteur); sauverMaintenant(); } };
}

/* ---------- Révision des mots ---------- */
function vueRevision() {
  modeCorps(""); setTab("revision"); setHalos();
  let file = motsDus().sort(() => Math.random() - .5).slice(0, 20); const total = file.length; let faits = 0, rates = new Set();
  function ecran() {
    if (!file.length) {
      const prochains = Object.values(S.mots).filter(m => m.due === plusJours(1)).length;
      $("#app").innerHTML = `<div class="page"><div class="revision"><div class="card vide">
        <div class="big">${total ? "✓" : "⟲"}</div>
        <h1 class="titre" style="font-size:28px">${total ? "Révision terminée" : Object.keys(S.mots).length ? "Rien à réviser aujourd'hui" : "Pas encore de mots à réviser"}</h1>
        <p class="sub">${total ? `${total} mot${total > 1 ? "s" : ""} revu${total > 1 ? "s" : ""}.` : ""} ${Object.keys(S.mots).length ? `Demain : ${prochains} mot${prochains > 1 ? "s" : ""}.` : "Termine une leçon : ses 6 mots reviendront ici dès le lendemain, puis de plus en plus espacés."}</p>
        <a class="btn ghost" style="margin-top:22px" href="#/">Retour à la constellation</a></div></div></div>`;
      return;
    }
    const k = file[0], m = motDepuisCle(k); if (!m) { file.shift(); delete S.mots[k]; sauver(); return ecran(); }
    $("#app").innerHTML = `<div class="page"><div class="revision" style="--c:${COUL[W[m.l.w].famille]}">
      <div><div class="eyebrow">Révision · ${faits + 1}/${total + rates.size}</div><div class="progress" style="margin-top:10px"><i style="width:${faits / (total + rates.size) * 100}%"></i></div></div>
      <div class="flash" id="flash" role="button" tabindex="0" aria-label="Retourner la carte">
        <div class="in"><div class="face"><span class="lang">${m.lang.toUpperCase()}</span><div class="mot">${esc(m.mot)}</div><p class="hint">Que veut dire ce mot ? Touche pour vérifier.</p></div>
        <div class="face dos"><span class="lang">${m.lang.toUpperCase()} · ${esc(m.mot)}</span><p class="def">${esc(m.definition)}</p><p class="exe">« ${esc(m.exemple)} »</p><p class="hint">Semaine ${m.l.w + 1} · ${esc(m.l.titre)}</p></div></div></div>
      <div class="rev-acts"><button class="btn ghost" id="ko" disabled>↺ À revoir</button><button class="btn primary" id="ok" disabled>✓ Je savais</button></div>
    </div></div>`;
    const fl = $("#flash"), retourner = () => { fl.classList.toggle("vu"); $("#ok").disabled = $("#ko").disabled = false; };
    fl.onclick = retourner; fl.onkeydown = ev => { if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); retourner(); } };
    $("#ok").onclick = () => { const x = S.mots[k]; if (!rates.has(k)) x.box = Math.min(x.box + 1, INTERVALLES.length - 1); x.due = plusJours(INTERVALLES[x.box]); file.shift(); faits++; marquerJour(); sauver(); ecran(); };
    $("#ko").onclick = () => { const x = S.mots[k]; x.box = 0; x.due = plusJours(1); rates.add(k); file.shift(); file.push(k); faits++; marquerJour(); sauver(); ecran(); };
  }
  ecran();
}

/* ---------- Carnet ---------- */
function nomCle(k) {
  if (k.startsWith("defi-s")) { const n = +k.slice(6); return [`Défi · Semaine ${n}`, W[n - 1] ? W[n - 1].theme : ""]; }
  const l = PAR_ID[k]; return l ? [l.titre, `Semaine ${l.w + 1} · ${JOURS[l.jour]}`] : [k, ""];
}
function vueCarnet() {
  modeCorps(""); setTab("carnet"); setHalos();
  $("#app").innerHTML = `<div class="page"><div class="carnet"><header><h1 class="titre">Mon carnet</h1><p class="sub">Toutes tes notes à l'Apple Pencil, leçon par leçon.</p></header>
    <div class="vignettes" id="vig"><p class="sub">Chargement…</p></div>
    <section class="widget sauvegarde"><div class="eyebrow">Sauvegarde</div>
      <p class="small">Version ${VERSION}. Tout est enregistré sur cet iPad, sans compte ni internet. Pour ne rien perdre en cas de changement d'iPad, exporte de temps en temps une copie dans l'app Fichiers.</p>
      <div class="acts"><button class="btn ghost small-btn" id="exp">Exporter ma progression</button><label class="btn ghost small-btn">Importer une sauvegarde<input type="file" id="imp" accept="application/json,.json" hidden></label></div></section>
  </div></div>`;
  toutesNotes().then(liste => {
    const ordre = k => k.startsWith("defi-s") ? (+k.slice(6)) * 10 + 9 : (() => { const l = PAR_ID[k]; return l ? (l.w + 1) * 10 + l.j : 999; })();
    liste = liste.filter(([k, b]) => cleValide(k) && b instanceof Blob).sort((a, b) => ordre(a[0]) - ordre(b[0]));
    $("#vig").innerHTML = liste.length ? liste.map(([k, b]) => { const [t, s] = nomCle(k); return `<a class="vignette" href="${k.startsWith("defi-s") ? `#/carnet/${k}` : `#/lecon/${k}`}"><img alt="" src="${URL.createObjectURL(b)}"><b>${esc(t)}</b><span>${esc(s)}</span></a>`; }).join("")
      : `<p class="sub">Ton carnet est vide. Pendant une leçon, écris dans le panneau de droite (ou touche « ✎ Notes » en portrait).</p>`;
  }).catch(() => { $("#vig").innerHTML = `<p class="sub">Impossible de lire le carnet sur cet appareil.</p>`; });
  $("#exp").onclick = exporter;
  $("#imp").onchange = ev => importer(ev.target.files[0]);
}
function vueNotePleine(cle) {
  if (!cleValide(cle)) return go("#/carnet");
  const [t, s] = nomCle(cle); modeCorps("plein"); setHalos();
  const n = cle.startsWith("defi-s") ? +cle.slice(6) : null, w = n && W[n - 1];
  $("#app").innerHTML = `<div class="plein-notes"><a class="retour" href="${n ? `#/semaine/${n}` : "#/carnet"}">‹ Retour</a>
    ${w ? `<div class="card" style="padding:16px 20px"><div class="eyebrow">${esc(t)} · ${esc(s)}</div><p style="font:18px/1.5 var(--read);margin-top:6px">${esc(w.defi)}</p></div>` : ""}
    <section class="notes">${outilsNotes(w ? "Ma réponse" : t, false)}<div class="paperwrap"><div class="paper" id="paper"><div class="ph" id="ph">Écris ici avec l'Apple Pencil</div><canvas id="cvl" width="900" height="1200" style="opacity:.28;pointer-events:none"></canvas><canvas id="cv" width="900" height="1200"></canvas></div></div></section></div>`;
  canvasActif = monterCarnet(cle);
}
async function exporter() {
  const notes = {};
  for (const [k, b] of await toutesNotes()) notes[k] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
  const blob = new Blob([JSON.stringify({ app: "tour-du-savoir", version: 1, date: new Date().toISOString(), progression: S, notes })], { type: "application/json" });
  const nom = `tour-du-savoir-${jour()}.json`, fichier = new File([blob], nom, { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) { try { await navigator.share({ files: [fichier], title: nom }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nom; document.body.appendChild(a); a.click(); a.remove();
}
async function importer(f) {
  if (!f) return;
  if (f.size > 50e6) return toast("Fichier trop gros");
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== "tour-du-savoir" || !d.progression || typeof d.progression !== "object") throw new Error("format");
    if (!confirm("Remplacer ta progression actuelle par cette sauvegarde ?")) return;
    S = nettoyer(d.progression); sauver();
    for (const [k, url] of Object.entries(d.notes || {})) {
      if (typeof url !== "string" || !url.startsWith("data:image/png;base64,")) continue;
      if (!cleValide(k)) continue;
      const bin = atob(url.slice(22)), oct = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) oct[i] = bin.charCodeAt(i);
      if (oct.length > 5e6 || oct[0] !== 0x89 || oct[1] !== 0x50 || oct[2] !== 0x4E || oct[3] !== 0x47) continue; // vraie image PNG, 5 Mo max
      await ecrireNote(k, new Blob([oct], { type: "image/png" }));
    }
    toast("Sauvegarde importée ✓"); vueCarnet();
  } catch (e) { toast("Ce fichier n'est pas une sauvegarde du Tour du Savoir"); }
}

/* ---------- Navigation ---------- */
let options = {};
function go(h, o) { options = o || {}; if (location.hash === h) route(); else location.hash = h; }
function route() {
  if (canvasActif) { canvasActif.flush(); canvasActif = null; }
  $("#app").onclick = null; document.body.classList.remove("notes-open");
  const p = location.hash.replace(/^#\/?/, "").split("/"), o = options; options = {};
  if (p[0] === "semaine") vueSemaine(+p[1]);
  else if (p[0] === "lecon") vueLecon(p[1], p[2]);
  else if (p[0] === "revision") vueRevision();
  else if (p[0] === "carnet" && p[1]) vueNotePleine(decodeURIComponent(p[1]));
  else if (p[0] === "carnet") vueCarnet();
  else vueAccueil(o.eclat);
}
addEventListener("hashchange", route);
addEventListener("pagehide", () => canvasActif && canvasActif.flush());
document.addEventListener("visibilitychange", () => document.hidden && canvasActif && canvasActif.flush());
route();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const avait = !!navigator.serviceWorker.controller; let fait = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait && !fait) { fait = true; location.reload(); } }); // nouvelle version : on recharge une fois
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {});
}

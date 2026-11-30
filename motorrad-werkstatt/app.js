"use strict";

/* ---------- Helpers ---------- */
const $ = (id) => document.getElementById(id);
const num = (id) => parseFloat($(id).value);
const fmt = (v, d = 1) => (isFinite(v) ? v.toLocaleString("de-AT", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–");
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  },
};
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function bindInputs(ids, fn) { ids.forEach((id) => $(id).addEventListener("input", fn)); fn(); }

/* ---------- Routing ---------- */
const views = [...document.querySelectorAll(".view")];
const navLinks = [...document.querySelectorAll(".nav a")];
function route() {
  const id = (location.hash || "#start").slice(1);
  const target = views.find((v) => v.id === id) ? id : "start";
  views.forEach((v) => (v.hidden = v.id !== target));
  navLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + target));
  document.querySelector(".nav").classList.remove("open");
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
document.querySelector(".menu-btn").addEventListener("click", (e) => {
  const nav = document.querySelector(".nav");
  nav.classList.toggle("open");
  e.currentTarget.setAttribute("aria-expanded", nav.classList.contains("open"));
});

/* ---------- Kurbeltrieb-Mathematik ---------- */
// Kolbenweg vom OT in mm bei Kurbelwinkel deg
function pistonDrop(deg, stroke, rod) {
  const r = stroke / 2, a = (deg * Math.PI) / 180;
  return r * (1 - Math.cos(a)) + rod - Math.sqrt(rod * rod - (r * Math.sin(a)) ** 2);
}
// Kurbelwinkel nach OT, bei dem der Kolben die Tiefe h erreicht (Binärsuche 0..180°)
function angleAtDrop(h, stroke, rod) {
  if (h <= 0 || h >= stroke) return NaN;
  let lo = 0, hi = 180;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (pistonDrop(mid, stroke, rod) < h) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
function portDuration(fromDeck, deck, stroke, rod) {
  const open = angleAtDrop(fromDeck - deck, stroke, rod);
  return { open, duration: 360 - 2 * open };
}

/* ---------- Porten ---------- */
let portState = { stroke: 54.5, rod: 110, deck: 0, aus: 27, ueb: 39 };
function updatePorting() {
  portState = { stroke: num("pHub"), rod: num("pPleuel"), deck: num("pDeck"), aus: num("pAus"), ueb: num("pUeb") };
  const { stroke, rod, deck, aus, ueb } = portState;
  const a = portDuration(aus, deck, stroke, rod);
  const u = portDuration(ueb, deck, stroke, rod);
  const blow = (a.duration - u.duration) / 2;
  $("rAus").textContent = isFinite(a.duration) ? fmt(a.duration) + "°" : "–";
  $("rUeb").textContent = isFinite(u.duration) ? fmt(u.duration) + "°" : "–";
  $("rVor").textContent = isFinite(blow) ? fmt(blow) + "°" : "–";

  let msg = "";
  if (!isFinite(a.duration) || !isFinite(u.duration)) msg = "Kanalhöhe muss zwischen Kolbenstellung im OT und Hub liegen.";
  else if (u.duration >= a.duration) msg = "⚠️ Überströmer öffnen vor dem Auslass – das funktioniert nicht. Auslass muss höher liegen.";
  else if (a.duration < 182) msg = "Charakter: Drehmoment / Touring. Gute Durchzugskraft von unten.";
  else if (a.duration < 194) msg = "Charakter: Sportlich. Mehr Leistung oben, braucht passenden Auspuff.";
  else msg = "Charakter: Renn-Abstimmung. Schmales Drehzahlband, Resonanzauspuff Pflicht.";
  if (isFinite(blow) && blow > 0 && blow < 22) msg += " Vorauslass sehr kurz – Abgas kann in die Überströmer zurückdrücken.";
  $("pCharakter").textContent = msg;
}
bindInputs(["pHub", "pPleuel", "pDeck", "pAus", "pUeb"], updatePorting);

/* Kolben-Simulation */
const canvas = $("engineCanvas");
const ctx = canvas.getContext("2d");
let simAngle = 0, running = true, lastT = 0;
function drawEngine() {
  const { stroke, rod, deck, aus, ueb } = portState;
  if (!(stroke > 0 && rod > stroke / 2)) return;
  const W = canvas.width, H = canvas.height;
  const cText = cssVar("--text"), cMuted = cssVar("--muted"), cSurf = cssVar("--surface-2"),
    cAus = cssVar("--aus"), cUeb = cssVar("--ueb"), cBg = cssVar("--surface");
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = cBg; ctx.fillRect(0, 0, W, H);

  const pistonH = stroke * 0.75;
  const scale = (H - 70) / (stroke + pistonH + deck + 6);
  const top = 30, cx = W / 2, bore = Math.min(170, W * 0.5), wall = 22;
  const yOf = (mm) => top + mm * scale;
  const cylBottom = yOf(stroke + pistonH + deck + 4);

  // Zylinderwände
  ctx.fillStyle = cSurf;
  ctx.fillRect(cx - bore / 2 - wall, top - 14, wall, cylBottom - top + 14);
  ctx.fillRect(cx + bore / 2, top - 14, wall, cylBottom - top + 14);
  ctx.fillRect(cx - bore / 2 - wall, top - 14, bore + 2 * wall, 14); // Kopf

  const drop = pistonDrop(simAngle, stroke, rod) + deck;
  const pistonTop = yOf(drop);

  // Kanäle
  const drawPort = (fromDeck, side, color) => {
    const y0 = yOf(fromDeck), y1 = yOf(stroke + deck + 2);
    const open = drop > fromDeck;
    const x = side < 0 ? cx - bore / 2 - wall : cx + bore / 2;
    ctx.fillStyle = color;
    ctx.globalAlpha = open ? 0.95 : 0.35;
    ctx.fillRect(x, y0, wall, Math.max(4, y1 - y0));
    ctx.globalAlpha = 1;
    ctx.fillStyle = cMuted; ctx.font = "11px system-ui";
    ctx.textAlign = side < 0 ? "right" : "left";
    ctx.fillText(open ? "offen" : "zu", side < 0 ? x - 6 : x + wall + 6, y0 + 12);
  };
  drawPort(aus, -1, cAus);
  drawPort(ueb, 1, cUeb);

  // Kolben
  ctx.fillStyle = cMuted;
  ctx.fillRect(cx - bore / 2 + 2, pistonTop, bore - 4, pistonH * scale);
  ctx.fillStyle = cText;
  ctx.fillRect(cx - bore / 2 + 2, pistonTop + 5, bore - 4, 2);
  ctx.fillRect(cx - bore / 2 + 2, pistonTop + 11, bore - 4, 2);
  // Kolbenbolzen + Pleuel-Andeutung
  const pinY = pistonTop + pistonH * scale * 0.55;
  ctx.beginPath(); ctx.arc(cx, pinY, 7, 0, Math.PI * 2); ctx.fillStyle = cBg; ctx.fill();
  const a = (simAngle * Math.PI) / 180;
  const crankY = Math.min(H - 12, cylBottom + 10);
  ctx.strokeStyle = cText; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, pinY); ctx.lineTo(cx + Math.sin(a) * 18, crankY - Math.cos(a) * 8); ctx.stroke();

  // Text
  ctx.fillStyle = cText; ctx.font = "600 13px system-ui"; ctx.textAlign = "left";
  ctx.fillText(`${Math.round(simAngle)}° n. OT · Kolben ${fmt(drop, 1)} mm`, 10, H - 8);
}
function tick(t) {
  if (running && !$("porten").hidden) {
    const dt = lastT ? t - lastT : 16;
    simAngle = (simAngle + dt * 0.09) % 360;
    $("simAngle").value = Math.round(simAngle);
    $("simAngleLabel").textContent = Math.round(simAngle) + "°";
    drawEngine();
  }
  lastT = t;
  requestAnimationFrame(tick);
}
$("simToggle").addEventListener("click", () => {
  running = !running;
  $("simToggle").textContent = running ? "Pause" : "Abspielen";
});
$("simAngle").addEventListener("input", (e) => {
  running = false; $("simToggle").textContent = "Abspielen";
  simAngle = +e.target.value;
  $("simAngleLabel").textContent = simAngle + "°";
  drawEngine();
});
["pHub", "pPleuel", "pDeck", "pAus", "pUeb"].forEach((id) => $(id).addEventListener("input", drawEngine));
requestAnimationFrame(tick);

/* ---------- Vergaser ---------- */
const throttleTips = [
  [12, "Leerlauf bis ⅛: Hier arbeiten Leerlaufdüse und Gemisch-/Luftschraube. Probleme hier? Erst Leerlaufsystem reinigen und Luftschraube einstellen."],
  [25, "⅛ bis ¼: Der Schieberausschnitt bestimmt das Gemisch. Größerer Ausschnitt (z. B. 3,0 → 3,5) = magerer."],
  [72, "¼ bis ¾: Düsennadel und Nadeldüse. Clip eine Kerbe tiefer (Nadel höher) = fetter."],
  [101, "¾ bis Vollgas: Die Hauptdüse dominiert. Größere Nummer = fetter. Mit Plug Chop prüfen."],
];
function updateThrottle() {
  const t = +$("throttle").value;
  $("throttleLabel").textContent = t + " %";
  const mainIdx = t < 12 ? 0 : t < 25 ? 1 : t < 72 ? 2 : 4;
  [...$("carbBands").children].forEach((el, i) => {
    el.classList.toggle("on", t >= +el.dataset.from && t <= +el.dataset.to);
    el.classList.toggle("main", i === mainIdx || (mainIdx === 2 && i === 3));
  });
  $("throttleAdvice").textContent = throttleTips.find(([lim]) => t < lim)[1];
}
bindInputs(["throttle"], updateThrottle);

const carbSymptoms = {
  idle_hang: { cause: "Leerlauf zu mager oder Falschluft.", fix: ["Ansaugstutzen/Vergaserflansch auf Risse prüfen (Bremsenreiniger-Test: Drehzahl ändert sich → Falschluft)", "Luftschraube ¼ Umdrehung hinein (fetter)", "Leerlaufdüse eine Nummer größer", "Gaszug-Spiel prüfen – Schieber muss ganz schließen"] },
  idle_die: { cause: "Leerlaufsystem verstopft oder Grundeinstellung falsch.", fix: ["Leerlaufdüse ausbauen und gegen das Licht halten, mit Druckluft ausblasen", "Schwimmerstand prüfen", "Leerlaufanschlag erhöhen und Gemischschraube neu einstellen"] },
  bog: { cause: "Übergang zu mager (Schieberausschnitt / Nadel) oder Beschleunigerpumpe.", fix: ["Schieber mit kleinerem Ausschnitt verwenden", "Clip eine Kerbe tiefer (Nadel höher)", "Bei Vergaser mit Beschleunigerpumpe: Pumpe und Membran prüfen"] },
  mid_4stroke: { cause: "Teillast zu fett.", fix: ["Clip eine Kerbe höher (Nadel tiefer = magerer)", "Nadeldüse eine Nummer kleiner", "Luftfilter auf Verschmutzung prüfen", "Choke ganz offen?"] },
  mid_ping: { cause: "Teillast zu mager – Gefahr für den Kolben!", fix: ["Sofort Clip eine Kerbe tiefer (fetter)", "Zündzeitpunkt prüfen (zu früh?)", "Benzin mit höherer Oktanzahl testen"] },
  top_breakup: { cause: "Vollgas zu fett oder Benzinversorgung reicht nicht.", fix: ["Hauptdüse eine Nummer kleiner testen", "Benzinhahn/-filter auf Durchfluss prüfen", "Schwimmerkammer-Entlüftung frei?", "Hinweis: Auch ein zu magerer Motor kann stottern – Kerzenbild entscheidet"] },
  top_flat: { cause: "Vollgas zu mager – Klemmergefahr!", fix: ["Hauptdüse sofort 2 Nummern größer", "Schwimmerstand zu niedrig?", "Falschluft am Ansaugstutzen prüfen"] },
  cold: { cause: "Kaltstart-System oder Grundgemisch.", fix: ["Choke/Starterventil-Funktion prüfen (Seilzug, Kolben)", "Starterdüse reinigen", "Zündkerze und Funke prüfen", "Altes Benzin? Schwimmerkammer entleeren"] },
};
$("carbSymptom").addEventListener("change", (e) => {
  const s = carbSymptoms[e.target.value];
  const box = $("carbResult");
  if (!s) { box.className = "result-box muted"; box.textContent = "Wähle ein Symptom, um mögliche Ursachen und Maßnahmen zu sehen."; return; }
  box.className = "result-box";
  box.innerHTML = `<strong>Wahrscheinliche Ursache:</strong> ${s.cause}<ul>${s.fix.map((f) => `<li>${f}</li>`).join("")}</ul>`;
});

// Luftdichte nach internationaler Standardatmosphäre
function airDensity(altM, tempC) {
  const p = 101325 * Math.pow(1 - 2.25577e-5 * altM, 5.25588);
  return p / (287.05 * (tempC + 273.15));
}
function updateJet() {
  const r0 = airDensity(num("jAlt0"), num("jT0"));
  const r1 = airDensity(num("jAlt1"), num("jT1"));
  const ratio = r1 / r0;
  const jet = num("jBase") * Math.sqrt(ratio);
  $("jDens").textContent = isFinite(ratio) ? (ratio >= 1 ? "+" : "") + fmt((ratio - 1) * 100) + " %" : "–";
  $("jNew").textContent = isFinite(jet) ? fmt(Math.round(jet / 2.5) * 2.5, 1).replace(",0", "") : "–";
}
bindInputs(["jBase", "jAlt0", "jT0", "jAlt1", "jT1"], updateJet);

/* ---------- Rechner ---------- */
function updateCompression() {
  const b = num("cBohr"), s = num("cHub"), vc = num("cBrenn"), aus = num("cAus");
  const area = (Math.PI / 4) * b * b;
  const vh = (area * s) / 1000;
  const vhEff = (area * Math.max(0, s - aus)) / 1000;
  $("cHubraum").textContent = fmt(vh, 1) + " cm³";
  $("cGeo").textContent = fmt((vh + vc) / vc, 1) + " : 1";
  $("cEff").textContent = aus > 0 && aus < s ? fmt((vhEff + vc) / vc, 1) + " : 1" : "–";
  // Näherung: Abdrehen verkleinert den Brennraum um eine Zylinderscheibe mit Bohrungsdurchmesser
  const vcNew = vc - (area * (num("cCut") || 0)) / 1000;
  $("cCutRes").textContent = vcNew > 0 ? fmt((vh + vcNew) / vcNew, 1) + " : 1" : "zu viel!";
}
bindInputs(["cBohr", "cHub", "cBrenn", "cAus", "cCut"], updateCompression);

function updateGearing() {
  const sek = num("gK") / num("gR");
  const total = num("gP") * num("gG") * sek;
  const v = (num("gN") / total) * (num("gU") / 1e6) * 60;
  $("gSek").textContent = fmt(sek, 2) + " : 1";
  $("gV").textContent = fmt(v, 0) + " km/h";
}
bindInputs(["gR", "gK", "gP", "gG", "gU", "gN"], updateGearing);

function updateMix() {
  $("mOil").textContent = fmt((num("mL") * 1000) / num("mR"), 0) + " ml";
}
bindInputs(["mL", "mR"], updateMix);

function updatePistonSpeed() {
  const v = (2 * num("kHub") * num("kN")) / 60000;
  $("kV").textContent = fmt(v, 1) + " m/s";
  $("kHint").textContent = !isFinite(v) ? "" : v < 18 ? "Unkritisch – typisch für Alltagsmotoren." :
    v < 23 ? "Sportlicher Bereich – Qualität von Kolben und Lager wichtig." :
    "Rennbereich – hoher Verschleiß, kurze Wartungsintervalle.";
}
bindInputs(["kHub", "kN"], updatePistonSpeed);

/* ---------- Anleitungen ---------- */
const guides = [
  { id: "vergaser-reinigen", title: "Vergaser reinigen", level: "Einsteiger", time: "1–2 h",
    tools: "Schraubendreher-Satz, Vergaserreiniger, Druckluft, Ultraschallbad (optional), neue Dichtungen",
    steps: ["Benzinhahn zu, Schwimmerkammer über Ablassschraube entleeren", "Gaszug aushängen, Vergaser ausbauen, Einbaulage fotografieren", "Schwimmerkammer abschrauben, Schwimmer und Nadelventil ausbauen", "Hauptdüse, Nadeldüse, Leerlaufdüse ausschrauben – Nummern notieren", "Gemischschraube: Umdrehungen bis Anschlag zählen und notieren, dann ausbauen", "Alle Teile in Reiniger/Ultraschallbad, Bohrungen mit Druckluft ausblasen (keinen Draht verwenden!)", "Nadelventil-Spitze auf Riefen prüfen, ggf. tauschen", "Schwimmerstand nach Handbuch einstellen", "Mit neuen Dichtungen zusammenbauen, Gemischschraube auf notierte Position", "Einbauen, Gaszug-Spiel prüfen, Probelauf"] },
  { id: "ventilspiel", title: "Ventilspiel einstellen (4T)", level: "Fortgeschritten", time: "1–3 h",
    tools: "Fühlerlehrensatz, Ring-/Steckschlüssel, Drehmomentschlüssel, ggf. Shim-Satz",
    steps: ["Nur bei kaltem Motor arbeiten (< 35 °C)", "Ventildeckel und Zündkerze ausbauen", "Kolben auf OT im Verdichtungstakt stellen (Markierung + beide Ventile geschlossen)", "Spiel mit Fühlerlehre messen: Lehre soll mit leichtem Widerstand gleiten", "Messwerte mit Sollwerten vergleichen und notieren", "Schraubeinstellung: Kontermutter lösen, einstellen, kontern, nachmessen", "Shim-Einstellung: Neue Shim-Dicke = alte Dicke + (Ist − Soll)", "Motor zwei Umdrehungen drehen und erneut messen", "Ventildeckel mit neuer Dichtung, Drehmoment beachten"] },
  { id: "kette", title: "Kette spannen & schmieren", level: "Einsteiger", time: "30 min",
    tools: "Ring-/Steckschlüssel, Lineal, Kettenreiniger, Kettenspray, Montageständer",
    steps: ["Motorrad gerade aufstellen (Herstellerangabe: Seitenständer oder Montageständer)", "Durchhang in der Mitte des unteren Trums messen, an mehreren Stellen (engste Stelle zählt)", "Steckachsmutter lösen", "Kettenspanner links und rechts gleichmäßig verstellen – Markierungen vergleichen", "Fluchtung prüfen, Achsmutter mit Drehmoment anziehen", "Durchhang erneut messen", "Kette reinigen, dann Spray auf die Innenseite der Rollen sprühen", "Ablüften lassen, überschüssiges Fett abwischen"] },
  { id: "bremsfluessigkeit", title: "Bremsflüssigkeit wechseln", level: "Fortgeschritten", time: "1 h",
    tools: "Ringschlüssel für Entlüfterschraube, Schlauch, Auffangflasche, DOT-Flüssigkeit lt. Deckel, Lappen",
    steps: ["Lack und Kunststoff abdecken – Bremsflüssigkeit greift Lack an!", "Behälter waagrecht stellen, Deckel öffnen, alte Flüssigkeit weitgehend absaugen", "Mit frischer Flüssigkeit auffüllen (richtige DOT-Klasse!)", "Schlauch auf Entlüfterschraube, Ende in Flasche", "Hebel ziehen, Schraube öffnen, schließen, Hebel loslassen – wiederholen", "Behälter nie leer werden lassen, sonst Luft im System", "Pumpen bis klare, neue Flüssigkeit kommt", "Entlüfterschraube mit Drehmoment schließen, Füllstand korrigieren", "Druckpunkt prüfen – erst bei festem Druckpunkt fahren!"] },
  { id: "zuendkerze", title: "Zündkerze prüfen & wechseln", level: "Einsteiger", time: "15 min",
    tools: "Zündkerzenschlüssel, Fühlerlehre/Drahtlehre, Drehmomentschlüssel",
    steps: ["Kerzenstecker abziehen, Umgebung mit Druckluft säubern", "Kerze herausdrehen und Kerzenbild beurteilen (siehe Diagnose)", "Elektrodenabstand der neuen Kerze prüfen", "Neue Kerze von Hand einschrauben, bis sie anliegt", "Neue Kerze mit Dichtring: ca. ½ Umdrehung nachziehen (oder Drehmoment lt. Hersteller)", "Stecker fest aufdrücken"] },
  { id: "steuerzeiten-messen", title: "Steuerzeiten mit Gradscheibe messen (2T)", level: "Profi", time: "1 h",
    tools: "Gradscheibe, Zeiger (Draht), Messuhr mit Kerzengewinde-Halter, Taschenlampe",
    steps: ["Gradscheibe auf der Kurbelwelle befestigen, Zeiger am Gehäuse fixieren", "Messuhr ins Kerzengewinde, OT exakt suchen", "OT-Methode: 1 mm vor und nach OT Winkel ablesen, Mitte = genauer OT", "Gradscheibe auf 0° = OT ausrichten", "Zylinder: Auslassöffnung mit Lampe beobachten, Winkel bei Öffnungsbeginn ablesen", "Steuerzeit = 360° − 2 × Öffnungswinkel", "Ebenso für Überströmer und (bei Kolbensteuerung) Einlass", "Ergebnisse in den Steuerzeiten-Rechner übertragen und vergleichen"] },
];
guides.push(
  { id: "zuendzeitpunkt", title: "Zündzeitpunkt mit Stroboskop prüfen", level: "Fortgeschritten", time: "45 min",
    tools: "Zündlichtpistole (Stroboskop), Kreide/weißer Lackstift, Drehzahlmesser",
    steps: ["Zündungsdeckel bzw. Kontrollschraube am Lichtmaschinendeckel öffnen", "Markierung am Rotor (F = Fire) und Gehäusemarke mit weißer Farbe nachziehen", "Stroboskop-Zange auf das Zündkabel klemmen (Pfeil Richtung Kerze)", "Motor warm laufen lassen, Leerlauf auf Sollwert", "Mit Stroboskop auf die Marken leuchten: F-Marke muss an der Gehäusemarke stehen", "Gas geben: Marke muss bis zur Frühverstellungsmarke wandern (Zündverstellung prüfen)", "Abweichung? Grundplatte/Pickup lösen, verdrehen, festziehen, erneut prüfen"] },
  { id: "quetschspalt", title: "Quetschspalt messen (2T)", level: "Fortgeschritten", time: "30 min",
    tools: "Lötzinn 1,5 mm, Messschieber oder Bügelmessschraube, Drehmomentschlüssel",
    steps: ["Zylinderkopf abnehmen, Kolben unter OT drehen", "Zwei Lötzinn-Stücke so biegen, dass sie über der Quetschkante liegen – in Kolbenbolzenrichtung", "Kopf aufsetzen und mit Solldrehmoment über Kreuz anziehen", "Motor langsam von Hand über OT drehen (nicht mehrfach!)", "Kopf abnehmen, Lötzinn an der dünnsten Stelle messen", "Mittelwert links/rechts mit Richtwert vergleichen", "Zu groß: Kopf abdrehen lassen oder dünnere Fußdichtung; zu klein: dickere Fußdichtung"] },
  { id: "membran", title: "Membranblock prüfen (2T)", level: "Einsteiger", time: "30 min",
    tools: "Schraubendreher, Fühlerlehre, Taschenlampe",
    steps: ["Vergaser und Ansaugstutzen abbauen", "Membranblock ausbauen, Dichtung notieren", "Gegen das Licht halten: Membranplättchen müssen dicht anliegen", "Spalt mit Fühlerlehre prüfen – max. ca. 0,2 mm", "Plättchen auf Risse, ausgefranste Kanten und Wellen prüfen", "Hubbegrenzer-Höhe kontrollieren (lt. Handbuch)", "Mit neuer Dichtung einbauen"] },
  { id: "sag", title: "Negativfederweg (Sag) einstellen", level: "Einsteiger", time: "45 min",
    tools: "Maßband, Helfer, Hakenschlüssel für Federvorspannung",
    steps: ["Motorrad aufbocken, Rad hängt frei – L1 messen (Achse bis Fixpunkt)", "Motorrad auf die Räder, leicht einfedern lassen und messen, dann leicht anheben und messen – Mittelwert = L2", "Fahrer in Fahrposition mit Ausrüstung aufsitzen lassen, L3 genauso messen", "Werte in den Sag-Rechner (Fahrwerk) eintragen", "Federvorspannung anpassen: mehr Vorspannung = weniger Sag", "Messung wiederholen bis der Zielwert passt", "Statischen Sag prüfen: zu wenig bei richtigem Fahrer-Sag → Feder zu weich"] },
  { id: "gabeloel", title: "Gabelöl wechseln (konventionelle Gabel)", level: "Fortgeschritten", time: "2–3 h",
    tools: "Montageständer, Steckschlüssel, Messbecher, Gabelöl, Lineal/Ölstandsspritze, Kabelbinder",
    steps: ["Vorderrad entlasten, Gabelverschlussschrauben oben lösen (Federvorspannung beachten!)", "Gabelholm ausbauen, Verschlussschraube abschrauben, Feder herausziehen", "Altes Öl ausgießen, Holm mehrfach pumpen bis leer", "Neues Öl einfüllen, Dämpfer und Holm pumpen zum Entlüften", "Holm ganz einschieben, Ölstand von oben messen (Luftpolster lt. Handbuch)", "Feder und Distanzhülse einsetzen, Verschlussschraube montieren", "Holm einbauen, Klemmschrauben mit Drehmoment anziehen", "Zweiten Holm genauso – beide müssen identisch sein!"] },
  { id: "synchronisieren", title: "Vergaser synchronisieren (Mehrzylinder)", level: "Fortgeschritten", time: "1 h",
    tools: "Unterdruck-Synchrontester (Uhren oder Säulen), Ventilator, Schraubendreher",
    steps: ["Ventilspiel und Zündung müssen vorher in Ordnung sein", "Tank abbauen und extern versorgen (Hilfstank)", "Unterdruckanschlüsse öffnen, Tester anschließen", "Motor warm laufen lassen, Ventilator gegen Überhitzung", "Leerlauf auf Sollwert, Vergaser 1 (Referenz) nicht verstellen", "Synchronschrauben zwischen den Vergasern drehen, bis alle Säulen gleich stehen", "Gas kurz aufziehen, zurückkommen lassen, erneut prüfen", "Anschlüsse wieder verschließen – Falschluft vermeiden!"] },
  { id: "steuerkette", title: "Steuerkette wechseln (4T, Einzylinder)", level: "Profi", time: "3–5 h",
    tools: "Werkstatthandbuch, Drehmomentschlüssel, Kettentrenn-/Nietwerkzeug (bei Endlos-Kette ggf. Kurbelgehäuse öffnen), Markierstift",
    steps: ["Motor auf OT im Verdichtungstakt stellen – Marken an Kurbelwelle und Nockenwellenrad prüfen", "Ventildeckel ab, Steuerkettenspanner entspannen und ausbauen", "Nockenwellenrad lösen, Kette abnehmen (Kette in Position halten!)", "Neue Kette auflegen bzw. mit Nietschloss einsetzen", "Markierungen exakt ausrichten, Rad montieren", "Spanner einbauen, Motor 2× von Hand durchdrehen", "Steuerzeiten-Marken erneut prüfen – stimmt alles, Deckel montieren"] },
  { id: "ventile-einschleifen", title: "Ventile einschleifen (4T)", level: "Profi", time: "2–4 h",
    tools: "Ventilfederspanner, Einschleifpaste (grob/fein), Saugstab, Bremsenreiniger, Tuschierfarbe",
    steps: ["Zylinderkopf ausbauen, Ventilfedern mit Spanner zusammendrücken, Keile entnehmen", "Ventile beschriften und in Reihenfolge ablegen", "Ventilsitz und -teller reinigen, Ventilschaft auf Verschleiß prüfen", "Etwas Einschleifpaste auf den Ventilteller-Sitz", "Ventil mit Saugstab hin und her drehen, öfter anheben und versetzen", "Bis eine gleichmäßige graue Ringfläche entsteht – erst grob, dann fein", "Paste restlos entfernen, Dichtheit mit Benzin im Brennraum prüfen", "Neue Ventilschaftdichtungen montieren, Ventile einbauen, Ventilspiel einstellen"] },
  { id: "laderegler", title: "Ladesystem prüfen", level: "Einsteiger", time: "30 min",
    tools: "Multimeter, ggf. Schaltplan",
    steps: ["Batterie-Ruhespannung messen (siehe Elektrik)", "Motor starten, bei ca. 5000 U/min Spannung an der Batterie messen (13,5–14,7 V)", "Zu niedrig: Stecker Lichtmaschine–Regler abziehen, AC-Spannung Phase–Phase messen", "Stator-Widerstand Phase–Phase und Phase–Masse messen", "Stator ok, Ladespannung trotzdem falsch → Laderegler defekt", "Stecker auf verbrannte/korrodierte Kontakte prüfen (häufigster Fehler!)"] },
);
const doneState = store.get("mw-guides", {});
function guideProgress(g) {
  const d = doneState[g.id] || [];
  return d.filter(Boolean).length / g.steps.length;
}
function updateTotalProgress() {
  const all = guides.reduce((s, g) => s + g.steps.length, 0);
  const done = guides.reduce((s, g) => s + (doneState[g.id] || []).filter(Boolean).length, 0);
  const pct = Math.round((done / all) * 100);
  $("totalProgressLabel").textContent = pct + " %";
  $("totalProgressBar").style.width = pct + "%";
}
function renderGuides() {
  const wrap = $("guides");
  wrap.innerHTML = "";
  guides.forEach((g) => {
    const el = document.createElement("details");
    el.className = "guide";
    const pct = Math.round(guideProgress(g) * 100);
    el.innerHTML = `
      <summary>
        <h3>${g.title}</h3>
        <span class="guide-meta">${g.level} · ${g.time}</span>
        <div class="bar"><span style="width:${pct}%"></span></div>
      </summary>
      <div class="guide-body">
        <p class="tools"><strong>Werkzeug:</strong> ${g.tools}</p>
        <p class="tools"><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(g.title + " Motorrad Anleitung")}" target="_blank" rel="noopener">▶ Videos zu diesem Thema suchen</a></p>
        ${g.steps.map((s, i) => `
          <label class="check ${doneState[g.id]?.[i] ? "done" : ""}">
            <input type="checkbox" data-g="${g.id}" data-i="${i}" ${doneState[g.id]?.[i] ? "checked" : ""}>
            <span>${s}</span>
          </label>`).join("")}
      </div>`;
    wrap.appendChild(el);
  });
}
$("guides").addEventListener("change", (e) => {
  const cb = e.target;
  if (!cb.dataset.g) return;
  const g = guides.find((x) => x.id === cb.dataset.g);
  doneState[g.id] = doneState[g.id] || [];
  doneState[g.id][+cb.dataset.i] = cb.checked;
  store.set("mw-guides", doneState);
  cb.closest(".check").classList.toggle("done", cb.checked);
  cb.closest("details").querySelector(".bar span").style.width = Math.round(guideProgress(g) * 100) + "%";
  updateTotalProgress();
});
renderGuides();
updateTotalProgress();

/* ---------- Diagnose ---------- */
const plugs = [
  { color: "#b5865a", title: "Rehbraun / hellbraun", text: "Optimal. Gemisch und Wärmewert passen." },
  { color: "#e9e6df", title: "Weiß / hellgrau", text: "Zu mager oder zu heiß. Größere Düse, Falschluft prüfen, ggf. kältere Kerze. Klemmergefahr!" },
  { color: "#2b2b2b", title: "Schwarz, trocken, rußig", text: "Zu fett. Kleinere Düse/Nadel höher clippen, Luftfilter und Choke prüfen." },
  { color: "linear-gradient(135deg,#1a1a1a 40%,#4a3b1f)", title: "Schwarz, ölig-nass", text: "4T: Öl im Brennraum (Ringe, Ventilschaftdichtungen). 2T: zu viel Öl im Gemisch oder zu fett." },
  { color: "linear-gradient(135deg,#b5865a 30%,#d8d1c0 31%,#d8d1c0 40%,#b5865a 41%)", title: "Perlen / Ablagerungen", text: "Überhitzung oder schlechtes Öl/Benzin. Wärmewert und Mischung prüfen." },
  { color: "linear-gradient(135deg,#f1efe9 50%,#9aa0a6)", title: "Elektrode abgeschmolzen", text: "Starke Überhitzung, Zündung zu früh oder viel zu mager. Sofort Ursache suchen!" },
];
$("plugGrid").innerHTML = plugs.map((p) => `
  <div class="plug"><div class="swatch" style="background:${p.color}"></div><h4>${p.title}</h4><p>${p.text}</p></div>`).join("");

const tree = {
  start: { q: "Ist Benzin im Tank und der Benzinhahn offen (ggf. Reserve)?", yes: "funke", no: { r: "Tanken bzw. Hahn öffnen. Bei Unterdruckhahn: Schlauch zum Ansaugstutzen prüfen." } },
  funke: { q: "Kerze ausbauen, an Masse halten, starten: Gibt es einen kräftigen blauen Funken?", yes: "nass", no: "zuendung" },
  zuendung: { q: "Ist der Not-Aus-Schalter auf RUN, Seitenständer/Kupplungsschalter ok und Batterie voll?", yes: { r: "Kerzenstecker, Zündkabel, Zündspule und Pickup durchmessen (Werte lt. Handbuch). Neue Kerze testen." }, no: { r: "Schalter korrigieren bzw. Batterie laden. Sicherheitsschalter-Kette prüfen." } },
  nass: { q: "Ist die Kerze nach mehreren Startversuchen nass?", yes: { r: "Motor ist abgesoffen oder zu fett: Choke aus, Vollgas halten und starten; Kerze trocknen. Schwimmernadelventil auf Undichtigkeit prüfen." }, no: "trocken" },
  trocken: { q: "Kommt Benzin in die Schwimmerkammer (Ablassschraube kurz öffnen)?", yes: "kompression", no: { r: "Benzinzufuhr blockiert: Filter, Hahn, Tankentlüftung oder hängendes Schwimmernadelventil." } },
  kompression: { q: "Ist die Kompression ausreichend (Messgerät, Vollgas beim Messen)?", yes: { r: "Vergaser verstopft (Leerlauf-/Starterdüse) oder Zündzeitpunkt falsch. Vergaser reinigen." }, no: { r: "Kompressionsverlust: 2T – Kolben/Ringe/Kurbelwellendichtringe; 4T – Ventilspiel zu klein, Ventile, Ringe, Kopfdichtung." } },
};
function renderTree(node = "start", path = []) {
  const step = tree[node];
  const el = $("startTree");
  const crumbs = path.length ? `<div class="tree-path">${path.join(" → ")}</div>` : "";
  el.innerHTML = `${crumbs}<div class="tree-step"><p>${step.q}</p>
    <div class="tree-actions"><button class="btn" data-a="yes">Ja</button><button class="btn ghost" data-a="no">Nein</button></div></div>`;
  el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const next = step[b.dataset.a];
    const p = [...path, `${step.q.split("?")[0].slice(0, 32)}… ${b.dataset.a === "yes" ? "Ja" : "Nein"}`];
    if (typeof next === "string") renderTree(next, p);
    else {
      el.innerHTML = `<div class="tree-path">${p.join(" → ")}</div><div class="tree-step"><p>Ergebnis</p><div>${next.r}</div>
        <div class="tree-actions" style="margin-top:.8rem"><button class="btn ghost" id="treeReset">Neu starten</button></div></div>`;
      $("treeReset").addEventListener("click", () => renderTree());
    }
  }));
}
renderTree();

/* ---------- Quiz ---------- */
const quiz = [
  { q: "Was bewirkt das Anheben der Auslasskante bei einem Zweitakter?", a: ["Längere Auslass-Steuerzeit, mehr Leistung bei hohen Drehzahlen", "Mehr Drehmoment im unteren Drehzahlbereich", "Höhere geometrische Verdichtung", "Kürzere Auslass-Steuerzeit"], c: 0, e: "Ein höherer Auslass öffnet früher → längere Steuerzeit → Leistung wandert nach oben, unten wird es schwächer." },
  { q: "Welches Vergaserbauteil ist bei ½ Gas hauptsächlich aktiv?", a: ["Hauptdüse", "Leerlaufdüse", "Düsennadel / Nadeldüse", "Starterdüse"], c: 2, e: "Zwischen ¼ und ¾ Gas regelt die Nadel im Zusammenspiel mit der Nadeldüse das Gemisch." },
  { q: "Du hängst den Nadel-Clip eine Kerbe höher. Was passiert?", a: ["Gemisch wird fetter", "Gemisch wird magerer", "Nur der Leerlauf ändert sich", "Nichts"], c: 1, e: "Clip höher → Nadel sitzt tiefer in der Nadeldüse → weniger Querschnitt → magerer." },
  { q: "Kerzenbild weiß nach Vollgasfahrt. Was tust du?", a: ["Kleinere Hauptdüse", "Größere Hauptdüse", "Mehr Öl ins Gemisch", "Wärmere Kerze"], c: 1, e: "Weiß = zu mager. Größere Hauptdüse, sonst drohen Kolbenklemmer." },
  { q: "Wie viel Öl brauchst du für 4 Liter Benzin bei 1:40?", a: ["40 ml", "80 ml", "100 ml", "160 ml"], c: 2, e: "4000 ml / 40 = 100 ml." },
  { q: "Warum werden Kanalkanten nach dem Porten angefast?", a: ["Für bessere Optik", "Damit die Kolbenringe nicht einhaken", "Um die Steuerzeit zu verlängern", "Damit mehr Öl hängen bleibt"], c: 1, e: "Scharfe Kanten können die Ringe einfangen → Ringbruch und Motorschaden." },
  { q: "Ventilspiel wird gemessen bei …", a: ["betriebswarmem Motor", "kaltem Motor, Kolben im OT des Verdichtungstakts", "laufendem Motor", "Kolben im UT"], c: 1, e: "Kalt und im Verdichtungs-OT – dann sind beide Ventile geschlossen." },
  { q: "Was ist der Vorauslass (Blowdown)?", a: ["Zeit zwischen Öffnen von Auslass und Überströmer", "Öffnungszeit des Einlasses", "Zündzeitpunkt vor OT", "Zeit, in der beide Kanäle geschlossen sind"], c: 0, e: "Der Auslass öffnet vor dem Überströmer, damit der Druck im Zylinder sinkt, bevor Frischgas einströmt." },
  { q: "Größeres Ritzel vorne (Kettenrad gleich) bewirkt …", a: ["kürzere Übersetzung, mehr Beschleunigung", "längere Übersetzung, höhere Endgeschwindigkeit", "keine Änderung", "nur weniger Kettenverschleiß"], c: 1, e: "Mehr Zähne vorne → kleinere Sekundärübersetzung → länger übersetzt." },
  { q: "Bremsflüssigkeit sollte regelmäßig gewechselt werden, weil sie …", a: ["verdunstet", "Wasser aufnimmt und der Siedepunkt sinkt", "eindickt", "die Farbe ändert"], c: 1, e: "Glykolbasierte DOT-Flüssigkeit ist hygroskopisch – Wasser senkt den Siedepunkt, Gefahr von Dampfblasen." },
];
quiz.push(
  { q: "NGK B9ES im Vergleich zu B7ES ist …", a: ["heißer", "kälter", "gleich, nur längeres Gewinde", "für Zweitakter ungeeignet"], c: 1, e: "Bei NGK bedeutet eine höhere Zahl eine kältere Kerze." },
  { q: "Du kürzt einen Resonanzauspuff. Was passiert?", a: ["Resonanz bei niedrigerer Drehzahl", "Resonanz bei höherer Drehzahl", "Nur lauter", "Mehr Drehmoment unten"], c: 1, e: "Kürzerer Weg → Welle kommt schneller zurück → passt zu höherer Drehzahl." },
  { q: "Die Zugstufen-Dämpfung bremst …", a: ["das Einfedern", "das Ausfedern", "nur das Bremsnicken", "die Federvorspannung"], c: 1, e: "Zugstufe = Ausfedern (Rebound), Druckstufe = Einfedern (Compression)." },
  { q: "Fahrer-Sag passt, aber ohne Fahrer federt das Heck kaum ein. Die Feder ist …", a: ["zu hart", "zu weich", "genau richtig", "falsch herum eingebaut"], c: 1, e: "Um den Fahrer-Sag zu erreichen, braucht eine zu weiche Feder viel Vorspannung – dann bleibt ohne Fahrer kaum statischer Sag." },
  { q: "Ladespannung bei 5000 U/min beträgt 12,3 V. Was heißt das?", a: ["Alles in Ordnung", "Ladesystem lädt nicht", "Batterie überladen", "Zündspule defekt"], c: 1, e: "Sollwert 13,5–14,7 V. Darunter lädt das System nicht – Stator, Regler oder Stecker prüfen." },
  { q: "Warum kein Auto-Leichtlauföl im Motorrad mit Nasskupplung?", a: ["Zu dickflüssig", "Reibwert-Zusätze lassen die Kupplung rutschen", "Es verdampft", "Es ist zu teuer"], c: 1, e: "Friction Modifier in Pkw-Ölen machen die Kupplung rutschig. Deshalb JASO MA/MA2." },
);
let qi = 0, score = 0;
function shuffleQuiz() { for (let i = quiz.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [quiz[i], quiz[j]] = [quiz[j], quiz[i]]; } }
function renderQuiz() {
  if (qi >= quiz.length) {
    const best = Math.max(store.get("mw-quiz-best", 0), score);
    store.set("mw-quiz-best", best);
    $("quizCount").textContent = "Fertig!";
    $("quizScore").textContent = `Bestwert: ${best}/${quiz.length}`;
    $("quizQ").textContent = `Du hast ${score} von ${quiz.length} Fragen richtig.`;
    $("quizOptions").innerHTML = "";
    $("quizExplain").textContent = score >= quiz.length * 0.8 ? "Stark – du bist bereit für die Werkstatt! 🔧" : "Schau dir die Kapitel nochmal an und versuch es erneut.";
    $("quizNext").textContent = "Nochmal"; $("quizNext").hidden = false;
    return;
  }
  const item = quiz[qi];
  $("quizCount").textContent = `Frage ${qi + 1} / ${quiz.length}`;
  $("quizScore").textContent = `Punkte: ${score}`;
  $("quizQ").textContent = item.q;
  $("quizExplain").textContent = "";
  $("quizNext").hidden = true; $("quizNext").textContent = "Weiter";
  $("quizOptions").innerHTML = "";
  item.a.forEach((txt, i) => {
    const b = document.createElement("button");
    b.textContent = txt;
    b.addEventListener("click", () => {
      [...$("quizOptions").children].forEach((x, k) => { x.disabled = true; if (k === item.c) x.classList.add("right"); });
      if (i === item.c) score++; else b.classList.add("wrong");
      $("quizScore").textContent = `Punkte: ${score}`;
      $("quizExplain").textContent = item.e;
      $("quizNext").hidden = false;
    });
    $("quizOptions").appendChild(b);
  });
}
$("quizNext").addEventListener("click", () => {
  if (qi >= quiz.length) { qi = 0; score = 0; shuffleQuiz(); } else qi++;
  renderQuiz();
});
shuffleQuiz();
renderQuiz();

/* ---------- Zündung ---------- */
function updateIgnition() {
  const s = num("zHub"), l = num("zPleuel");
  const mm = pistonDrop(num("zDeg"), s, l);
  const deg = angleAtDrop(num("zMm"), s, l);
  $("zDegToMm").textContent = isFinite(mm) ? fmt(mm, 2) + " mm" : "–";
  $("zMmToDeg").textContent = isFinite(deg) ? fmt(deg, 1) + "°" : "–";
}
bindInputs(["zHub", "zPleuel", "zDeg", "zMm"], updateIgnition);

/* ---------- Auspuff ---------- */
function updatePipe() {
  const vs = Math.sqrt(1.4 * 287 * (num("aTemp") + 273.15));
  const len = (vs * num("aDur")) / (12 * num("aRpm")) * 1000;
  $("aVs").textContent = fmt(vs, 0) + " m/s";
  $("aLen").textContent = fmt(len, 0) + " mm";
}
bindInputs(["aDur", "aRpm", "aTemp"], updatePipe);

/* ---------- Fahrwerk ---------- */
const sagTargets = { street: [30, 35, "Straße"], race: [25, 30, "Rennstrecke"], off: [33, 38, "Offroad"] };
function updateSag() {
  const travel = num("sTravel"), l1 = num("sL1"), l2 = num("sL2"), l3 = num("sL3");
  const st = l1 - l2, rd = l1 - l3;
  const stP = (st / travel) * 100, rdP = (rd / travel) * 100;
  $("sStatic").textContent = `${fmt(st, 0)} mm · ${fmt(stP, 0)} %`;
  $("sRider").textContent = `${fmt(rd, 0)} mm · ${fmt(rdP, 0)} %`;
  const [lo, hi, name] = sagTargets[$("sUse").value];
  let msg = `Ziel ${name}: Fahrer-Sag ${lo}–${hi} % (${fmt(travel * lo / 100, 0)}–${fmt(travel * hi / 100, 0)} mm). `;
  if (!isFinite(rdP)) msg = "";
  else if (rdP < lo) msg += "Zu wenig Sag → Federvorspannung reduzieren.";
  else if (rdP > hi) msg += "Zu viel Sag → Federvorspannung erhöhen.";
  else msg += "✔ Passt.";
  if (isFinite(stP) && rdP >= lo && rdP <= hi) {
    if (stP < 5) msg += " Statischer Sag sehr klein → Feder eher zu weich.";
    else if (stP > 20) msg += " Statischer Sag groß → Feder eher zu hart.";
  }
  $("sHint").textContent = msg;
}
bindInputs(["sTravel", "sL1", "sL2", "sL3", "sUse"], updateSag);
$("sUse").addEventListener("change", updateSag);

const dampTips = {
  bouncy: ["Zugstufe zu offen", "Zugstufe 2 Klicks zudrehen (mehr Dämpfung)"],
  harsh: ["Druckstufe zu hart oder Vorspannung zu hoch", "Druckstufe 2 Klicks öffnen; Sag kontrollieren"],
  bottom: ["Druckstufe zu weich oder Feder zu weich", "Druckstufe 2 Klicks zudrehen; bei Gabel ggf. Ölstand um 5–10 mm erhöhen"],
  dive: ["Gabel-Druckstufe zu weich / Federn zu weich", "Druckstufe zudrehen, Vorspannung erhöhen, ggf. progressivere Federn"],
  pack: ["Zugstufe zu stark – Federbein kommt nicht rechtzeitig zurück", "Zugstufe 2 Klicks öffnen"],
  vague: ["Gabel zu weich oder Zugstufe zu offen, evtl. Reifendruck", "Reifendruck prüfen, dann Zugstufe vorne 1–2 Klicks zu"],
};
$("dSymptom").addEventListener("change", (e) => {
  const t = dampTips[e.target.value], box = $("dResult");
  if (!t) { box.className = "result-box muted"; box.innerHTML = "Wähle ein Symptom. Immer nur <strong>eine</strong> Einstellung und max. 2 Klicks pro Testfahrt ändern!"; return; }
  box.className = "result-box";
  box.innerHTML = `<strong>Ursache:</strong> ${t[0]}<br><strong>Probier:</strong> ${t[1]}`;
});

/* ---------- Elektrik ---------- */
const socTables = {
  pb: [[11.8, 0], [12.0, 25], [12.2, 50], [12.4, 75], [12.7, 100]],
  li: [[12.8, 0], [13.0, 20], [13.2, 50], [13.3, 75], [13.4, 100]],
};
function updateBattery() {
  const v = num("eVolt"), t = socTables[$("eType").value];
  let soc;
  if (v <= t[0][0]) soc = 0;
  else if (v >= t[t.length - 1][0]) soc = 100;
  else for (let i = 1; i < t.length; i++) if (v <= t[i][0]) {
    const [v0, s0] = t[i - 1], [v1, s1] = t[i];
    soc = s0 + ((v - v0) / (v1 - v0)) * (s1 - s0); break;
  }
  if (!isFinite(soc)) { $("eSoc").textContent = "–"; return; }
  $("eSoc").textContent = Math.round(soc) + " %";
  $("eSocBar").style.width = soc + "%";
  $("eHint").textContent = soc >= 75 ? "Gut geladen." : soc >= 50 ? "Nachladen empfohlen." :
    $("eType").value === "pb" ? "Tiefentladen droht (Sulfatierung) – sofort laden, ggf. Batterie testen lassen." :
    "Lithium-Batterie fast leer – nur mit Lithium-tauglichem Ladegerät laden!";
}
bindInputs(["eVolt"], updateBattery);
$("eType").addEventListener("change", updateBattery);

/* ---------- Wartungsplaner ---------- */
const planItems = [
  { id: "oel", name: "Motoröl", km: 6000, months: 12 },
  { id: "filter", name: "Ölfilter", km: 12000, months: 24 },
  { id: "kerze", name: "Zündkerze", km: 12000 },
  { id: "luft", name: "Luftfilter", km: 12000 },
  { id: "ventil", name: "Ventilspiel (4T)", km: 24000 },
  { id: "kette", name: "Kette reinigen & schmieren", km: 600 },
  { id: "bremsfl", name: "Bremsflüssigkeit", months: 24 },
  { id: "kuehl", name: "Kühlflüssigkeit", months: 36 },
  { id: "gabel", name: "Gabelöl", km: 20000, months: 24 },
  { id: "reifen", name: "Reifen (Alter prüfen)", months: 72 },
];
const planState = store.get("mw-plan", {});
function monthsSince(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d)) return NaN;
  const n = new Date();
  return (n.getFullYear() - d.getFullYear()) * 12 + (n.getMonth() - d.getMonth()) + (n.getDate() - d.getDate()) / 30;
}
function renderPlan() {
  $("wKm").value = planState.km ?? $("wKm").value;
  $("planBody").innerHTML = planItems.map((it) => {
    const st = planState[it.id] || {};
    const interval = [it.km ? `${it.km.toLocaleString("de-AT")} km` : "", it.months ? `${it.months} Mon.` : ""].filter(Boolean).join(" / ");
    return `<tr data-id="${it.id}">
      <td>${it.name}</td><td>${interval}</td>
      <td class="plan-inputs">${it.km ? `<input type="number" placeholder="km" data-f="km" value="${st.km ?? ""}">` : ""}${it.months ? `<input type="date" data-f="date" value="${st.date ?? ""}">` : ""}</td>
      <td class="status"></td></tr>`;
  }).join("");
  updatePlan();
}
function updatePlan() {
  const nowKm = num("wKm");
  [...$("planBody").rows].forEach((row) => {
    const it = planItems.find((x) => x.id === row.dataset.id), st = planState[it.id] || {};
    const fractions = [];
    if (it.km && st.km !== undefined && st.km !== "") fractions.push((nowKm - st.km) / it.km);
    if (it.months && st.date) fractions.push(monthsSince(st.date) / it.months);
    const cell = row.querySelector(".status");
    if (!fractions.length) { cell.innerHTML = `<span class="pill">Noch nicht erfasst</span>`; return; }
    const f = Math.max(...fractions.filter(isFinite));
    let rest = [];
    if (it.km && st.km !== undefined && st.km !== "") rest.push(`${Math.round(+st.km + it.km - nowKm).toLocaleString("de-AT")} km`);
    if (it.months && st.date) rest.push(`${Math.round(it.months - monthsSince(st.date))} Mon.`);
    cell.innerHTML = f >= 1 ? `<span class="pill bad">Fällig!</span>` :
      f >= 0.85 ? `<span class="pill warn">Bald · noch ${rest.join(" / ")}</span>` :
      `<span class="pill ok">OK · noch ${rest.join(" / ")}</span>`;
  });
}
$("wKm").addEventListener("input", () => { planState.km = num("wKm"); store.set("mw-plan", planState); updatePlan(); });
$("planBody").addEventListener("input", (e) => {
  const id = e.target.closest("tr").dataset.id;
  planState[id] = planState[id] || {};
  planState[id][e.target.dataset.f] = e.target.dataset.f === "km" ? (e.target.value === "" ? "" : +e.target.value) : e.target.value;
  store.set("mw-plan", planState);
  updatePlan();
});
renderPlan();

route();

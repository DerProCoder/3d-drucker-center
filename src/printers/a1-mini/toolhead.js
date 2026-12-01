// Druckkopf des A1 mini, nach Front- und Seitenfotos:
//   Vorderteil: hohes, schmales hellgraues Gehäuse, vorne großer runder Lüfter mit drei goldenen Flügeln und „Bambu Lab“,
//     rechts ein senkrechter Schneidhebel und ein Lochraster 3 × 4, oben ein hoher Einlasszylinder.
//   Hinterteil: Schlitten auf dem X-Arm – Rahmen mit dunklem Fenster und Diagonalstrebe, unten Laufrollen,
//     oben hinten ein Anschlussblock, in den das schwarze Kabel läuft.
//   Unten: dunkelgraue U-förmige Lüftungshaube, zwischen ihren vorderen Lappen die Messingdüse.
// Ursprung in der Mitte des Vorderteils, Vorderseite +z. userData wie createToolhead (printer-parts.js):
// tip, depth, nozzleBelowCenter, topAboveCenter, cableAnchor, fans.
import * as THREE from 'three';
import { box, rbox, cylinder } from '../../models/mesh-helpers.js';
import { createLabel } from '../../models/printer-parts.js';
import { HEAD, BRAND_FONT } from './layout.js';

const TIP = -0.054;          // Düsenspitze 54 mm unter der Gehäusemitte
const FRAME = { top: 0.053, bottom: -0.005, front: -0.013, back: -0.064, w: 0.048 };

// Bauteillüfter wie auf den Fotos: dunkler Ring, innen drei goldene Flügelsegmente um eine dunkle Nabe.
// Der Rotor (Flügel + Nabe) dreht sich beim Drucken (userData.rotor).
function createFan(radius, m) {
  const fan = new THREE.Group();
  fan.add(new THREE.Mesh(new THREE.CircleGeometry(radius, 32), m.black));
  const rotor = new THREE.Group();
  rotor.position.z = 0.0005;
  // Flügel: Kreisringsegmente, leicht gegeneinander versetzt
  const blade = new THREE.RingGeometry(radius * 0.3, radius * 0.74, 16, 1, 0, Math.PI * 0.42);
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(blade, m.brass);
    mesh.rotation.z = (i / 3) * Math.PI * 2;
    rotor.add(mesh);
  }
  const hub = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.27, 20), m.hood);
  hub.position.z = 0.0003;
  rotor.add(hub);
  fan.add(rotor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, radius * 0.11, 8, 36), m.dark);
  ring.position.z = 0.0008;
  fan.add(ring);
  fan.userData.rotor = rotor;
  return fan;
}

// Lüftungshaube unten in U-Form: hinterer Block unter dem Schlitten, vorne zwei abgerundete Lappen links und
// rechts der Düse (dazwischen sitzt das Hotend mit Silikonsocke und Düse)
function addHood(head, m) {
  head.add(rbox(0.05, 0.017, 0.058, 0.006, m.hood, 0, TIP + 0.0145, -0.036));
  for (const sx of [-1, 1]) {
    head.add(rbox(0.017, 0.013, 0.036, 0.0045, m.hood, sx * 0.0165, TIP + 0.0145, 0.004));
  }
  head.add(rbox(0.05, 0.006, 0.02, 0.0025, m.hood, 0, TIP + 0.02, -0.004)); // Steg über der Düse
}

export function buildToolhead(m) {
  const head = new THREE.Group();
  const { w, h, d } = HEAD;
  const front = d / 2;
  const right = w / 2;

  // Vorderteil: helles Gehäuse mit abgerundeten Kanten, Frontplatte leicht abgesetzt
  head.add(rbox(w, h, d, 0.006, m.shell));
  head.add(rbox(w - 0.004, h - 0.004, 0.003, 0.004, m.shell, 0, 0, front + 0.0005));
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const screw = cylinder(0.0011, 0.0011, 0.0008, 8, m.cap, sx * (w / 2 - 0.0045), sy * (h / 2 - 0.0045), front + 0.0021);
      screw.rotation.x = Math.PI / 2;
      head.add(screw);
    }
  }

  // Großer runder Lüfterdeckel vorne oben (Ring Ø ≈ 29 mm bei 54 mm Frontbreite), darunter der Schriftzug.
  // Ring außen bei fanY ± 1,2 · fanR: bleibt unter der Oberkante (36 mm) und weit weg von den Eckschrauben
  const fanR = 0.012;
  const fanY = 0.01;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(fanR * 1.08, fanR * 0.12, 8, 40), m.shellShade);
  bezel.position.set(0, fanY, front + 0.0022);
  head.add(bezel);
  const fan = createFan(fanR, m);
  fan.position.set(0, fanY, front + 0.0021);
  head.add(fan);
  head.userData.fans = [fan.userData.rotor];
  const logo = createLabel('Bambu Lab', 0.0046, '#5a5e64', 600, 0, BRAND_FONT);
  logo.position.set(0, -0.0135, front + 0.0022);
  head.add(logo);

  // Rechte Seite: senkrechter Schneidhebel in einer Mulde, darunter Lochraster 3 × 4
  head.add(rbox(0.002, 0.05, 0.014, 0.004, m.shellShade, right + 0.0002, 0.008, 0));
  head.add(rbox(0.003, 0.044, 0.008, 0.003, m.shell, right + 0.0012, 0.009, 0.0005));
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      const hole = cylinder(0.0009, 0.0009, 0.001, 8, m.black, right + 0.0003, -0.02 - row * 0.0033, -0.0035 + col * 0.0033);
      hole.rotation.z = Math.PI / 2;
      head.add(hole);
    }
  }

  // Oben: hoher Einlasszylinder (Filament) mit Sockel und Deckel
  const inletTop = TIP + 0.13;
  head.add(rbox(0.024, 0.008, 0.022, 0.003, m.shellShade, 0, h / 2 + 0.003, -0.002));
  const inletH = inletTop - h / 2 - 0.006;
  head.add(cylinder(0.0068, 0.0068, inletH, 20, m.rod, 0, h / 2 + 0.003 + inletH / 2, -0.001));
  head.add(cylinder(0.007, 0.007, 0.003, 20, m.shellShade, 0, inletTop - 0.008, -0.001));
  head.add(cylinder(0.0062, 0.0062, 0.003, 20, m.rod, 0, inletTop - 0.0015, -0.001));
  // Deckel der Kupplung: vier runde Löcher im Kreuz
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    head.add(cylinder(0.0014, 0.0014, 0.001, 10, m.black, Math.cos(a) * 0.0028, inletTop, -0.001 + Math.sin(a) * 0.0028));
  }

  // Hinterteil: Schlitten auf dem X-Arm. Rahmen, an beiden Seiten dunkles Fenster mit Diagonalstrebe
  const fH = FRAME.top - FRAME.bottom;
  const fD = FRAME.front - FRAME.back;
  const fY = (FRAME.top + FRAME.bottom) / 2;
  const fZ = (FRAME.front + FRAME.back) / 2;
  head.add(rbox(FRAME.w, fH, fD, 0.005, m.shellShade, 0, fY, fZ));
  const winY = TIP + 0.0815;
  const winH = 0.035;
  const winD = 0.036;
  const winZ = -0.039;
  for (const sx of [-1, 1]) {
    const x = sx * (FRAME.w / 2 + 0.0004);
    head.add(box(0.001, winH, winD, m.black, x, winY, winZ));
    const strut = box(0.0016, Math.hypot(winH, winD) - 0.002, 0.005, m.shellShade, x + sx * 0.0004, winY, winZ);
    strut.rotation.x = -Math.atan2(winD, winH);
    head.add(strut);
    // Laufrollen unten am Rahmen (rollen oben auf dem Arm)
    for (const z of [-0.029, -0.049]) {
      const roller = cylinder(0.0045, 0.0045, 0.004, 16, m.black, sx * (FRAME.w / 2 + 0.002), FRAME.bottom + 0.002, z);
      roller.rotation.z = Math.PI / 2;
      head.add(roller);
      const axle = cylinder(0.0015, 0.0015, 0.0045, 8, m.steel, sx * (FRAME.w / 2 + 0.0022), FRAME.bottom + 0.002, z);
      axle.rotation.z = Math.PI / 2;
      head.add(axle);
    }
  }
  // Oben auf dem Hinterteil: Längsschlitz und Anschlussblock (hell, schwarzer Stecker mit zwei runden
  // Öffnungen) – hier läuft das schwarze Kabel hinein
  head.add(box(0.004, 0.001, 0.022, m.black, -0.01, FRAME.top + 0.0002, -0.03));
  const anchorZ = -0.052;
  head.add(rbox(0.018, 0.012, 0.016, 0.003, m.shell, 0.008, FRAME.top + 0.006, anchorZ));
  head.add(rbox(0.012, 0.007, 0.011, 0.002, m.black, 0.008, FRAME.top + 0.0145, anchorZ));
  for (const dx of [-0.003, 0.003]) {
    head.add(cylinder(0.0014, 0.0014, 0.001, 10, m.shellShade, 0.008 + dx, FRAME.top + 0.0182, anchorZ + 0.003));
  }
  const topAboveCenter = FRAME.top + 0.018;

  // Unten: dunkelgraue U-Haube mit Schriftzug am rechten Lappen, Heizblock, Messingdüse
  addHood(head, m);
  const hoodLogo = createLabel('Bambu Lab', 0.0036, '#e4e6e8', 600, 0, BRAND_FONT);
  hoodLogo.rotation.y = Math.PI / 2;
  hoodLogo.position.set(0.0251, TIP + 0.0135, 0.004);
  head.add(hoodLogo);
  // Hotend zwischen den Lappen: schwarze Silikonsocke um den Heizblock, reicht von der Mutter bis unter den Steg –
  // ohne sie hing die Messingdüse sichtbar frei in der Luft
  head.add(rbox(0.015, 0.0105, 0.017, 0.003, m.black, 0, TIP + 0.01175, 0));
  head.add(cylinder(0.0042, 0.0042, 0.003, 6, m.brass, 0, TIP + 0.0055, 0));
  // Düsenspitze: dieser Punkt muss genau auf der Druckbahn sitzen (Spitze unten bei TIP)
  const tip = cylinder(0.0026, 0.0002, 0.004, 16, m.brass, 0, TIP + 0.002, 0);
  head.add(tip);

  head.userData.depth = front - FRAME.back;
  head.userData.tip = tip;
  head.userData.nozzleBelowCenter = -TIP;
  head.userData.topAboveCenter = topAboveCenter;
  head.userData.cableAnchor = new THREE.Vector3(0.008, topAboveCenter, anchorZ); // Ende des schwarzen Kabels
  return head;
}

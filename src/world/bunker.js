// Daten-Bunker im Keller (#52, Reihen wie im Rechenzentrum #60): Einrichtung der Bunker-Felder, die nicht zu einem
// einzelnen Schrank gehört –
//   - Kabeltrassen (Leitern) über den warmen Gängen und drei Quertrassen je Feld (Lage aus core/cable-tray.js
//     basementTraySegments, Modell models/cable-tray.js createLadderTrays), zu Bunker-Nachbarn laufen sie durch,
//   - grüne Bodenmarkierungen der 120 Stellplätze je Feld: lückenlos als Streifen mit dünnen Trennlinien, sichtbar,
//     solange man einen Schrankkarton trägt und der Platz frei ist (ein InstancedMesh je Feld = ein Draw Call),
//   - Lochplatten (Kaltluft) in den kalten Gängen vor den Fronten,
//   - einfache Schrank-Kästen für alle Bunker-Schränke außerhalb von LOD_NEAR um die Spielfigur (ein InstancedMesh je
//     Feld – volle Schränke mit Geräten zeichnet world/server-room.js nur in der Nähe, setFarRacks),
//   - je Feld 4 Internet-Kästen à 33 Ports an Glasfaser-Säulen an Nord- und Südkante mit Nummernschild „WAN B2-3“ und
//     Trasse in die Nord- bzw. Südtrasse (#61, Lage aus core/cable-tray.js basementWanBoxes, Modell
//     models/wan-cabinet.js). Ports sind keine eigenen Objekte: je Kasten eine unsichtbare Klickfläche vor der
//     Vorderseite, der Port nahe am Treffpunkt zählt (ein gelber Rahmen zeigt ihn).
// Schränke, Kabel und der Ablauf beim Verlegen liegen in world/server-room.js (wie oben); Klicks auf Trassen, Ports
// am Kasten und Markierungen reicht dieses Modul dorthin weiter.
//
// Koordinaten: Alles hängt in Gruppen auf Höhe des Kellerbodens (y = 0 dort), x/z sind Welt-x/z des Kellers – wie
// die Gruppe der zweiten Etage in world/server-room.js („Bodenkoordinaten“ je Bereich). Trassen, Markierungen,
// Lochplatten und Schrank-Kästen liegen je Feld in basement.fields.contentGroup(Feld) und werden so mit dem Feld
// ausgeblendet (weiter als 60 m weg), ebenso die Internet-Kästen und die je Feld zusammengefassten Kabel
// (world/server-room.js); der Rahmen am angezielten Port und Hilfsobjekte beim Verlegen in frame (in
// basement.fields.group, sichtbar, solange man im Keller ist).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BASEMENT_FLOOR_Y, fieldBounds } from '../core/basement-layout.js';
import {
  BASEMENT_WAN_COLS, BASEMENT_WAN_PITCH, BASEMENT_WAN_ROW_PITCH, BASEMENT_WAN_ROWS, CEILING_HEIGHT, TRAY_HEIGHT,
  basementCellOf, basementFieldAt, basementTraySegments, basementWanBoxPorts, basementWanBoxes, basementWanPortInfo,
  fieldCenter, wanPortPosition,
} from '../core/cable-tray.js';
import {
  BUNKER_COLD_AISLE, BUNKER_RACK_DEPTH, BUNKER_RACK_PITCH, BUNKER_ROW_Z, BUNKER_ROWS_BOUNDS, bunkerFields, bunkerSpotsIn,
  spotFacing, spotPosition,
} from '../core/server-zones.js';
import { createLadderTrays } from '../models/cable-tray.js';
import { createWanCabinets } from '../models/wan-cabinet.js';
import { canvasTexture } from '../models/canvas-texture.js';

const LEVEL = -2;                 // Stockwerk des Kellers für die Kollision (world/basement.js LEVEL.BASEMENT)
const TRAY_WIDTH = 0.5;           // Breite der Kabelleitern
const HIT_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
const HIT_SIDE_MATERIAL = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
const MARK_PICK = new THREE.Color(0xffd84a).multiplyScalar(2);
const MARK_PATH = new THREE.Color(0xffd84a).multiplyScalar(0.9);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

// Bodenmarkierung eines Platzes: grün, mit dünnem dunklem Rand – nebeneinander ergibt das einen Streifen mit
// Trennlinien zwischen den Plätzen
function createMarkerMaterial() {
  const texture = canvasTexture(96, 128, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(75, 224, 138, 0.32)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(75, 224, 138, 0.95)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.strokeStyle = 'rgba(10, 40, 20, 0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }, 1, 1, { wrap: false });
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

// Lochplatten im kalten Gang: helle Bodenplatten 0,6 m mit Lochfeld
function createPerforatedMaterial() {
  const texture = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5d656e';
    for (let y = 14; y < h - 10; y += 8) for (let x = 14; x < w - 10; x += 8) ctx.fillRect(x, y, 3, 3);
    ctx.strokeStyle = '#3d434a';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  }, 1, 1);
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}

// ---------- Schrank von weitem: Texturen nach dem Nahmodell (models/server-hardware.js createServerRack) ----------
// Gezeichnet in Metern für den 42-HE-Schrank (0,6 × 2,05 m, 0,8 m tief), niedrigere Schränke strecken die Textur
// nur in der Höhe. Ursprung oben links auf der jeweiligen Fläche.
const FAR_W = 0.6;
const FAR_D = 0.8;
const FAR_H = 0.1 + 42 * 0.0445 + 0.08; // wie rackHeightOf(42)
const FAR_SHELL = '#343941';   // Blech (Schrankfarbe 42 HE, core/server-catalog.js)
const FAR_FRAME = '#1f2226';   // Rahmen, Pfosten, Sockel: Schrankfarbe × 0,6 wie rackMaterials().frame
const FAR_STEEL = '#8e939a';   // Montageschienen, Griff, Scharniere (MATS.steel 0xa8adb4, matter als das spiegelnde Metall)
const FAR_HOLE = '#0b0c0e';    // Löcher, Dichtung, Griffmulden (MATS.port)
const FAR_UNIT = 0.0445;
const FAR_BASE = 0.1;          // Sockel unter der untersten HE
const FAR_ROOF = 0.025;

// Textur für eine Fläche w × h Meter mit px Pixeln je Meter; draw(ctx, rect, rail, vent, fan) zeichnet in Metern
function farTexture(w, h, px, draw) {
  return canvasTexture(Math.round(w * px), Math.round(h * px), (ctx, cw, ch) => {
    ctx.scale(cw / w, ch / h);
    const rect = (x, y, rw, rh, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, rw, rh);
    };
    // gelochte Montageschiene (drei Vierkantlöcher je HE) von y0 nach unten, units HE
    const rail = (x, y0, units, rw = 0.012) => {
      rect(x, y0, rw, units * FAR_UNIT, FAR_STEEL);
      for (let u = 0; u < units; u++) {
        for (const f of [0.143, 0.5, 0.857]) rect(x + rw * 0.3, y0 + (u + f) * FAR_UNIT - 0.0025, rw * 0.4, 0.005, FAR_HOLE);
      }
    };
    // Lochblech: Fläche in Blechfarbe mit versetzten runden Löchern
    const vent = (x, y, vw, vh, color = FAR_SHELL) => {
      rect(x, y, vw, vh, color);
      ctx.fillStyle = '#16181b';
      for (let j = 0, yy = y + 0.004; yy < y + vh - 0.002; yy += 0.006, j++) {
        for (let xx = x + 0.004 + (j % 2) * 0.006; xx < x + vw - 0.002; xx += 0.012) {
          ctx.beginPath();
          ctx.arc(xx, yy, 0.0022, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    const fan = (x, y, r) => {
      ctx.fillStyle = '#16181b';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b7078';
      ctx.lineWidth = r * 0.12;
      for (const k of [1, 0.6]) {
        ctx.beginPath();
        ctx.arc(x, y, r * k, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    draw(ctx, rect, rail, vent, fan);
  }, 1, 1, { wrap: false });
}

// Heller Innenraum hinter dem Glas bzw. durch den offenen Rücken (dort sieht man im Nahmodell durch den Schrank in
// den beleuchteten Gang) – oben und unten etwas dunkler
function interior(ctx, x, y, w, h) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#484e54');
  g.addColorStop(0.15, '#62686e');
  g.addColorStop(0.65, '#81878d');
  g.addColorStop(1, '#70767c');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

// Vorderseite: Glastür wie createRackDoor – Rahmen mit Lochblech oben und unten, Typenschild, Scharniere links,
// Schwenkgriff rechts, hinter dem hellgrauen Glas der helle Innenraum mit HE-Leisten und gelochten Schienen
function drawFarFront(ctx, rect, rail, vent) {
  const side = 0.035;
  const doorTop = FAR_ROOF;            // Tür reicht bis unters Dach
  const doorBottom = FAR_H - 0.03;     // darunter Sockel mit Stellfüßen
  const gy0 = doorTop + 0.055;         // Scheibe
  const gy1 = doorBottom - 0.07;
  // Dach und Sockel
  rect(0, 0, FAR_W, FAR_ROOF, FAR_SHELL);
  rect(0, doorBottom, FAR_W, 0.03, '#141619');
  rect(0.04, FAR_H - 0.012, 0.03, 0.012, '#0e0f11');
  rect(FAR_W - 0.07, FAR_H - 0.012, 0.03, 0.012, '#0e0f11');
  // Innenraum: links und rechts das Profil mit den HE-Nummern, die vordere Schiene, dazwischen hell
  interior(ctx, side, gy0, FAR_W - 2 * side, gy1 - gy0);
  const units = 42;
  const y0 = FAR_H - FAR_BASE - units * FAR_UNIT;
  for (const x of [0.035, FAR_W - 0.035 - 0.0285]) {
    rect(x, gy0, 0.0285, gy1 - gy0, '#1b1d21');
    ctx.fillStyle = '#d8dce0';
    for (let u = 0; u < units; u++) ctx.fillRect(x + 0.009, y0 + (u + 0.35) * FAR_UNIT, 0.01, 0.012);
  }
  rail(0.0585, y0, units);
  rail(FAR_W - 0.0585 - 0.012, y0, units);
  // Lüfter auf dem Sockel unten im Schrank, durchs Glas schräg zu sehen
  rect(0.07, gy1 - 0.02, FAR_W - 0.14, 0.02, '#5d636a');
  // Glas: hellgrau-bläulicher Schleier und ein schräger Lichtreflex
  ctx.fillStyle = 'rgba(159, 196, 216, 0.16)';
  ctx.fillRect(side, gy0, FAR_W - 2 * side, gy1 - gy0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(side, gy0, FAR_W - 2 * side, gy1 - gy0);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.beginPath();
  ctx.moveTo(side + 0.05, gy0);
  ctx.lineTo(side + 0.2, gy0);
  ctx.lineTo(side + 0.02, gy0 + 0.9);
  ctx.lineTo(side - 0.13, gy0 + 0.9);
  ctx.fill();
  ctx.restore();
  // Türrahmen mit Lochblech oben und unten, Dichtung rund um die Scheibe
  rect(0, doorTop, side, doorBottom - doorTop, FAR_SHELL);
  rect(FAR_W - side, doorTop, side, doorBottom - doorTop, FAR_SHELL);
  rect(side, doorTop, FAR_W - 2 * side, gy0 - doorTop, FAR_SHELL);
  rect(side, gy1, FAR_W - 2 * side, doorBottom - gy1, FAR_SHELL);
  vent(FAR_W / 2 - 0.035 - 0.215, doorTop + 0.01, 0.43, 0.035);
  vent(side + 0.015, gy1 + 0.0125, FAR_W - 2 * side - 0.03, 0.045);
  ctx.strokeStyle = FAR_HOLE;
  ctx.lineWidth = 0.004;
  ctx.strokeRect(side + 0.002, gy0 + 0.002, FAR_W - 2 * side - 0.004, gy1 - gy0 - 0.004);
  // Typenschild oben rechts
  rect(FAR_W - side - 0.07, doorTop + 0.0175, 0.06, 0.02, FAR_STEEL);
  // Scharniere links
  for (const f of [0.1, 0.5, 0.9]) rect(0, doorTop + f * (doorBottom - doorTop) - 0.025, 0.006, 0.05, FAR_STEEL);
  // Schwenkgriff: Griffmulde, Hebel, Schließzylinder
  const hx = FAR_W - side / 2;
  const hy = doorTop + (doorBottom - doorTop) / 2;
  rect(hx - 0.013, hy - 0.085, 0.026, 0.17, '#1f2227');
  rect(hx - 0.0075, hy - 0.043, 0.015, 0.11, FAR_STEEL);
  rect(hx - 0.0075, hy - 0.073, 0.015, 0.015, FAR_STEEL);
  rect(hx - 0.001, hy - 0.069, 0.002, 0.007, FAR_HOLE);
}

// Rückseite: offen wie im Nahmodell – Eckpfosten und Querträger im Rahmenton, hinten die gelochten Schienen, außen
// daneben die Kabelführung mit Clips alle 2 HE, unten der Sockel mit den Zuluft-Lüftern, durch den Schrank hindurch
// der helle Innenraum hinter der Glastür (Geräte-Rückseiten legt setFarRacks als eigene Platten davor)
function drawFarBack(ctx, rect, rail, vent, fan) {
  const top = FAR_H - FAR_ROOF;
  interior(ctx, 0.03, FAR_ROOF + 0.045, FAR_W - 0.06, FAR_H - FAR_BASE - FAR_ROOF - 0.045);
  // Boden des Schranks (Sockeloberseite) mit den beiden Lüftern, schräg von oben gesehen
  rect(0.03, FAR_H - FAR_BASE - 0.05, FAR_W - 0.06, 0.05, '#3a3f46');
  fan(FAR_W / 2 - 0.1, FAR_H - FAR_BASE - 0.025, 0.02);
  fan(FAR_W / 2 + 0.1, FAR_H - FAR_BASE - 0.025, 0.02);
  const units = 42;
  const y0 = FAR_H - FAR_BASE - units * FAR_UNIT;
  // Kabelführung: Leiste mit Clips links und rechts (zwischen Schiene und Pfosten)
  for (const x of [0.029, FAR_W - 0.033]) rect(x, y0, 0.004, units * FAR_UNIT, FAR_SHELL);
  for (let u = 0; u < units; u += 2) {
    const y = y0 + (u + 0.5) * FAR_UNIT - 0.004;
    rect(0.029, y, 0.032, 0.008, '#3a3f47');
    rect(FAR_W - 0.061, y, 0.032, 0.008, '#3a3f47');
  }
  rail(0.0585, y0, units);
  rail(FAR_W - 0.0585 - 0.012, y0, units);
  // Rahmen: Dach, Querträger oben, Eckpfosten, Sockel mit Stellfüßen
  rect(0, 0, FAR_W, FAR_ROOF, FAR_SHELL);
  rect(0.09, FAR_ROOF - 0.004, FAR_W - 0.18, 0.004, '#141619'); // Kabeleinführung mit Bürstenleiste
  rect(0, FAR_ROOF, FAR_W, 0.045, FAR_FRAME);
  rect(0, FAR_ROOF, 0.03, top - FAR_ROOF, FAR_FRAME);
  rect(FAR_W - 0.03, FAR_ROOF, 0.03, top - FAR_ROOF, FAR_FRAME);
  rect(0.01, top, FAR_W - 0.02, FAR_BASE - 0.02, FAR_FRAME);
  rect(0, FAR_H - 0.02, FAR_W, 0.02, '#141619');
  rect(0.04, FAR_H - 0.02, 0.036, 0.02, '#0e0f11');
  rect(FAR_W - 0.076, FAR_H - 0.02, 0.036, 0.02, '#0e0f11');
}

// Seitenwand (Breite = Schranktiefe): Pfosten vorn und hinten, zwei Wände übereinander mit Griffmulden und Schloss
function drawFarSide(ctx, rect) {
  const top = FAR_H - FAR_ROOF;
  rect(0, 0, FAR_D, FAR_H, FAR_SHELL);
  rect(0, FAR_ROOF, 0.04, top - FAR_ROOF, FAR_FRAME);
  rect(FAR_D - 0.04, FAR_ROOF, 0.04, top - FAR_ROOF, FAR_FRAME);
  rect(0.01, top, FAR_D - 0.02, FAR_BASE - 0.02, FAR_FRAME);
  rect(0, FAR_H - 0.02, FAR_D, 0.02, '#141619');
  const panelH = (top - FAR_BASE) / 2;
  for (let p = 0; p < 2; p++) {
    const py = FAR_ROOF + p * panelH;
    if (p > 0) rect(0.04, py - 0.002, FAR_D - 0.08, 0.004, FAR_HOLE); // Fuge zwischen den Wänden
    for (const f of [0.12, 0.88]) rect(FAR_D / 2 - 0.06, py + f * panelH - 0.015, 0.12, 0.03, FAR_HOLE);
    ctx.fillStyle = FAR_STEEL;
    ctx.beginPath();
    ctx.arc(FAR_D / 2 + 0.1, py + 0.12 * panelH, 0.011, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Dach (Breite × Tiefe, oben = hinten): Blech mit Lochfeld und zwei Lüftern, hinten die Kabeleinführung, Kranösen
function drawFarTop(ctx, rect, rail, vent, fan) {
  rect(0, 0, FAR_W, FAR_D, FAR_SHELL);
  const ventD = FAR_D - 0.22;
  const vz = FAR_D / 2 - 0.02 - ventD / 2;
  vent(FAR_W / 2 - 0.2, vz, 0.4, ventD);
  for (const s of [-1, 1]) fan(FAR_W / 2, vz + ventD / 2 + s * ventD / 4, 0.065);
  rect(FAR_W / 2 - 0.19, 0.03, 0.38, 0.04, FAR_STEEL);
  rect(FAR_W / 2 - 0.18, 0.035, 0.36, 0.03, FAR_HOLE);
  for (const x of [0.05, FAR_W - 0.05]) for (const z of [0.05, FAR_D - 0.05]) rect(x - 0.012, z - 0.012, 0.024, 0.024, FAR_STEEL);
}

// Schrank von weitem: ein Kasten je Schrank, außen wie das Nahmodell (Glastür mit hellem Innenraum, offener Rücken
// mit Schienen und Kabelführung, Seitenwände mit Griffmulden, Dach mit Lüftern) – trotzdem undurchsichtig, damit man
// nicht durch ihn hindurch blickt und alles günstig bleibt (#62). Die Geräte liegen als Platten knapp vor Front und
// Rücken (createFarDeviceMaterial, createFarDeviceBackMaterial). Materialien wie die des Nahmodells (Standard, Blech
// matt-metallisch); Innenraum und Glas leuchten ein wenig selbst, weil man nah durch den Schrank in den hellen Gang
// sieht. Seiten, Dach und Rücken auch von innen sichtbar. Texturen werden einmal gebaut (Zwischenspeicher).
let farRackMaterials = null;
function createFarRackMaterials() {
  if (farRackMaterials) return farRackMaterials;
  const front = farTexture(FAR_W, FAR_H, 420, drawFarFront);
  const back = farTexture(FAR_W, FAR_H, 420, drawFarBack);
  const sideMap = farTexture(FAR_D, FAR_H, 200, drawFarSide);
  const topMap = farTexture(FAR_W, FAR_D, 200, drawFarTop);
  const side = new THREE.MeshStandardMaterial({ map: sideMap, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide });
  const top = new THREE.MeshStandardMaterial({ map: topMap, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide });
  farRackMaterials = [
    side, side, top, top,
    new THREE.MeshStandardMaterial({ map: front, roughness: 0.4, metalness: 0.2, emissiveMap: front, emissive: 0xffffff, emissiveIntensity: 0.06 }),
    new THREE.MeshStandardMaterial({ map: back, roughness: 0.55, metalness: 0.2, emissiveMap: back, emissive: 0xffffff, emissiveIntensity: 0.06, side: THREE.DoubleSide }),
  ];
  return farRackMaterials;
}

// Gerät von weitem: Frontplatte mit Lüftungsschlitzen, Laufwerken und LEDs, hell – die Farbe der Baureihe kommt je
// Platte über instanceColor dazu; die Status-LEDs leuchten (emissiveMap, #62)
function createFarDeviceMaterial() {
  const leds = canvasTexture(128, 32, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3ddc6e';
    ctx.fillRect(108, 10, 4, 4);
    ctx.fillStyle = '#2a8fd6';
    ctx.fillRect(116, 10, 4, 4);
  }, 1, 1, { wrap: false });
  const texture = canvasTexture(128, 32, (ctx, w, h) => {
    ctx.fillStyle = '#c9ced4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7d848c';
    for (let x = 8; x < 46; x += 4) ctx.fillRect(x, 6, 2, h - 12);
    for (let x = 52; x < 100; x += 12) ctx.fillRect(x, 8, 10, h - 16);
    ctx.fillStyle = '#3ddc6e';
    ctx.fillRect(108, 10, 4, 4);
    ctx.fillStyle = '#2a8fd6';
    ctx.fillRect(116, 10, 4, 4);
    ctx.strokeStyle = '#4a5058';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }, 1, 1, { wrap: false });
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, metalness: 0.3, emissiveMap: leds, emissive: 0xffffff, emissiveIntensity: 1.2 });
}

// Gerät von hinten (offener Schrankrücken): dunkle Rückwand wie im Nahmodell mit Netzteil und Lüfter links,
// Kartenblenden in der Mitte und den Ports rechts, eine grüne Link-LED leuchtet
function createFarDeviceBackMaterial() {
  const draw = (lit) => (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    if (!lit) {
      ctx.fillStyle = '#2a2d32';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#3c4047';
      ctx.fillRect(4, 4, 30, h - 8);                                     // Netzteil
      ctx.fillStyle = '#121416';
      ctx.beginPath();
      ctx.arc(19, h / 2, Math.min(10, h / 2 - 5), 0, Math.PI * 2);       // Lüfter
      ctx.fill();
      ctx.fillStyle = '#4a4f57';
      for (let x = 40; x < 70; x += 6) ctx.fillRect(x, 5, 4, h - 10);    // Kartenblenden
      for (let x = 76; x < w - 6; x += 6) {                              // Ports mit hellem Rand
        ctx.fillStyle = '#9aa0a8';
        ctx.fillRect(x, 10, 5, h - 20);
        ctx.fillStyle = '#0b0c0e';
        ctx.fillRect(x + 1, 11, 3, h - 22);
      }
    }
    ctx.fillStyle = '#3ddc6e';
    ctx.fillRect(76, 4, 3, 3);
  };
  const texture = canvasTexture(128, 32, draw(false), 1, 1, { wrap: false });
  const leds = canvasTexture(128, 32, draw(true), 1, 1, { wrap: false });
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, metalness: 0.4, emissiveMap: leds, emissive: 0xffffff, emissiveIntensity: 1.2 });
}

function dispose(object, keep) {
  object.traverse((o) => {
    if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose();
  });
}

// Höhe eines Schranks mit units HE (wie rackHeight in models/server-hardware.js: Sockel + HE + Dach)
const rackHeightOf = (units) => 0.1 + units * 0.0445 + 0.08;

// layout: core/basement-layout.js (Feldarten, Stufe) · fields: world/basement-fields.js (basement.fields)
// fieldInteraction: { hint(field), hover(field), unhover(), action(field) } für angezielte Trassenfelder (Feld-Index
// aus core/cable-tray.js) · wanPortInteraction(port) → Interaktion je Port an den Internet-Kästen
// spotInteraction(spot) → { hint(), action() } je Stellplatz (Bodenmarkierung)
export function createBunker({ layout, fields, collision, fieldInteraction, wanPortInteraction, spotInteraction }) {
  const frame = new THREE.Group();
  frame.name = 'bunker';
  frame.position.y = BASEMENT_FLOOR_Y;
  fields.group.add(frame);
  const markerMaterial = createMarkerMaterial();
  const perforated = createPerforatedMaterial();
  const farMaterials = createFarRackMaterials();
  const deviceMaterial = createFarDeviceMaterial();
  const deviceBackMaterial = createFarDeviceBackMaterial();
  const highlight = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
  // Geteilte Geometrien (nicht freigeben)
  const markerGeometry = new THREE.PlaneGeometry(BUNKER_RACK_PITCH, BUNKER_RACK_DEPTH).rotateX(-Math.PI / 2);
  const highlightGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const farGeometry = new THREE.BoxGeometry(BUNKER_RACK_PITCH - 0.004, 1, BUNKER_RACK_DEPTH).translate(0, 0.5, 0);
  // Frontplatte eines Geräts: 19 Zoll breit, 1 m hoch (skaliert auf die HE), Vorderseite bei z 0, 0,5 m tief
  const slabGeometry = new THREE.BoxGeometry(0.483, 1, 0.5).translate(0, 0, -0.25);
  // Rückwand eines Geräts (Gehäusebreite ohne Ohren), genauso aufgebaut, sitzt knapp hinter dem Schrankrücken
  const slabBackGeometry = new THREE.BoxGeometry(0.443, 1, 0.5).translate(0, 0, -0.25);
  const shared = new Set([markerGeometry, highlightGeometry, farGeometry, slabGeometry, slabBackGeometry]);

  // Je Bunker-Feld eine Gruppe auf Bodenhöhe im Inhalt des Feldes
  const holders = new Map();
  function holder(area) {
    let h = holders.get(area);
    if (!h) {
      h = new THREE.Group();
      h.name = `bunker-field-${area}`;
      h.position.y = BASEMENT_FLOOR_Y;
      fields.contentGroup(area)?.add(h);
      holders.set(area, h);
    }
    return h;
  }

  // ---------- Je Feld: Trassen, Markierungen, Lochplatten, Schrank-Kästen ----------

  const views = new Map();    // Feld → { key, group, trays, hit, marks, markers, spots, far }
  const fieldOf = (hit) => (hit ? basementFieldAt(hit.point.x, hit.point.z) : null);
  const trayInteraction = {
    hint: (hit) => {
      const field = fieldOf(hit);
      return field === null ? null : fieldInteraction.hint(field);
    },
    hover: (hit) => fieldInteraction.hover?.(fieldOf(hit)),
    unhover: () => fieldInteraction.unhover?.(),
    action: (hit) => {
      const field = fieldOf(hit);
      if (field !== null) fieldInteraction.action(field);
    },
  };

  function buildField(area) {
    const b = fieldBounds(area);
    const g = new THREE.Group();
    g.name = `bunker-view-${area}`;
    // Trassen: Leitern und eine gemeinsame unsichtbare Klickfläche (ein Objekt im Klickstrahl)
    const segments = basementTraySegments(area).map((s) => (s.alongX
      ? { x0: b.minX + s.from, z0: b.minZ + s.at, x1: b.minX + s.to, z1: b.minZ + s.at }
      : { x0: b.minX + s.at, z0: b.minZ + s.from, x1: b.minX + s.at, z1: b.minZ + s.to }));
    const trays = createLadderTrays(segments, { height: TRAY_HEIGHT, ceiling: CEILING_HEIGHT, width: TRAY_WIDTH });
    trays.traverse((o) => { o.castShadow = false; });
    g.add(trays);
    const hitGeos = segments.map((s) => {
      const len = Math.abs(s.x1 - s.x0) + Math.abs(s.z1 - s.z0);
      const alongX = s.z0 === s.z1;
      const geo = new THREE.PlaneGeometry(alongX ? len + 0.2 : TRAY_WIDTH + 0.4, alongX ? TRAY_WIDTH + 0.4 : len + 0.2).rotateX(-Math.PI / 2);
      return geo.translate((s.x0 + s.x1) / 2, TRAY_HEIGHT, (s.z0 + s.z1) / 2);
    });
    let hit = null;
    if (hitGeos.length) {
      hit = new THREE.Mesh(mergeFlat(hitGeos), HIT_SIDE_MATERIAL);
      hit.name = 'bunker-tray-hit';
      hit.userData.interaction = trayInteraction;
      g.add(hit);
    }
    // Markierte Trassenfelder (beim Verlegen): flache gelbe Rechtecke knapp unter der Leiter
    const marks = new THREE.InstancedMesh(highlightGeometry, highlight, 256);
    marks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(256 * 3), 3);
    marks.count = 0;
    marks.frustumCulled = false;
    marks.raycast = () => {};
    marks.renderOrder = 1;
    g.add(marks);
    // Lochplatten vor allen Fronten (kalte Gänge und die Gänge vor den äußeren Reihen)
    const r = BUNKER_ROWS_BOUNDS;
    const coldStrips = [r.minZ - BUNKER_COLD_AISLE / 2, ...[1, 3].map((k) => (BUNKER_ROW_Z[k] + BUNKER_ROW_Z[k + 1]) / 2), r.maxZ + BUNKER_COLD_AISLE / 2];
    const plateGeos = coldStrips.map((z) => {
      const w = r.maxX - r.minX;
      const geo = new THREE.PlaneGeometry(w, BUNKER_COLD_AISLE).rotateX(-Math.PI / 2);
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (w / 0.6), uv.getY(k) * (BUNKER_COLD_AISLE / 0.6));
      return geo.translate(b.minX + (r.minX + r.maxX) / 2, 0.003, b.minZ + z);
    });
    const plates = new THREE.Mesh(mergeFlat(plateGeos), perforated);
    plates.receiveShadow = true;
    plates.raycast = () => {};
    plates.name = 'bunker-cold-aisles';
    g.add(plates);
    // Bodenmarkierungen der Plätze (nur sichtbar beim Tragen eines Schranks)
    const spots = bunkerSpotsIn(area);
    const markers = new THREE.InstancedMesh(markerGeometry, markerMaterial, spots.length);
    markers.count = 0;
    markers.frustumCulled = false;
    markers.renderOrder = 1;
    markers.visible = false;
    markers.name = 'bunker-spots';
    markers.userData.shown = [];
    const spotAt = (h) => (h?.instanceId != null ? markers.userData.shown[h.instanceId] ?? null : null);
    markers.userData.interaction = {
      hint: (h) => {
        const spot = spotAt(h);
        return spot === null ? null : spotInteraction(spot).hint();
      },
      action: (h) => {
        const spot = spotAt(h);
        if (spot !== null) spotInteraction(spot).action();
      },
    };
    g.add(markers);
    // Schränke von weitem
    const far = new THREE.InstancedMesh(farGeometry, farMaterials, spots.length);
    far.count = 0;
    far.raycast = () => {};
    far.castShadow = false;
    far.receiveShadow = true;
    far.name = 'bunker-far-racks';
    g.add(far);
    const wan = buildWan(area, b);
    g.add(wan.group);
    return { group: g, trays, hit, marks, markers, spots, far, marked: false, wan };
  }

  // ---------- Internet-Kästen eines Feldes (#61) ----------

  // Gelber Rahmen um den angezielten Port (beim Zielen auf einen Kasten)
  const aim = new THREE.Mesh(new THREE.BoxGeometry(BASEMENT_WAN_PITCH * 0.95, BASEMENT_WAN_ROW_PITCH * 0.42, 0.004),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd84a).multiplyScalar(1.6), transparent: true, opacity: 0.55, depthWrite: false }));
  aim.raycast = () => {};
  aim.visible = false;
  aim.renderOrder = 2;
  frame.add(aim);
  let wanHit = null;          // geteilte Klickfläche vor der Vorderseite eines Kastens (alle Kästen gleich groß)

  // Port eines Kastens nahe am Treffpunkt (Bodenkoordinaten) oder null – nur, wenn der Strahl die Buchse ungefähr trifft
  function portNear(box, ports, hit) {
    if (!hit) return null;
    const x = hit.point.x;
    const y = hit.point.y - BASEMENT_FLOOR_Y;
    const first = wanPortPosition(ports[0]);
    const col = Math.round(((x - first.x) * box.facing) / BASEMENT_WAN_PITCH);
    const row = Math.round((first.y - y) / BASEMENT_WAN_ROW_PITCH);
    if (col < 0 || col >= BASEMENT_WAN_COLS || row < 0 || row >= BASEMENT_WAN_ROWS) return null;
    const port = ports[row * BASEMENT_WAN_COLS + col];
    const p = wanPortPosition(port);
    return Math.abs(p.x - x) < BASEMENT_WAN_PITCH * 0.6 && Math.abs(p.y - y) < BASEMENT_WAN_ROW_PITCH * 0.5 ? port : null;
  }

  function showAim(port, facing) {
    aim.visible = port !== null;
    if (!aim.visible) return;
    const p = wanPortPosition(port);
    aim.position.set(p.x, p.y, p.z + facing * 0.01);
  }

  // Klick auf einen Kasten: der Port am Treffpunkt verhält sich wie eine eigene Klickfläche (wanPortInteraction)
  function boxInteraction(box, ports) {
    const byPort = new Map();
    const of = (port) => {
      if (!byPort.has(port)) byPort.set(port, wanPortInteraction(port));
      return byPort.get(port);
    };
    let last = null;
    const leave = () => {
      if (last !== null) of(last).unhover?.();
      last = null;
    };
    return {
      hint: (hit) => {
        const port = portNear(box, ports, hit);
        return port === null ? `${box.name} · 33 Ports – auf eine Buchse zielen` : of(port).hint(hit);
      },
      hover: (hit) => {
        const port = portNear(box, ports, hit);
        if (port !== last) leave();
        last = port;
        if (port !== null) of(port).hover?.(hit);
        showAim(port, box.facing);
      },
      unhover: () => {
        leave();
        showAim(null);
      },
      action: (hit) => {
        const port = portNear(box, ports, hit);
        if (port !== null) of(port).action(hit);
      },
    };
  }

  // Kästen, Säulen und Trassen eines Bunker-Feldes; ports: Lage jeder Buchse (Bodenkoordinaten, knapp davor) für
  // Markierung und Kabel in world/server-room.js
  function buildWan(area, b) {
    const boxes = basementWanBoxes(area);
    const group = createWanCabinets(boxes.map((w) => {
      const bottom = w.box.y - w.box.height / 2;
      const entry = fieldCenter(w.entryField);
      return {
        name: w.name, x: w.box.x, backZ: w.box.backZ, facing: w.facing, edgeZ: w.facing > 0 ? b.minZ : b.maxZ,
        column: { w: w.column.maxX - w.column.minX }, box: w.box,
        // Lage der Ports in Kastenkoordinaten (x nach rechts von vorn gesehen, y ab Unterkante)
        ports: basementWanBoxPorts(area, w.index).map((port) => {
          const p = wanPortPosition(port);
          return { x: (p.x - w.box.x) * w.facing, y: p.y - bottom };
        }),
        riser: {
          y0: w.trace.y0, height: w.trace.y1 - w.trace.y0,
          reach: entry ? Math.max(0, Math.abs(entry.z - w.box.backZ) - TRAY_WIDTH / 2) : 0,
          depth: Math.max(0.03, 2 * (Math.abs(w.trace.z - w.box.backZ) - 0.012)),
        },
      };
    }), { ceiling: CEILING_HEIGHT });
    const ports = new Map();
    for (const w of boxes) {
      wanHit ??= new THREE.BoxGeometry(w.box.width, w.box.height, 0.04);
      shared.add(wanHit);
      const list = basementWanBoxPorts(area, w.index);
      const hit = new THREE.Mesh(wanHit, HIT_MATERIAL);
      hit.position.set(w.box.x, w.box.y, w.box.frontZ + w.facing * 0.012);
      hit.name = `wan-box:${area}:${w.index}`;
      hit.userData.interaction = boxInteraction(w, list);
      group.add(hit);
      for (const port of list) {
        const p = wanPortPosition(port);
        ports.set(port, new THREE.Vector3(p.x, p.y, p.z + w.facing * 0.006));
      }
    }
    // Kollision: Säule samt Kasten davor
    const blocks = boxes.map((w) => ({
      minX: w.column.minX, maxX: w.column.maxX,
      minZ: Math.min(w.column.minZ, w.box.frontZ), maxZ: Math.max(w.column.maxZ, w.box.frontZ), level: LEVEL,
    }));
    return { group, ports, blocks };
  }

  // ---------- Abgleich mit den Kellerfeldern ----------

  let signature = null;
  // Trassen, Markierungen und Internet-Kästen an die Feldarten anpassen – billig, solange sich nichts geändert hat.
  // Gibt true zurück, wenn sich etwas geändert hat (Ports an den Kästen neu).
  function sync() {
    const sig = `${layout.stage}:${layout.save().join(',')}`;
    if (sig === signature) return false;
    signature = sig;
    const list = new Set(bunkerFields());
    for (const [area, v] of views) {
      // Feld kein Bunker mehr oder Nachbarn bzw. Nummern geändert (Trassen laufen durch, Schilder): neu bauen
      v.group.removeFromParent();
      v.wan.group.userData.dispose?.();
      dispose(v.group, shared);
      views.delete(area);
    }
    for (const area of list) {
      const v = buildField(area);
      holder(area).add(v.group);
      views.set(area, v);
    }
    aim.visible = false;
    collision.setDynamic('bunker-wan', [...views.values()].flatMap((v) => v.wan.blocks));
    farKey = '';
    return true;
  }

  // Trassenfelder markieren wie im Serverraum: picked hell, path gedämpft – Feld-Indizes aus core/cable-tray.js
  // (nur Keller). Größe je Feld: so lang wie der Abstand zum Nachbarfeld (über Schränken 0,6 m), so breit wie die Leiter.
  function markFields(picked = [], path = []) {
    const byArea = new Map();
    const pickedSet = new Set(picked);
    for (const f of [...new Set([...path, ...picked])]) {
      const c = basementCellOf(f);
      if (!c || !views.has(c.area)) continue;
      if (!byArea.has(c.area)) byArea.set(c.area, []);
      byArea.get(c.area).push({ f, pick: pickedSet.has(f) });
    }
    for (const [area, v] of views) {
      const list = byArea.get(area) ?? [];
      if (!list.length && !v.marked) continue;
      v.marked = list.length > 0;
      let n = 0;
      for (const { f, pick } of list.slice(0, 256)) {
        const c = fieldCenter(f);
        const left = basementFieldAt(c.x - 0.6, c.z) !== null || basementFieldAt(c.x + 0.6, c.z) !== null;
        const wide = left ? 0.56 : TRAY_WIDTH;
        const deep = left ? TRAY_WIDTH : 0.56;
        _m.compose(_p.set(c.x, TRAY_HEIGHT - 0.03, c.z), _q.identity(), _s.set(wide, 1, deep));
        v.marks.setMatrixAt(n, _m);
        v.marks.setColorAt(n, pick ? MARK_PICK : MARK_PATH);
        n++;
      }
      v.marks.count = n;
      v.marks.instanceMatrix.needsUpdate = true;
      v.marks.instanceColor.needsUpdate = true;
    }
  }

  // Bodenmarkierungen: show(spot) → ob die Markierung zu sehen sein soll (nur die freien, beim Tragen eines Schranks)
  function showMarkers(show) {
    for (const v of views.values()) {
      const shown = v.spots.filter(show);
      v.markers.userData.shown = shown;
      shown.forEach((spot, n) => {
        const { x, z } = spotPosition(spot);
        _m.makeTranslation(x, 0.006, z);
        v.markers.setMatrixAt(n, _m);
      });
      v.markers.count = shown.length;
      v.markers.visible = shown.length > 0;
      v.markers.instanceMatrix.needsUpdate = true;
      v.markers.computeBoundingSphere();
    }
  }

  // Schränke, die gerade nicht im Detail gezeichnet werden: [{ slot, units, devices: [{ x, y, z, h, color }] }] – je
  // Feld als einfache Kästen, die Geräte darin als Front- und Rückplatten (Mitte der Frontplatte in Bodenkoordinaten, Höhe h)
  // in je einem InstancedMesh je Feld. key: ändert sich, wenn sich an Schränken oder Geräten etwas ändert.
  let farKey = '';
  function setFarRacks(list, key) {
    if (key === farKey) return;
    farKey = key;
    const byArea = new Map();
    for (const r of list) {
      const p = spotPosition(r.slot);
      if (!p || p.field == null) continue;
      if (!byArea.has(p.field)) byArea.set(p.field, []);
      byArea.get(p.field).push({ ...r, p });
    }
    for (const [area, v] of views) {
      const racks = byArea.get(area) ?? [];
      racks.forEach((r, n) => {
        _q.setFromAxisAngle(UP, spotFacing(r.slot) < 0 ? Math.PI : 0);
        _m.compose(_p.set(r.p.x, 0, r.p.z), _q, _s.set(1, rackHeightOf(r.units), 1));
        v.far.setMatrixAt(n, _m);
      });
      v.far.count = racks.length;
      v.far.instanceMatrix.needsUpdate = true;
      v.far.computeBoundingSphere();
      // Geräte als Frontplatten und – hinter dem offenen Rücken – als Rückwände (Kapazität wächst bei Bedarf)
      const slabs = racks.flatMap((r) => r.devices.map((d) => ({ ...d, angle: spotFacing(r.slot) < 0 ? Math.PI : 0 })));
      v.farDevices = slabMesh(v, v.farDevices, slabGeometry, deviceMaterial, slabs.length, 'bunker-far-devices', true);
      v.farBacks = slabMesh(v, v.farBacks, slabBackGeometry, deviceBackMaterial, slabs.length, 'bunker-far-device-backs', false);
      slabs.forEach((d, n) => {
        _q.setFromAxisAngle(UP, d.angle);
        _m.compose(_p.set(d.x, d.y, d.z), _q, _s.set(1, d.h, 1));
        v.farDevices.setMatrixAt(n, _m);
        v.farDevices.setColorAt(n, _c.setHex(d.color));
        // Rückwand: um die Schranktiefe (plus Abstand vorn und hinten) nach hinten versetzt und umgedreht
        const back = BUNKER_RACK_DEPTH + 0.008;
        _q.setFromAxisAngle(UP, d.angle + Math.PI);
        _m.compose(_p.set(d.x - Math.sin(d.angle) * back, d.y, d.z - Math.cos(d.angle) * back), _q, _s.set(1, d.h, 1));
        v.farBacks.setMatrixAt(n, _m);
      });
      for (const mesh of [v.farDevices, v.farBacks]) {
        mesh.count = slabs.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      v.farDevices.instanceColor.needsUpdate = true;
    }
  }

  // InstancedMesh für Geräteplatten eines Feldes mit Platz für mindestens count Platten (sonst neu und größer)
  function slabMesh(v, mesh, geometry, material, count, name, colored) {
    if (mesh && mesh.instanceMatrix.count >= count) return mesh;
    if (mesh) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    const capacity = Math.max(64, Math.ceil(count * 1.5));
    mesh = new THREE.InstancedMesh(geometry, material, capacity);
    if (colored) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    mesh.raycast = () => {};
    mesh.name = name;
    v.group.add(mesh);
    return mesh;
  }

  return {
    frame, holder, sync, markFields, showMarkers, setFarRacks,
    // Nach einem Neubau der Felder müssen die einfachen Schrank-Kästen neu gesetzt werden
    get farStale() { return farKey === ''; },
    // Lage einer Buchse an einem Internet-Kasten in Bodenkoordinaten des Kellers (für Markierung und Vorschaukabel)
    wanPortPos: (port) => views.get(basementWanPortInfo(port)?.field)?.wan.ports.get(port) ?? null,
    // Alle Ports an den Internet-Kästen mit Lage (leer ohne Bunker-Feld)
    get wanPorts() { return [...views.values()].flatMap((v) => [...v.wan.ports.entries()]); },
  };
}

// Mehrere Geometrien (gleiche Attribute) zu einer zusammenfassen
function mergeFlat(geos) {
  const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
  geos.forEach((g) => g.dispose());
  return merged;
}

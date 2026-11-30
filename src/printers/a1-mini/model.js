// Bambu Lab A1 mini, maßgetreu aus Datenblatt und Produktfotos nachgebaut (347 × 315 × 365 mm ohne Spule).
// Einstieg buildA1Mini(g): setzt die Teile aus diesem Ordner zusammen und legt die userData an, die das Spiel
// braucht (siehe Kopfkommentar in models/printer-model.js): printRig, spoolSlots, camMount, flexTubes, moving.
import * as THREE from 'three';
import { addFlexTube } from '../../models/printer-model-helpers.js';
import { a1MiniMaterials } from './materials.js';
import { buildBase } from './base.js';
import { buildBed } from './bed.js';
import { buildColumn, CABLE_CLIP } from './column.js';
import { buildGantry } from './gantry.js';
import { buildToolhead } from './toolhead.js';
import { createPose } from './motion.js';
import { PLATE, PLATE_TOP, NOZZLE_GAP, HEAD, COLUMN, SPOOL_ROD } from './layout.js';

export function buildA1Mini(g) {
  const m = a1MiniMaterials();
  buildBase(g, m);
  buildColumn(g, m);

  // Druckbett – fährt beim Drucken vor und zurück
  const bedAxis = buildBed(m);
  g.add(bedAxis);

  // Druckkopf: Düse mittig über der Platte, NOZZLE_GAP darüber
  const head = buildToolhead(m);
  const tip = head.userData.tip.position;
  const headX = PLATE.x - tip.x;
  const headY = PLATE_TOP + NOZZLE_GAP + head.userData.nozzleBelowCenter;
  head.position.set(headX, headY, PLATE.z - tip.z + HEAD.z);
  const zAxis = new THREE.Group(); // alles, was mit der Schichthöhe hoch- und runterfährt
  zAxis.add(head);
  buildGantry(zAxis, m, headY);
  g.add(zAxis);
  g.userData.moving = [zAxis]; // fährt mit der Schichthöhe – nicht mit dem Gehäuse verschmelzen
  g.userData.printRig = {
    partParent: bedAxis, // gedruckte Teile liegen auf dem Bett und fahren mit
    head,
    plateCenter: new THREE.Vector3(PLATE.x, PLATE_TOP, PLATE.z),
    pose: createPose({ zAxis, bedAxis, head, headX, plateX: PLATE.x, plateZ: PLATE.z, nozzleGap: NOZZLE_GAP }),
  };

  // Spule hängt hinten an der Säulenkappe, Achse vor/zurück
  g.userData.spoolSlots = [{ position: new THREE.Vector3(COLUMN.x, SPOOL_ROD.y, SPOOL_ROD.to - 0.002), axis: 'z' }];

  // Der echte A1 mini hat keine sichtbare Kamera – die Drucker-Cam filmt von vorne rechts vor der Säule schräg
  // herunter aufs Bett, weit genug vorne, dass der Kopf am rechten Plattenrand nicht davorfährt
  g.userData.camMount = {
    position: new THREE.Vector3(COLUMN.x + 0.015, 0.27, 0.07),
    target: new THREE.Vector3(PLATE.x, PLATE_TOP + 0.02, PLATE.z),
  };

  // Schwarzes Kabel: vom Klemmpunkt oben an der Säule in großem Bogen zur Kupplung oben hinten am Kopf.
  // Zählt nicht zur Gerätegröße (Karton, Stellplatz), wie beim Datenblatt.
  addFlexTube(g, {
    start: CABLE_CLIP.toArray(), startDir: [0, 1, 0],
    endOffset: head.userData.cableAnchor.toArray(), endDir: [0, 1, 0], radius: 0.0032, material: m.cable,
  });
  for (const tube of g.userData.flexTubes) tube.userData.noBounds = true;
}

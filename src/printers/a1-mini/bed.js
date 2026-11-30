// Druckbett des A1 mini: dunkler Träger auf dem Y-Schlitten, Heizbett aus Aluminium und schwarze, glatte
// PEI-Platte (180 mm) mit angeschrägten Ecken und Laschen hinten. Alles in einer Gruppe, die beim Drucken vor
// und zurück fährt.
import * as THREE from 'three';
import { box, rbox, cylinder } from '../../models/mesh-helpers.js';
import { PLATE, CARRIER_Y, BED_Y, PLATE_TOP } from './layout.js';

// Federstahlplatte als flaches Achteck (Ecken 6 mm angeschrägt), Oberseite bei y = 0, Mitte im Ursprung.
// Die Textur liegt genau einmal über der Oberseite (oben im Bild = hinten).
function createSheet(size, thickness, material) {
  const h = size / 2;
  const c = 0.006;
  const s = new THREE.Shape();
  s.moveTo(-h + c, -h);
  s.lineTo(h - c, -h);
  s.lineTo(h, -h + c);
  s.lineTo(h, h - c);
  s.lineTo(h - c, h);
  s.lineTo(-h + c, h);
  s.lineTo(-h, h - c);
  s.lineTo(-h, -h + c);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  // UV der Form ist in Metern (−h … h) → auf 0 … 1 umrechnen
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / size + 0.5, uv.getY(i) / size + 0.5);
  geo.rotateX(-Math.PI / 2); // Form-y → −z (hinten), Auszug → +y
  geo.translate(0, -thickness, 0);
  return new THREE.Mesh(geo, material);
}

export function buildBed(m) {
  const bedAxis = new THREE.Group();
  const { x, z, size } = PLATE;

  // Y-Schlitten und Träger (Kreuz aus zwei Streben wie unter dem echten Bett)
  bedAxis.add(rbox(0.05, 0.004, 0.06, 0.0015, m.dark, x, CARRIER_Y + 0.002, z));
  bedAxis.add(rbox(0.15, 0.005, 0.03, 0.002, m.dark, x, CARRIER_Y + 0.0055, z));
  bedAxis.add(rbox(0.03, 0.005, 0.15, 0.002, m.dark, x, CARRIER_Y + 0.0055, z));
  // Nivellier-Abstandshalter an den Ecken
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      bedAxis.add(cylinder(0.004, 0.004, 0.008, 10, m.dark, x + sx * (size / 2 - 0.015), CARRIER_Y + 0.004, z + sz * (size / 2 - 0.015)));
    }
  }

  // Heizbett mit Kabel hinten
  bedAxis.add(rbox(size + 0.004, 0.006, size + 0.004, 0.004, m.bed, x, BED_Y + 0.003, z));
  bedAxis.add(box(0.03, 0.004, 0.016, m.black, x, BED_Y + 0.001, z - size / 2 - 0.006));

  // Federstahlplatte: schwarz, glatt, mit Aufdruck; hinten an den Ecken kleine Laschen
  const sheet = createSheet(size, 0.0025, m.plate);
  sheet.position.set(x, PLATE_TOP, z);
  bedAxis.add(sheet);
  for (const sx of [-1, 1]) {
    bedAxis.add(rbox(0.014, 0.0015, 0.008, 0.002, m.plate, x + sx * (size / 2 - 0.016), PLATE_TOP - 0.00075, z - size / 2 - 0.003));
  }
  return bedAxis;
}

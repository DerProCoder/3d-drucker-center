// Säule des A1 mini (Z-Achse) hinten rechts: Aluminium mit Reihe kleiner Schrauben und Führungsschlitz vorne,
// dunkelgraue Kappe oben, dahinter der Spulenhalter. Außerdem das feste Stück des schwarzen Kabels, das an der
// Säule hinunter in den Sockel läuft (das bewegliche Stück zum Kopf entsteht in model.js).
import * as THREE from 'three';
import { box, rbox, cylinder } from '../../models/mesh-helpers.js';
import { FOOT, COLUMN, SPOOL_ROD } from './layout.js';

// Punkt oben an der Säule, an dem das bewegliche Kabelstück beginnt
export const CABLE_CLIP = new THREE.Vector3(COLUMN.x + COLUMN.w / 2 + 0.006, COLUMN.top - 0.012, COLUMN.z - 0.021);

export function buildColumn(g, m) {
  const { x, z, w, d, top, capH } = COLUMN;
  const bodyH = top - capH - FOOT;
  const front = z + d / 2;

  g.add(rbox(w, bodyH + 0.004, d, 0.006, m.aluColumn, x, FOOT + bodyH / 2, z));
  // Seitenflächen etwas dunkler abgesetzt (Profilnut an der rechten Seite)
  g.add(box(0.001, bodyH - 0.03, 0.006, m.shellShade, x + w / 2 + 0.0004, FOOT + bodyH / 2, z + 0.012));
  // Vorne: Führungsschlitz rechts, Schraubenreihe links
  g.add(box(0.004, bodyH - 0.07, 0.0012, m.dark, x + 0.013, FOOT + 0.035 + (bodyH - 0.07) / 2, front + 0.0004));
  for (let y = 0.1; y < top - capH - 0.02; y += 0.032) {
    const screw = cylinder(0.0014, 0.0014, 0.001, 10, m.cap, x - 0.012, y, front + 0.0004);
    screw.rotation.x = Math.PI / 2;
    g.add(screw);
  }

  // Dunkelgraue Kappe oben
  g.add(rbox(w + 0.003, capH, d + 0.003, 0.008, m.cap, x, top - capH / 2, z));
  g.add(box(w - 0.012, 0.0012, 0.001, m.dark, x, top - capH + 0.006, z + d / 2 + 0.0018));

  // Spulenhalter hinten an der Kappe: kurzer Halter, helle Stange nach hinten
  const back = z - d / 2;
  g.add(rbox(0.02, 0.016, 0.01, 0.003, m.cap, x, SPOOL_ROD.y, back - 0.002));
  const rodLen = SPOOL_ROD.from - SPOOL_ROD.to;
  const rod = cylinder(0.008, 0.008, rodLen, 20, m.rod, x, SPOOL_ROD.y, SPOOL_ROD.from - rodLen / 2);
  rod.rotation.x = Math.PI / 2;
  g.add(rod);
  const stop = cylinder(0.0105, 0.0105, 0.003, 20, m.cap, x, SPOOL_ROD.y, SPOOL_ROD.to + 0.0015);
  stop.rotation.x = Math.PI / 2;
  g.add(stop);

  // Festes Kabelstück: vom Klemmpunkt oben rechts hinten an der Säule hinunter in den Sockel
  const points = [
    CABLE_CLIP.clone(),
    new THREE.Vector3(CABLE_CLIP.x + 0.003, 0.26, CABLE_CLIP.z - 0.002),
    new THREE.Vector3(CABLE_CLIP.x + 0.008, 0.15, CABLE_CLIP.z - 0.004),
    new THREE.Vector3(CABLE_CLIP.x + 0.01, 0.095, CABLE_CLIP.z - 0.012),
    new THREE.Vector3(CABLE_CLIP.x + 0.004, 0.074, CABLE_CLIP.z - 0.026),
    new THREE.Vector3(CABLE_CLIP.x - 0.01, FOOT + 0.06, CABLE_CLIP.z - 0.034),
  ];
  const curve = new THREE.CatmullRomCurve3(points);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.0032, 8, false), m.cable));
  // Klemme, die das Kabel oben hält
  g.add(rbox(0.01, 0.012, 0.01, 0.002, m.cap, CABLE_CLIP.x - 0.002, CABLE_CLIP.y - 0.004, CABLE_CLIP.z));
}

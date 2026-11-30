// Sockel des A1 mini: links flacher, abgerundeter Block unter dem Bett (Y-Achse), rechts höherer Kasten mit
// Touchscreen vorne, „Bambu Lab“ darunter, Lüftungsschlitzen und Anschlüssen an der rechten Seite.
import * as THREE from 'three';
import { box, rbox, cylinder } from '../../models/mesh-helpers.js';
import { createLabel } from '../../models/printer-parts.js';
import { screenTexture } from './textures.js';
import { FOOT, Y_BLOCK, BRIDGE, SCREEN_BOX } from './layout.js';

export function buildBase(g, m) {
  // Gummifüße unter beiden Sockelteilen
  for (const [x, w, d] of [[Y_BLOCK.x, Y_BLOCK.w, Y_BLOCK.d], [SCREEN_BOX.x, SCREEN_BOX.w, SCREEN_BOX.d]]) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        g.add(cylinder(0.008, 0.009, FOOT, 14, m.rubber, x + sx * (w / 2 - 0.016), FOOT / 2, sz * (d / 2 - 0.02)));
      }
    }
  }

  // Linker Block: Y-Achse mit heller Schienenabdeckung oben
  const yTop = FOOT + Y_BLOCK.h;
  g.add(rbox(Y_BLOCK.w, Y_BLOCK.h, Y_BLOCK.d, 0.016, m.shell, Y_BLOCK.x, FOOT + Y_BLOCK.h / 2, 0));
  g.add(rbox(0.04, 0.004, Y_BLOCK.d - 0.04, 0.0018, m.shellShade, Y_BLOCK.x, yTop + 0.001, 0));
  g.add(box(0.008, 0.0012, Y_BLOCK.d - 0.06, m.black, Y_BLOCK.x, yTop + 0.003, 0)); // Führungsschlitz
  // Dunkle Fuge unten rundum (Bodenplatte)
  g.add(rbox(Y_BLOCK.w - 0.004, 0.004, Y_BLOCK.d - 0.004, 0.002, m.dark, Y_BLOCK.x, FOOT + 0.002, 0));

  // Verbindungsstück zwischen den Blöcken (zurückgesetzt, etwas dunkler)
  g.add(rbox(BRIDGE.w + 0.01, BRIDGE.h, BRIDGE.d, 0.01, m.shellShade, BRIDGE.x, FOOT + BRIDGE.h / 2, BRIDGE.z));

  // Rechter Kasten
  const bx = SCREEN_BOX.x;
  const front = SCREEN_BOX.d / 2;
  g.add(rbox(SCREEN_BOX.w, SCREEN_BOX.h, SCREEN_BOX.d, 0.012, m.shell, bx, FOOT + SCREEN_BOX.h / 2, 0));
  g.add(rbox(SCREEN_BOX.w - 0.004, 0.004, SCREEN_BOX.d - 0.004, 0.002, m.dark, bx, FOOT + 0.002, 0));

  // Touchscreen vorne: dunkle Glasblende, Anzeige oben, „Bambu Lab“ unten
  const panel = new THREE.Group();
  panel.add(rbox(0.064, 0.05, 0.004, 0.005, m.black));
  const display = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.031), new THREE.MeshBasicMaterial({ map: screenTexture() }));
  display.position.set(0, 0.006, 0.0021);
  panel.add(display);
  const logo = createLabel('Bambu Lab', 0.0042, '#c9ccd0', 600);
  logo.position.set(0, -0.0175, 0.0022);
  panel.add(logo);
  panel.position.set(bx, FOOT + SCREEN_BOX.h * 0.5, front - 0.0008); // steht 1 mm vor der Front
  g.add(panel);

  // Rechte Seite: Lüftungsschlitze vorne, drei Anschlüsse dahinter (Strom, USB, Karte)
  const side = bx + SCREEN_BOX.w / 2 + 0.0008;
  for (let i = 0; i < 9; i++) {
    const slot = rbox(0.0015, 0.0022, 0.03, 0.0008, m.dark, side, FOOT + 0.017 + i * 0.0038, 0.035);
    g.add(slot);
  }
  g.add(rbox(0.002, 0.016, 0.034, 0.006, m.shellShade, side, FOOT + 0.032, -0.012)); // Anschlussfeld
  for (let i = 0; i < 3; i++) {
    g.add(rbox(0.002, 0.008, 0.006, 0.002, m.black, side + 0.0005, FOOT + 0.032, -0.024 + i * 0.012));
  }
}

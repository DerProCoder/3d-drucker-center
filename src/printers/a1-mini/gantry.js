// Bewegliches Portal des A1 mini (fährt mit der Schichthöhe): schmaler Alu-Ausleger von der Säule nach links mit
// dunklem Endstück, das nach unten hängt, und der Schlitten an der Säule mit Aufdruck „A1 mini“ und Drehknopf.
import { box, rbox, cylinder } from '../../models/mesh-helpers.js';
import { createLabel } from '../../models/printer-parts.js';
import { ARM, CARRIAGE, BRAND_FONT } from './layout.js';

// headY: Höhe der Kopfmitte in Ruhe; alles wird in zAxis gehängt
export function buildGantry(zAxis, m, headY) {
  // Ausleger: Alu-Profil mit Führungsnut und Schraubenpunkten vorne
  const armY = headY - ARM.belowHead;
  const armLen = ARM.right - ARM.left;
  const armX = ARM.left + armLen / 2;
  const armFront = ARM.z + ARM.d / 2;
  zAxis.add(rbox(armLen, ARM.h, ARM.d, 0.003, m.alu, armX, armY, ARM.z));
  zAxis.add(box(armLen - 0.02, 0.0016, 0.001, m.shellShade, armX, armY + 0.004, armFront + 0.0004));
  for (let x = ARM.left + 0.03; x < CARRIAGE.left; x += 0.045) {
    const screw = cylinder(0.0014, 0.0014, 0.001, 8, m.cap, x, armY - 0.003, armFront + 0.0004);
    screw.rotation.x = Math.PI / 2;
    zAxis.add(screw);
  }
  // Riemen oben auf dem Arm
  zAxis.add(box(armLen - 0.03, 0.0012, 0.006, m.rubber, armX + 0.01, armY + ARM.h / 2 + 0.0006, ARM.z - 0.006));

  // Endstück links: dunkelgraue Kappe, darunter ein hängender Bügel mit kleinem Fuß nach rechts (Schneidanschlag)
  const capW = 0.016;
  zAxis.add(rbox(capW, ARM.h + 0.008, ARM.d + 0.006, 0.004, m.cap, ARM.left + capW / 2, armY, ARM.z));
  const hangX = ARM.left + 0.006;
  const hangTop = armY - ARM.h / 2;
  zAxis.add(rbox(0.009, 0.042, 0.012, 0.002, m.cap, hangX, hangTop - 0.019, armFront - 0.004));
  zAxis.add(rbox(0.048, 0.012, 0.016, 0.003, m.cap, ARM.left + 0.024, hangTop - 0.042, armFront - 0.004));
  zAxis.add(box(0.016, 0.004, 0.001, m.dark, ARM.left + 0.034, hangTop - 0.042, armFront + 0.0042));

  // Schlitten an der Säule: umgreift die Säule vorne und ragt rechts heraus
  const cw = CARRIAGE.right - CARRIAGE.left;
  const cd = CARRIAGE.front - CARRIAGE.back;
  const cx = CARRIAGE.left + cw / 2;
  const cy = headY - CARRIAGE.belowHead;
  const cz = CARRIAGE.back + cd / 2;
  zAxis.add(rbox(cw, CARRIAGE.h, cd, 0.006, m.shell, cx, cy, cz));
  // Dunkle Fuge, wo der Arm in den Schlitten läuft
  zAxis.add(box(0.002, ARM.h + 0.004, ARM.d + 0.002, m.dark, CARRIAGE.left - 0.001, armY, ARM.z));
  // Drehknopf rechts (Z-Feinverstellung)
  const knob = cylinder(0.0065, 0.0065, CARRIAGE.knobRight - CARRIAGE.right, 18, m.cap,
    (CARRIAGE.right + CARRIAGE.knobRight) / 2, cy + 0.012, cz + 0.012);
  knob.rotation.z = Math.PI / 2;
  zAxis.add(knob);

  // Aufdruck vorne: kleines „Bambu Lab“ über großem „A1“ und „mini“
  const faceZ = CARRIAGE.front + 0.0006;
  const labelX = CARRIAGE.left + 0.022;
  const brand = createLabel('Bambu Lab', 0.0036, '#55595f', 600, 0, BRAND_FONT);
  brand.position.set(labelX + 0.004, cy + 0.016, faceZ);
  zAxis.add(brand);
  const big = createLabel('A1', 0.012, '#3a3d42', 600, 0, BRAND_FONT);
  big.position.set(labelX + 0.024, cy + 0.013, faceZ);
  zAxis.add(big);
  const mini = createLabel('mini', 0.0035, '#3a3d42', 600, 0, BRAND_FONT);
  mini.position.set(labelX + 0.037, cy + 0.0085, faceZ);
  zAxis.add(mini);
  // Typenschild-Zeile unten
  zAxis.add(box(0.018, 0.0012, 0.0005, m.shellShade, labelX + 0.006, cy - 0.016, faceZ));
}


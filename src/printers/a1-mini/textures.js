// Prozedurale Texturen des A1 mini (per Canvas gezeichnet, keine Bilddateien):
// gebürstetes Aluminium, schwarze glatte PEI-Platte und die Anzeige des Touchscreens.
import { canvasTexture, rand } from '../../models/canvas-texture.js';

const cache = {};
const once = (key, make) => (cache[key] ??= make());

// Gebürstetes Aluminium: feine helle und dunkle Längsstriche (Bürstrichtung entlang u)
export const brushedAluTexture = () => once('alu', () => canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#c4c8cc';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) {
    const v = Math.random() < 0.5 ? 255 : 70;
    ctx.fillStyle = `rgba(${v},${v},${v},${rand(0.02, 0.06)})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, rand(30, 160), rand(0.6, 1.4));
  }
}, 1, 1));

// Glatte schwarze PEI-Platte („Bambu Smooth PEI Plate“): leichter Glanzverlauf, Aufdruck längs am linken Rand
// (von vorne nach hinten zu lesen), vorne links das Etikett „PLA/ABS/PETG“. Oben im Bild = hinten auf dem Bett.
export const plateTexture = () => once('plate', () => canvasTexture(512, 512, (ctx, w, h) => {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#2a2b2e');
  bg.addColorStop(0.5, '#222326');
  bg.addColorStop(1, '#1d1e20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 12000; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rand(0, 0.025)})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  }
  // Aufdruck am linken Rand, um 90° gedreht
  ctx.save();
  ctx.translate(34, h * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = 'rgba(235,235,238,0.85)';
  ctx.font = '600 26px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Bambu Smooth PEI Plate', 0, 0);
  ctx.restore();
  // Etikett vorne links: kleines Symbol und Materialliste
  ctx.strokeStyle = 'rgba(235,235,238,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, h - 34, 14, 14);
  ctx.fillStyle = 'rgba(235,235,238,0.75)';
  ctx.font = '600 14px "Segoe UI", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('PLA/ABS/PETG', 44, h - 27);
}, 1, 1, { wrap: false }));

// Startbildschirm des Touchscreens: Logo oben, vier Symbole darunter (wie auf dem Foto des echten Geräts)
export const screenTexture = () => once('screen', () => canvasTexture(320, 200, (ctx, w, h) => {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#202327');
  bg.addColorStop(1, '#121417');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Kopfzeile: WLAN und Uhrzeit
  ctx.fillStyle = '#00ae42';
  [6, 10, 14].forEach((bh, i) => ctx.fillRect(w - 52 + i * 8, 22 - bh, 5, bh));
  ctx.fillStyle = '#c8ccd0';
  ctx.font = '600 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText('A1 mini', 12, 20);
  // Bambu-Logo als stilisierte Raute
  ctx.fillStyle = '#e8eaec';
  ctx.beginPath();
  ctx.moveTo(w / 2, 46); ctx.lineTo(w / 2 + 18, 64); ctx.lineTo(w / 2, 82); ctx.lineTo(w / 2 - 18, 64);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1a1c1f';
  ctx.fillRect(w / 2 - 2, 50, 4, 28);
  // Vier Kacheln mit Symbolen
  const icons = ['⌂', '▶', '▤', '⚙'];
  icons.forEach((icon, i) => {
    const x = 28 + i * 70;
    ctx.fillStyle = '#2b2f34';
    ctx.fillRect(x, 112, 54, 50);
    ctx.fillStyle = i === 1 ? '#00ae42' : '#d0d4d8';
    ctx.font = '26px "Segoe UI Symbol", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, x + 27, 138);
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#6c737b';
  ctx.font = '13px "Segoe UI", Arial, sans-serif';
  ctx.fillText('Bereit', 12, h - 14);
}, 1, 1, { wrap: false }));

// Dasselbe Bürstbild senkrecht (für die Säule): Kopie, die sich das Bild mit dem Original teilt
export const brushedAluVerticalTexture = () => once('aluV', () => {
  const t = brushedAluTexture().clone();
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2;
  t.needsUpdate = true;
  return t;
});

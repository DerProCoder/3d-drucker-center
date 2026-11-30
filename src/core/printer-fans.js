// Lüftersteuerung der Drucker wie bei Bambu: Beim Drucken stellt der Drucker die Lüfter selbst nach einem
// Materialprofil ein. Verstellt man einen Lüfter während des Drucks, gilt das nur bis zur nächsten Schicht
// (vorübergehender Override), danach setzt der Drucker wieder seinen Wert. Pausiert oder ohne Druck gelten die
// Handwerte (printer.fans). Nach dem Druckende läuft der Kammerlüfter eine Weile nach.
// Nur Ton und Anzeige, keine Spielwirkung. Reine Logik ohne Three.js und DOM.
//
// Laufzustand je Drucker in printer.fanRun = { overrides: { [fanId]: { value, minutes } }, cooldown: Minuten } –
// flüchtig: save.js schreibt nur ausdrücklich genannte Felder, fanRun gehört nicht dazu.
import { clampFan, fansFor } from './printer-catalog.js';

// Spielzeit: 1 echte Sekunde = 1/3 Spielminute (GAME_MINUTES_PER_SECOND in economy.js). Hier als Zahl, weil
// economy.js dieses Modul importiert und ein Rück-Import beim Laden noch nicht belegt wäre.
const GAME_MINUTES_PER_REAL_SECOND = 1 / 3;

// Die Simulation kennt keine einzelnen Schichten – eine „Schicht“ dauert hier fest etwa 15 echte Sekunden
export const FAN_OVERRIDE_MINUTES = 15 * GAME_MINUTES_PER_REAL_SECOND; // 5 Spielminuten
// Nachlauf des Kammerlüfters nach dem Druckende: etwa eine echte Minute mit mindestens 60 %
export const FAN_COOLDOWN_MINUTES = 60 * GAME_MINUTES_PER_REAL_SECOND; // 20 Spielminuten
export const FAN_COOLDOWN_PERCENT = 60;

// Lüfterwerte des Druckers beim Drucken je Material (Prozent), angelehnt an die Bambu-Studio-Profile
export const FAN_PROFILES = {
  PLA: { part: 100, aux: 70, chamber: 30 },
  PETG: { part: 50, aux: 30, chamber: 20 },
  TPU: { part: 100, aux: 50, chamber: 20 },
  ABS: { part: 30, aux: 0, chamber: 0 }, // auch ASA
  PC: { part: 20, aux: 0, chamber: 0 },  // auch PA (Nylon)
};

// Material → Profil. Varianten (CF/GF, Silk, Matt, HF …) zählen wie ihr Grundmaterial, Unbekanntes wie PLA.
export function fanProfileFor(material) {
  const m = String(material ?? '').toUpperCase().trim();
  if (/^(PETG|PET|PCTG|COPE)/.test(m)) return FAN_PROFILES.PETG;
  if (/^(TPU|TPE)/.test(m)) return FAN_PROFILES.TPU;
  if (/^(ABS|ASA|HIPS)/.test(m)) return FAN_PROFILES.ABS;
  if (/^(PC|PA|PPA|PPS|NYLON)/.test(m)) return FAN_PROFILES.PC;
  return FAN_PROFILES.PLA; // PLA, PVA, Silk, Matt und Unbekanntes
}

// Automatische Lüfterwerte eines Modells beim Drucken mit diesem Material – nur die Lüfter, die es hat
export function autoFanSpeeds(model, material) {
  const profile = fanProfileFor(material);
  return Object.fromEntries(fansFor(model).map((id) => [id, profile[id] ?? 0]));
}

const runOf = (printer) => (printer.fanRun ??= { overrides: {}, cooldown: 0 });
const isPrinting = (printer) => printer.job?.status === 'printing';
const hasCooldown = (printer) => fansFor(printer.model).includes('chamber') && (printer.fanRun?.cooldown ?? 0) > 0;

// Was gilt gerade für diesen Lüfter: 'auto' (Materialprofil), 'override' (Hand-Änderung bis zur nächsten Schicht),
// 'cooldown' (Nachlauf des Kammerlüfters) oder 'manual' (Handwert)
export function fanState(printer, fanId) {
  if (isPrinting(printer)) return printer.fanRun?.overrides?.[fanId] ? 'override' : 'auto';
  if (fanId === 'chamber' && hasCooldown(printer)) return 'cooldown';
  return 'manual';
}

// Wirksamer Wert eines Lüfters jetzt (0–100). material: Material des laufenden Drucks
export function fanSpeed(printer, fanId, material) {
  const manual = printer.fans?.[fanId] ?? 0;
  switch (fanState(printer, fanId)) {
    case 'override': return printer.fanRun.overrides[fanId].value;
    case 'auto': return fanProfileFor(material)[fanId] ?? 0;
    case 'cooldown': return Math.max(FAN_COOLDOWN_PERCENT, manual);
    default: return manual;
  }
}

// Wirksame Werte aller Lüfter des Modells { [fanId]: 0–100 } (Laser: {})
export function fanSpeeds(printer, material) {
  return Object.fromEntries(fansFor(printer.model).map((id) => [id, fanSpeed(printer, id, material)]));
}

// Hand-Änderung während des Drucks: gilt bis zur nächsten Schicht. Gibt zurück, ob sich etwas geändert hat.
export function setFanOverride(printer, fanId, percent) {
  const run = runOf(printer);
  const value = clampFan(Number(percent));
  const before = run.overrides[fanId];
  run.overrides[fanId] = { value, minutes: FAN_OVERRIDE_MINUTES }; // jeder Klick startet die Schicht neu
  return !before || before.value !== value;
}

// Druck zu Ende (fertig, fehlgeschlagen, abgebrochen): Overrides fallen weg, der Kammerlüfter läuft nach
export function startFanCooldown(printer) {
  const run = runOf(printer);
  run.overrides = {};
  run.cooldown = fansFor(printer.model).includes('chamber') ? FAN_COOLDOWN_MINUTES : 0;
}

// Zeit voranschreiben lassen (Spielminuten). Gibt zurück, ob sich ein wirksamer Zustand geändert hat
// (Override oder Nachlauf zu Ende), damit das Druckermenü neu zeichnen kann.
export function tickFans(printer, gameMinutes) {
  const run = printer.fanRun;
  if (!run) return false;
  let changed = false;
  if (isPrinting(printer)) {
    run.cooldown = 0; // neuer Druck läuft – der Drucker regelt selbst
    for (const [id, o] of Object.entries(run.overrides)) {
      o.minutes -= gameMinutes;
      if (o.minutes <= 0) {
        delete run.overrides[id];
        changed = true;
      }
    }
    return changed;
  }
  // Pausiert oder kein Druck: Overrides gelten nicht mehr, es zählen die Handwerte
  if (Object.keys(run.overrides).length) {
    run.overrides = {};
    changed = true;
  }
  if (run.cooldown > 0) {
    run.cooldown -= gameMinutes;
    if (run.cooldown <= 0) {
      run.cooldown = 0;
      changed = true;
    }
  }
  return changed;
}

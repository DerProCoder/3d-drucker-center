// Druckermenü (PC-App): links eine kompakte Liste aller Drucker (Vorschaubild, Status, Fortschritt, Restzeit),
// rechts die Details des gewählten Druckers. Läuft ein Druck, zeigt sie das Teil groß mit Fortschritt; ist der
// Drucker bereit, wählt man Filament, Vorlage (Bildergalerie), Farben, Anzahl und Tempo und startet. Zeiten stehen in
// echter Zeit. Der Laser R1 hat eine eigene Detailkarte (Platte, Text oder Motiv, Vorschau).
import {
  FAILURES, FAN_STEP, LASER_MOTIFS, LASER_TEMPLATES, LASER_TEXT_MAX, LED_COLORS, PRINT_TEMPLATES, fansFor, filamentById,
  filamentColorName, filamentLabel, templateById, speedById, speedModesFor, woodById,
} from '../core/catalog.js';
import { t } from '../core/i18n.js';
import {
  DAMP, GAME_MINUTES_PER_SECOND, NOZZLE_POKES, NOZZLE_WORN, WASTE_BIN_GRAMS, WASTE_EMPTY_AT, WET, plateLayout,
} from '../core/economy.js';
import {
  CHANGER_TIME, DUAL_NOZZLE_TIME, SINGLE_NOZZLE_TIME, SINGLE_NOZZLE_WASTE, hasDualNozzle, hasNozzleChanger,
  colorCount, hasWasteBin, isMultiColor, isTwoColor, partColors, usesDualNozzle,
  waitingFilament,
} from '../core/two-color.js';
import { renderPartPreview } from './printer-preview.js';
import { isLaser, laserDesign, laserJobLabel, laserProblem } from '../core/laser.js';
import { drawSheetPreview } from '../models/laser-art.js';
import { formatMinutes, realTime } from '../core/format.js';
import { DRY_RACK_LABEL } from '../core/basement-storage.js';

// Eigenen Text sicher in HTML einsetzen (Gravurtext im Eingabefeld)
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Farbpunkt(e) eines Teils oder Drucks: einer, bei zweifarbigen zwei, mehrfarbig einer pro Farbe.
// Nimmt einzelne Filament-IDs oder eine Liste.
export function colorDots(...filamentIds) {
  return filamentIds.flat().filter(Boolean)
    .map((id) => `<span class="dot" style="--c:${filamentById(id).hex}"></span>`).join('');
}

// Zeitformatierer stehen in core/format.js; hier weitergereicht, damit bestehende Importe funktionieren
export { formatMinutes, realTime };

const hexOf = (filamentId) => (filamentId ? filamentById(filamentId)?.hex ?? null : null);

export function createPrinterMenu(economy) {
  const selectedTemplate = new Map(); // Drucker-ID → gewählte Vorlage (nur Anzeige-Zustand)
  const selectedCount = new Map();    // Drucker-ID → gewünschte Anzahl Teile auf der Platte
  let selectedPrinter = null;         // Drucker-ID in der Detailansicht (nur Anzeige-Zustand)

  // Gewählte Anzahl, begrenzt auf das, was auf die Platte passt (mindestens 1)
  function countFor(p, template) {
    const max = Math.max(1, plateLayout(template, p.model.build).max);
    return Math.min(selectedCount.get(p.id) ?? 1, max);
  }

  function statusOf(p) {
    if (p.location === 'shipping') return { text: `Unterwegs – kommt in ${Math.ceil(p.arriveIn)} s`, cls: 'idle' };
    if (p.location === 'floor') return { text: 'Liegt auf dem Boden – aufheben und auf den Tisch stellen', cls: 'idle' };
    if (p.location === 'storage') return { text: 'Noch im Karton im Abstellraum', cls: 'idle' };
    if (p.location === 'basement') return { text: 'Noch im Karton – 📍 Keller-Lager', cls: 'idle' };
    if (p.location === 'carried') return { text: 'Wird gerade getragen', cls: 'idle' };
    const job = p.job;
    if (!job && p.clogged) return { text: `🪡 Düse verstopft – am Drucker freistechen (${p.nozzlePokes}/${NOZZLE_POKES})`, cls: 'failed' };
    if (!job) return { text: 'Bereit', cls: 'ready' };
    const count = job.pieces ?? job.count ?? 1;
    const name = job.laser ? laserJobLabel(job) : `${count > 1 ? `${count} × ` : ''}${templateById(job.templateId).name}`;
    const pct = Math.floor(job.progress * 100);
    if (job.status === 'done') return { text: `Fertig: ${name} – ${count > 1 ? 'Teile' : 'Teil'} entnehmen (PC oder am Drucker)`, cls: 'done' };
    if (job.status === 'failed') {
      return { text: `⚠️ Fehldruck bei ${pct} %: ${FAILURES[job.failure].text}. Am Drucker wegräumen!`, cls: 'failed' };
    }
    if (job.pauseReason === 'filament') {
      const dry = economy.overflow?.dryStock(waitingFilament(job)) ?? 0; // Spulen im Keller-Lager (#53)
      const where = dry ? ` (${DRY_RACK_LABEL}: ${dry})` : '';
      return { text: `🧵 Filament leer bei ${pct} % – neue Spule ${filamentLabel(filamentById(waitingFilament(job)))} einlegen${where}`, cls: 'paused' };
    }
    if (job.pauseReason === 'waste') {
      return { text: `🗑️ Mülleimer voll bei ${pct} % – leeren, dann geht es weiter`, cls: 'paused' };
    }
    if (job.pauseReason === 'power') {
      return { text: `⚡ Stromausfall bei ${pct} % – der Druck wartet auf Strom und läuft danach von selbst weiter`, cls: 'paused' };
    }
    if (job.status === 'paused') return { text: `Pausiert: ${name} – ${pct} %`, cls: 'paused' };
    const remaining = economy.remainingMinutes(p);
    const realMinutes = remaining / GAME_MINUTES_PER_SECOND / 60;
    return {
      text: `${job.laser ? 'Lasert' : 'Druckt'}: ${name} – ${pct} % · noch ${formatMinutes(remaining)} (echt ca. ${formatMinutes(realMinutes)})`,
      cls: 'printing',
    };
  }

  const jobName = (job) => {
    const count = job.pieces ?? job.count ?? 1;
    return job.laser ? laserJobLabel(job) : `${count > 1 ? `${count} × ` : ''}${templateById(job.templateId).name}`;
  };
  const realLeft = (p) => realTime(economy.remainingMinutes(p));

  // Kurzer Status für die Liste links
  function rowStatus(p) {
    if (p.location === 'shipping') return { text: `Unterwegs · ${Math.ceil(p.arriveIn)} s`, cls: 'idle' };
    if (p.location === 'floor') return { text: 'Liegt auf dem Boden', cls: 'idle' };
    if (p.location === 'storage') return { text: 'Im Abstellraum', cls: 'idle' };
    if (p.location === 'basement') return { text: '📍 Keller-Lager', cls: 'idle' };
    if (p.location === 'carried') return { text: 'Wird getragen', cls: 'idle' };
    const job = p.job;
    if (!job && p.clogged) return { text: 'Düse verstopft', cls: 'failed' };
    if (!job) return { text: 'Bereit', cls: 'ready' };
    const pct = Math.floor(job.progress * 100);
    if (job.status === 'done') return { text: 'Fertig – entnehmen', cls: 'done' };
    if (job.status === 'failed') return { text: `Fehldruck bei ${pct} %`, cls: 'failed' };
    if (job.pauseReason === 'filament') return { text: `Filament leer · ${pct} %`, cls: 'paused' };
    if (job.pauseReason === 'waste') return { text: `Mülleimer voll · ${pct} %`, cls: 'paused' };
    if (job.pauseReason === 'power') return { text: `⚡ Stromausfall · ${pct} %`, cls: 'paused' };
    if (job.status === 'paused') return { text: `Pausiert · ${pct} %`, cls: 'paused' };
    return { text: `${pct} % · ${realLeft(p)}`, cls: 'printing' };
  }

  // Vorschaubild einer Vorlage in Farben (eine Farbe pro Teil der Form; fehlende Farben grau)
  function templateImage(template, hexes) {
    const n = Math.max(1, colorCount(template));
    return renderPartPreview(template, Array.from({ length: n }, (_, i) => hexes[i] ?? hexes[0] ?? null));
  }

  // Bild des Teils, das gerade gedruckt wird bzw. fertig ist
  function jobImage(job) {
    if (job.laser) return null;
    return templateImage(templateById(job.templateId), partColors(job).map(hexOf));
  }

  // Farben, in denen eine Vorlage auf diesem Drucker gedruckt würde (für die Bilder in der Galerie)
  function plannedHexes(p, template) {
    const active = hexOf(economy.activeSpool(p)?.filamentId);
    if (colorCount(template) < 2 || p.spools.length < 2) return [active];
    return economy.colorSlots(p, template).map((slot) => hexOf(p.spools[slot]?.filamentId) ?? active);
  }

  // Vorlagen als Bildergalerie; was gerade nicht geht, ist abgedunkelt und nennt den Grund
  function templateGallery(p, selectedId) {
    const speed = speedById(p.speedId).percent / 100;
    const tiles = PRINT_TEMPLATES.map((t) => {
      const problem = economy.printProblem(p, t);
      const image = templateImage(t, plannedHexes(p, t));
      const colors = isTwoColor(t) ? '🎨 2 Farben' : isMultiColor(t) ? `🌈 ${t.colors} Farben` : '';
      return `
        <button class="pm-tile${t.id === selectedId ? ' chosen' : ''}${problem ? ' blocked' : ''}" data-pick-template="${t.id}"
          title="${escapeHtml(problem ?? `${t.name}: ${t.materials.join('/')}`)}">
          ${image ? `<img src="${image}" alt="">` : '<span class="pm-tile-noimg">🧩</span>'}
          <span class="pm-tile-name">${t.name}</span>
          <span class="pm-tile-meta">${Math.round(economy.jobGrams(p, t))} g · ${realTime(economy.jobMinutes(p, t) / speed)}</span>
          <span class="pm-tile-meta">${colors || t.materials.join(' / ')}</span>
          ${problem ? `<span class="pm-tile-problem">${escapeHtml(problem)}</span>` : ''}
        </button>`;
    }).join('');
    return `<div class="field">Druckvorlage<div class="pm-gallery">${tiles}</div></div>`;
  }

  function actions(p, template) {
    if (p.location !== 'table') return '';
    const job = p.job;
    if (!job) {
      const count = countFor(p, template);
      const problem = economy.printProblem(p, template, count);
      if (problem) return `<button class="buy" disabled>${problem}</button>`;
      return `<button class="buy" data-action="start">${count > 1 ? `${count} Teile drucken` : 'Druck starten'}</button>`;
    }
    if (job.status === 'done') {
      const count = job.pieces ?? job.count ?? 1;
      return `<button class="buy" data-action="collect">${count > 1 ? `${count} Teile entnehmen` : 'Teil entnehmen'}</button>`;
    }
    if (job.status === 'failed') return '<button class="buy" disabled>Fehldruck am Drucker wegräumen</button>';
    let toggle = job.status === 'printing'
      ? '<button class="secondary" data-action="pause">Pause</button>'
      : '<button class="buy" data-action="resume">Fortsetzen</button>';
    if (job.pauseReason === 'filament') toggle = '<button class="buy" disabled>Neue Spule einlegen</button>';
    if (job.pauseReason === 'waste') toggle = '<button class="buy" data-action="empty">Mülleimer leeren</button>';
    if (job.pauseReason === 'power') toggle = '<button class="buy" disabled>wartet auf Strom</button>';
    return `${toggle}<button class="danger" data-action="cancel">Abbrechen</button>`;
  }

  // Vor dem Start: Gesamtmenge, wie riskant der Druck ist und ob das Filament reicht
  function riskInfo(p, template) {
    const count = countFor(p, template);
    if (economy.printProblem(p, template, count)) return '';
    const spoolNow = economy.activeSpool(p);
    const risk = Math.round(economy.failureRisk(p, template, spoolNow, count) * 100);
    const speed = speedById(p.speedId).percent / 100;
    const total = count > 1
      ? `<div class="risk info">Platte: ${count} × ${template.name} · ${Math.round(economy.jobGrams(p, template, count))} g · ${realTime(economy.jobMinutes(p, template, count) / speed)}`
        + ' – ein Fehldruck trifft alle Teile</div>'
      : '';
    const level = risk >= 30 ? 'high' : risk >= 12 ? 'mid' : 'low';
    const reasons = [];
    const spool = economy.activeSpool(p);
    const material = filamentById(spool.filamentId).material;
    if (speedById(p.speedId).percent > 100) reasons.push('hohe Geschwindigkeit');
    if (material === 'ABS' && !p.model.enclosed) reasons.push('ABS ohne Gehäuse verzieht sich');
    if (spool.moisture > DAMP) reasons.push('feuchtes Filament');
    if (p.model.failureFactor < 1) reasons.push(`−${Math.round((1 - p.model.failureFactor) * 100)} % durch präzise Mechanik und starke Kühlung`);
    const shortfall = economy.filamentShortfall(p, template, count);
    const warn = shortfall > 0
      ? `<div class="risk high">🧵 Filament reicht nicht: Es fehlen ${Math.ceil(shortfall)} g – der Drucker hält an, bis du nachlegst.</div>`
      : '';
    return `${total}${twoColorInfo(p, template)}<div class="risk ${level}">Fehldruckrisiko: ${risk} %${reasons.length ? ` · ${reasons.join(', ')}` : ''}</div>${warn}`;
  }

  // Zweifarbig: mit zwei Düsen fast so schnell wie einfarbig, mit einer Düse Farbwechsel in jeder Schicht
  function twoColorInfo(p, template) {
    if (colorCount(template) < 2) return '';
    if (hasNozzleChanger(p)) {
      return `<div class="risk low">🎨 Düsenwechsler: der Kopf holt sich für jede Farbe ihre eigene Düse – nur ${Math.round((CHANGER_TIME - 1) * 100)} % länger als einfarbig, fast kein Spülabfall</div>`;
    }
    if (usesDualNozzle(p)) {
      return `<div class="risk low">🎨 Dual-Nozzle: jede Farbe hat ihre eigene Düse – nur ${Math.round((DUAL_NOZZLE_TIME - 1) * 100)} % länger als einfarbig</div>`;
    }
    const why = hasDualNozzle(p) ? 'Eine Düse ist verstopft – ' : 'Nur eine Düse: ';
    return `<div class="risk mid">🎨 ${why}Farbwechsel in jeder Schicht, dauert ${Math.round((SINGLE_NOZZLE_TIME - 1) * 100)} % länger`
      + ` und braucht ${Math.round((SINGLE_NOZZLE_WASTE - 1) * 100)} % mehr Filament (Spülabfall)</div>`;
  }

  // Farbwahl für zwei- und mehrfarbige Vorlagen: pro Teil der Form eine Reihe mit allen eingelegten Spulen, die
  // gewählte grün. Daneben eine Vorschau des Teils in genau diesen Farben. Ohne AMS gibt es nur den Hinweis aus
  // printProblem.
  function colorField(p, template) {
    if (colorCount(template) < 2 || p.spools.length < 2) return '';
    const slots = economy.colorSlots(p, template);
    const hexes = template.parts.map((_, i) => {
      const s = slots[i] >= 0 ? p.spools[slots[i]] : null;
      return s ? filamentById(s.filamentId).hex : null;
    });
    const preview = renderPartPreview(template, hexes);
    const rows = template.parts.map((part, i) => {
      const buttons = p.spools.map((s, slot) => (s ? `
        <button data-color-part="${i}" data-color-slot="${slot}" class="${slots[i] === slot ? 'chosen' : ''}"
          title="Fach ${slot + 1}">${colorDots(s.filamentId)}${filamentColorName(filamentById(s.filamentId))}</button>` : '')).join('');
      return `<div class="color-row"><small>${part}</small><div class="color-options">${buttons}</div></div>`;
    }).join('');
    return `<div class="field">Farben
      <div class="color-pick">
        ${preview ? `<img class="color-preview" src="${preview}" alt="Vorschau: ${template.name}">` : ''}
        <div class="color-rows">${rows}</div>
      </div></div>`;
  }

  // Wie viele Teile auf einmal: bis zu so vielen, wie mit Abstand auf die Platte passen
  function countField(p, template) {
    const max = plateLayout(template, p.model.build).max;
    if (max <= 1) return '';
    const current = countFor(p, template);
    const options = Array.from({ length: max }, (_, i) => i + 1)
      .map((n) => `<option value="${n}" ${n === current ? 'selected' : ''}>${n} ×</option>`).join('');
    return `<label class="field">Anzahl auf der Platte (passen bis zu ${max})
      <select data-count>${options}</select></label>`;
  }

  // Düsenverschleiß: ab NOZZLE_WORN gelb, verschlissen rot
  function nozzleInfo(p) {
    const wear = p.nozzleWear ?? 0;
    const cls = wear >= 1 ? 'bad' : wear >= NOZZLE_WORN ? 'warn' : 'ok';
    const text = wear >= 1 ? 'verschlissen – Ersatzdüse einbauen' : `${Math.round(wear * 100)} % abgenutzt`;
    const changer = hasNozzleChanger(p)
      ? `<dt>Düsenwechsler</dt><dd>${p.model.nozzles} Düsen – eine im Kopf, ${p.model.nozzles - 1} im Wechsler rechts, eine pro AMS-Fach</dd>`
      : '';
    return `<dl class="specs"><dt>Düse</dt><dd class="wear ${cls}">🔧 ${text}</dd>${changer}${wasteInfo(p)}</dl>`;
  }

  // Mülleimer für den Spülabfall (eine Düse mit AMS): Füllstand, ab WASTE_EMPTY_AT gelb, voll rot
  function wasteInfo(p) {
    if (!hasWasteBin(p.model)) return '';
    const grams = Math.min(WASTE_BIN_GRAMS, Math.round(p.waste ?? 0));
    const cls = grams >= WASTE_BIN_GRAMS ? 'bad' : grams >= WASTE_EMPTY_AT ? 'warn' : 'ok';
    const empty = grams > 0 && p.location === 'table' ? ' <button class="secondary small" data-action="empty">Leeren</button>' : '';
    return `<dt>Mülleimer</dt><dd class="wear ${cls}">🗑️ ${grams} / ${WASTE_BIN_GRAMS} g Spülabfall${empty}</dd>`;
  }

  // LED-Leiste unten am Sockel (H2C): Farbe wählen, geht jederzeit
  function ledField(p) {
    if (!p.model.ledStrip) return '';
    const buttons = LED_COLORS.map((c) => `
      <button data-led="${c.id}" class="${c.id === (p.ledColor ?? LED_COLORS[0].id) ? 'active' : ''}">
        <span class="dot" style="--c:${c.hex}"></span>${c.name}
      </button>`).join('');
    return `<div class="field">LED-Leiste<div class="speeds leds">${buttons}</div></div>`;
  }

  // Lüfter wie beim echten Gerät (nur Ton und Anzeige): je Lüfter eine Zeile mit wirksamem Wert (economy.fanSpeeds:
  // Handwert, Druckprofil, Override oder Nachlauf), Zustand und −/+ in FAN_STEP-Schritten.
  // Einstellbar ist immer; hörbar erst, wenn der Drucker aufgestellt ist und Strom hat.
  const FAN_STATE_KEYS = { auto: 'stateAuto', override: 'stateOverride', cooldown: 'stateCooldown' };
  const fanStateText = (state) => (FAN_STATE_KEYS[state] ? t(`printerMenu.fans.${FAN_STATE_KEYS[state]}`) : '');

  function fanField(p) {
    const fans = fansFor(p.model);
    if (!fans.length) return '';
    const speeds = economy.fanSpeeds(p) ?? {};
    const rows = fans.map((fanId) => {
      const percent = speeds[fanId] ?? 0;
      const state = economy.fanState(p, fanId);
      return `
        <div class="pm-fan" data-fan-row="${fanId}">
          <span class="pm-fan-name">
            <span>${t(`printerMenu.fans.${fanId}`)}</span>
            <small class="pm-fan-state ${state}" data-fan-state>${fanStateText(state)}</small>
          </span>
          <span class="pm-fan-value" data-fan-value>${percent} %</span>
          <button class="pm-fan-btn" data-fan="${fanId}" data-fan-delta="${-FAN_STEP}" ${percent <= 0 ? 'disabled' : ''}
            aria-label="${t(`printerMenu.fans.${fanId}`)} −${FAN_STEP} %">−</button>
          <button class="pm-fan-btn" data-fan="${fanId}" data-fan-delta="${FAN_STEP}" ${percent >= 100 ? 'disabled' : ''}
            aria-label="${t(`printerMenu.fans.${fanId}`)} +${FAN_STEP} %">+</button>
        </div>`;
    }).join('');
    const why = p.location !== 'table' ? 'notPlaced' : economy.powerGrid?.isPowered('printers') === false ? 'noPower' : '';
    const hint = why ? `<small class="pm-fan-hint">${t(`printerMenu.fans.${why}`)}</small>` : '';
    return `<div class="field">${t('printerMenu.fans.title')}<div class="pm-fans">${rows}</div>${hint}</div>`;
  }

  // ---------- Laser R1 ----------

  const laserChoice = new Map(); // Drucker-ID → { templateId, text, motif } (nur Anzeige-Zustand)
  function choiceFor(p) {
    if (!laserChoice.has(p.id)) laserChoice.set(p.id, { templateId: LASER_TEMPLATES[0].id, text: '', motif: LASER_MOTIFS[0].id });
    return laserChoice.get(p.id);
  }

  // Vorschau der Platte mit Gravur bzw. Schnittlinien als Bild (Holzart der eingelegten Platte)
  function laserPreview(p, choice, template) {
    const woodId = p.sheet?.woodId ?? 'holz-pappel';
    const design = laserDesign({ laser: template.laser, text: choice.text || 'Dein Text', motif: choice.motif, woodId });
    const canvas = document.createElement('canvas');
    canvas.width = design.sheet.x;
    canvas.height = design.sheet.y;
    drawSheetPreview(canvas.getContext('2d'), design, 1);
    return canvas.toDataURL();
  }

  function laserActions(p, template, choice) {
    if (p.job) return actions(p, template);
    const problem = laserProblem(p, template, choice);
    return problem
      ? `<button class="buy" disabled>${problem}</button>`
      : `<button class="buy" data-action="laser-start">🔥 Lasern starten</button>`;
  }

  // Karte im Druckermenü: Platte, was gelasert wird (eigener Text oder Motiv), Vorschau, Geschwindigkeit, Start
  function laserCard(p) {
    const onTable = p.location === 'table';
    const status = statusOf(p);
    const choice = choiceFor(p);
    const template = templateById(p.job?.templateId ?? choice.templateId);
    const idle = onTable && !p.job;
    const wood = p.sheet && woodById(p.sheet.woodId);
    const sheet = wood
      ? `<span class="dot" style="--c:${wood.hex}"></span>${wood.name}`
      : 'Keine eingelegt – im Abstellraum von der Palette nehmen und in den R1 legen';
    const options = LASER_TEMPLATES.map((t) => `<option value="${t.id}" ${t.id === template.id ? 'selected' : ''}>
        ${t.name} · ${formatMinutes(t.minutes)}${t.pieces > 1 ? ` · ${t.pieces} Stück pro Platte` : ''}</option>`).join('');
    const detail = template.laser === 'text'
      ? `<label class="field">Text für die Gravur (höchstens ${LASER_TEXT_MAX} Zeichen)
          <input type="text" class="laser-text" data-laser-text data-keep-focus="laser-text-${p.id}" maxlength="${LASER_TEXT_MAX}"
            value="${escapeHtml(choice.text)}" placeholder="z. B. Kater Düsentrieb"></label>`
      : `<div class="field">${template.laser === 'cut' ? 'Figur zum Ausschneiden' : 'Logo'}
          <div class="color-options">${LASER_MOTIFS.map((m) => `
            <button data-laser-motif="${m.id}" class="${m.id === choice.motif ? 'chosen' : ''}">${m.name}</button>`).join('')}</div></div>`;
    const speeds = speedModesFor(p.model).map((s) => `
      <button data-speed="${s.id}" class="${s.id === p.speedId ? 'active' : ''}" ${onTable ? '' : 'disabled'}>
        ${s.name}<small>${s.percent} %</small>
      </button>`).join('');
    return `
      <div class="card control" data-printer="${p.id}">
        <div class="card-head">
          <div>
            <div class="card-title">${p.model.name} <span class="tag laser">🔥 Laser</span></div>
            <div class="card-sub">${onTable ? `Platz ${p.slot + 1} auf dem Druckertisch` : 'Nicht aufgestellt'}</div>
          </div>
        </div>
        <div class="status ${status.cls}" data-status>${escapeHtml(status.text)}</div>
        <div class="progress"><div class="bar" data-bar style="width:${(p.job?.progress ?? 0) * 100}%"></div></div>
        <dl class="specs"><dt>Holzplatte</dt><dd>${sheet}</dd></dl>
        <label class="field">Was soll der Laser machen?
          <select data-laser-template ${idle ? '' : 'disabled'}>${options}</select>
        </label>
        ${idle ? detail : ''}
        ${idle ? `<img class="laser-preview" data-laser-preview src="${laserPreview(p, choice, template)}" alt="Vorschau der Holzplatte">` : ''}
        <div class="field">Geschwindigkeit<div class="speeds">${speeds}</div></div>
        <div class="card-foot actions" data-laser-actions>${laserActions(p, template, choice)}</div>
      </div>`;
  }

  // Tippen im Gravurtext: Vorschau und Startknopf sofort anpassen, ohne die Karte neu aufzubauen (sonst
  // verliert das Textfeld den Fokus)
  function handleInput(e) {
    const field = e.target.closest('[data-laser-text]');
    if (!field) return;
    const cardEl = field.closest('[data-printer]');
    const p = economy.printerById(Number(cardEl.dataset.printer));
    const choice = choiceFor(p);
    choice.text = field.value;
    const template = templateById(choice.templateId);
    cardEl.querySelector('[data-laser-preview]').src = laserPreview(p, choice, template);
    cardEl.querySelector('[data-laser-actions]').innerHTML = laserActions(p, template, choice);
  }

  // Filament: bei AMS die Fächer zum Auswählen, sonst die eine Spule
  function filamentField(p) {
    const spoolLabel = (spool) => {
      if (!spool) return 'leer';
      const f = filamentById(spool.filamentId);
      const wet = spool.moisture >= WET ? ' · 💧 feucht' : '';
      return `<span class="dot" style="--c:${f.hex}"></span>${filamentLabel(f)} · ${Math.round(spool.grams)} g${wet}`;
    };
    if (p.spools.length > 1) {
      const canPick = p.location === 'table' && !economy.isBusy(p) && !p.job;
      return `<div class="field">Filament (AMS)<div class="ams-slots">${p.spools.map((s, i) => `
          <button data-ams-slot="${i}" class="${i === p.activeSlot ? 'active' : ''}" ${canPick ? '' : 'disabled'}>
            <small>Fach ${i + 1}</small>${spoolLabel(s)}
          </button>`).join('')}</div></div>`;
    }
    return `<dl class="specs"><dt>Filament</dt><dd>${p.spools[0] ? spoolLabel(p.spools[0]) : 'Keine Spule eingelegt'}</dd></dl>`;
  }

  function speedField(p) {
    const onTable = p.location === 'table';
    const speeds = speedModesFor(p.model).map((s) => `
      <button data-speed="${s.id}" class="${s.id === p.speedId ? 'active' : ''}" ${onTable ? '' : 'disabled'}>
        ${s.name}<small>${s.percent} %</small>
      </button>`).join('');
    return `<div class="field">Geschwindigkeit<div class="speeds">${speeds}</div></div>`;
  }

  // Laufender, pausierter, fertiger oder fehlgeschlagener Druck: Teil groß, Fortschritt, Restzeit
  function jobPanel(p) {
    const job = p.job;
    const image = jobImage(job);
    const pct = Math.floor(job.progress * 100);
    const left = job.status === 'printing' ? `noch ${realLeft(p)}` : rowStatus(p).text;
    return `
      <div class="pm-job ${rowStatus(p).cls}">
        ${image ? `<img class="pm-job-image" src="${image}" alt="">` : '<div class="pm-job-image pm-tile-noimg">🔥</div>'}
        <div class="pm-job-info">
          <div class="pm-job-name">${colorDots(partColors(job))}${escapeHtml(jobName(job))}</div>
          <div class="pm-job-pct" data-pct>${pct} %</div>
          <div class="pm-job-left" data-remaining>${escapeHtml(left)}</div>
          <div class="progress"><div class="bar" data-bar style="width:${job.progress * 100}%"></div></div>
        </div>
      </div>`;
  }

  // Detailansicht eines Druckers
  function card(p) {
    if (isLaser(p)) return laserCard(p);
    const onTable = p.location === 'table';
    const status = statusOf(p);
    const templateId = p.job?.templateId ?? selectedTemplate.get(p.id) ?? PRINT_TEMPLATES[0].id;
    const template = templateById(templateId);
    const body = !onTable
      ? ''
      : p.job
        ? `${jobPanel(p)}
          <div class="card-foot actions">${actions(p, template)}</div>
          ${filamentField(p)}
          ${speedField(p)}`
        : `${filamentField(p)}
          ${templateGallery(p, templateId)}
          ${colorField(p, template)}
          ${countField(p, template)}
          ${speedField(p)}
          ${riskInfo(p, template)}
          <div class="card-foot actions">${actions(p, template)}</div>`;
    return `
      <div class="card control pm-detail-card" data-printer="${p.id}">
        <div class="card-head">
          <div>
            <div class="card-title">${p.model.name}</div>
            <div class="card-sub">${onTable ? `Platz ${p.slot + 1} auf dem Druckertisch` : 'Nicht aufgestellt'}</div>
          </div>
        </div>
        <div class="status ${status.cls}" data-status>${escapeHtml(status.text)}</div>
        ${body}
        ${onTable ? `${nozzleInfo(p)}${ledField(p)}` : ''}
        ${fanField(p)}
      </div>`;
  }

  // Zeile in der Liste links
  function row(p, selected) {
    const status = rowStatus(p);
    const image = p.job ? jobImage(p.job) : null;
    const thumb = image
      ? `<img src="${image}" alt="">`
      : `<span>${isLaser(p) ? '🔥' : p.location === 'table' ? '🖨️' : '📦'}</span>`;
    return `
      <button class="pm-row ${status.cls}${selected ? ' selected' : ''}" data-select="${p.id}" data-row="${p.id}">
        <span class="pm-row-thumb">${thumb}</span>
        <span class="pm-row-text">
          <span class="pm-row-name">${p.model.name}${p.location === 'table' ? ` <small>Platz ${p.slot + 1}</small>` : ''}</span>
          <span class="pm-row-status" data-row-status>${escapeHtml(status.text)}</span>
          <span class="progress"><span class="bar" data-row-bar style="width:${(p.job?.progress ?? 0) * 100}%"></span></span>
        </span>
      </button>`;
  }

  function render() {
    const parts = economy.partsList()
      .map((x) => `${colorDots(partColors(x))}${templateById(x.templateId).name} × ${x.count}`)
      .join(' ') || 'noch keine';
    const intro = `<p class="slots">Fertige Teile: <strong>${parts}</strong> · Zeiten in echter Zeit</p>`;
    if (!economy.printers.length) {
      return `${intro}<p class="empty">Noch keine Drucker. Kauf einen im Drucker-Shop, hol den Karton aus dem Abstellraum und stell ihn auf den Druckertisch.</p>`;
    }
    const sorted = [...economy.printers].sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99));
    const selected = sorted.find((p) => p.id === selectedPrinter) ?? sorted[0];
    selectedPrinter = selected.id;
    return `${intro}
      <div class="pm-layout">
        <nav class="pm-list" aria-label="Drucker">${sorted.map((p) => row(p, p === selected)).join('')}</nav>
        <section class="pm-detail">${card(selected)}</section>
      </div>`;
  }

  // Klicks im Menü. Zustandsänderungen laufen über economy und lösen dadurch ein Neuzeichnen aus.
  function handleClick(e) {
    const select = e.target.closest('[data-select]')?.dataset.select;
    if (select) {
      selectedPrinter = Number(select);
      return true; // nur Anzeige: neu zeichnen
    }
    const cardEl = e.target.closest('[data-printer]');
    if (!cardEl) return;
    const id = Number(cardEl.dataset.printer);
    const motif = e.target.closest('[data-laser-motif]')?.dataset.laserMotif;
    if (motif) {
      choiceFor(economy.printerById(id)).motif = motif;
      return true; // nur Anzeige: neu zeichnen
    }
    const pick = e.target.closest('[data-pick-template]')?.dataset.pickTemplate;
    if (pick) {
      selectedTemplate.set(id, pick);
      return true;
    }
    const led = e.target.closest('[data-led]')?.dataset.led;
    if (led) {
      economy.setLedColor(id, led);
      return;
    }
    const fanButton = e.target.closest('[data-fan]');
    if (fanButton) {
      economy.changeFan(id, fanButton.dataset.fan, Number(fanButton.dataset.fanDelta));
      return;
    }
    const speed = e.target.closest('[data-speed]')?.dataset.speed;
    if (speed) {
      economy.setPrintSpeed(id, speed);
      return;
    }
    const amsSlot = e.target.closest('[data-ams-slot]')?.dataset.amsSlot;
    if (amsSlot !== undefined) {
      economy.setActiveSlot(id, Number(amsSlot));
      return;
    }
    const colorButton = e.target.closest('[data-color-part]');
    if (colorButton) {
      const template = templateById(selectedTemplate.get(id) ?? PRINT_TEMPLATES[0].id);
      economy.setColorSlot(id, template, Number(colorButton.dataset.colorPart), Number(colorButton.dataset.colorSlot));
      return;
    }
    const action = e.target.closest('[data-action]')?.dataset.action;
    const p = economy.printerById(id);
    if (action === 'start') {
      const template = templateById(selectedTemplate.get(id) ?? PRINT_TEMPLATES[0].id);
      economy.startPrint(id, template, countFor(p, template));
    }
    if (action === 'laser-start') {
      const choice = choiceFor(p);
      economy.startLaser(id, templateById(choice.templateId), choice);
    }
    if (action === 'pause') economy.pausePrint(id);
    if (action === 'resume') economy.resumePrint(id);
    if (action === 'cancel' && confirm(`Druck auf ${p.model.name} abbrechen? Das Filament ist dann verloren.`)) economy.cancelPrint(id);
    if (action === 'collect') economy.collectPart(id);
    if (action === 'empty') economy.emptyWasteBin(id);
  }

  // Gibt true zurück, wenn neu gezeichnet werden muss
  function handleChange(e) {
    const id = Number(e.target.closest('[data-printer]')?.dataset.printer);
    if (e.target.closest('[data-laser-template]')) {
      choiceFor(economy.printerById(id)).templateId = e.target.value;
      return true;
    }
    if (e.target.closest('[data-count]')) {
      selectedCount.set(id, Number(e.target.value));
      return true;
    }
    return false;
  }

  // Lüfterzeilen einer Karte auf den wirksamen Wert und Zustand nachziehen (nur DOM-Text/Knöpfe, kein Neuaufbau)
  function updateFanRows(cardEl, p) {
    const rowsEl = cardEl.querySelectorAll('[data-fan-row]');
    if (!rowsEl.length) return;
    const speeds = economy.fanSpeeds(p) ?? {};
    for (const rowEl of rowsEl) {
      const fanId = rowEl.dataset.fanRow;
      const percent = speeds[fanId] ?? 0;
      const state = economy.fanState(p, fanId);
      const valueEl = rowEl.querySelector('[data-fan-value]');
      const text = `${percent} %`;
      if (valueEl.textContent !== text) valueEl.textContent = text;
      const stateEl = rowEl.querySelector('[data-fan-state]');
      const stateText = fanStateText(state);
      if (stateEl.textContent !== stateText) stateEl.textContent = stateText;
      stateEl.className = `pm-fan-state ${state}`;
      for (const btn of rowEl.querySelectorAll('[data-fan-delta]')) {
        btn.disabled = Number(btn.dataset.fanDelta) < 0 ? percent <= 0 : percent >= 100;
      }
    }
  }

  // Fortschritt laufender Drucke aktualisieren, ohne das ganze Menü neu aufzubauen
  function liveUpdate(container) {
    for (const rowEl of container.querySelectorAll('[data-row]')) {
      const p = economy.printerById(Number(rowEl.dataset.row));
      if (!p?.job) continue;
      const status = rowStatus(p);
      rowEl.querySelector('[data-row-status]').textContent = status.text;
      rowEl.className = `pm-row ${status.cls}${p.id === selectedPrinter ? ' selected' : ''}`;
      rowEl.querySelector('[data-row-bar]').style.width = `${p.job.progress * 100}%`;
    }
    for (const cardEl of container.querySelectorAll('[data-printer]')) {
      const p = economy.printerById(Number(cardEl.dataset.printer));
      if (p) updateFanRows(cardEl, p); // Druckprofil je Schicht und Nachlauf ändern sich ohne notify()
      if (!p?.job) continue;
      const status = statusOf(p);
      const statusEl = cardEl.querySelector('[data-status]');
      statusEl.textContent = status.text;
      statusEl.className = `status ${status.cls}`;
      cardEl.querySelector('[data-bar]').style.width = `${p.job.progress * 100}%`;
      const pct = cardEl.querySelector('[data-pct]');
      if (pct) pct.textContent = `${Math.floor(p.job.progress * 100)} %`;
      const left = cardEl.querySelector('[data-remaining]');
      if (left) left.textContent = p.job.status === 'printing' ? `noch ${realLeft(p)}` : rowStatus(p).text;
    }
  }

  return { render, handleClick, handleChange, handleInput, liveUpdate };
}

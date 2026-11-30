// Geräusche ganz ohne Audiodateien, per WebAudio erzeugt: Schrittmotoren-Surren der Drucker (Tonhöhe je nach
// Geschwindigkeit des Druckkopfs, leiser mit Abstand), Lüfterrauschen der Drucker (Bauteil-, AUX- und Kammerlüfter,
// lauter und heller mit der Drehzahl), Dieselgenerator, Piepser für fertig/Fehler, Kasse, Miauen und Schnurren.
// Browser erlauben Ton erst nach einer Nutzeraktion – unlock() wird beim ersten Klick ins Spiel aufgerufen.

const MUTE_KEY = 'druckercenter-ton';
const HUM_BASE_HZ = 110;        // Surren der Motoren im Stand
const HUM_HZ_PER_SPEED = 1600;  // so viel höher pro m/s Kopfgeschwindigkeit

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === 'aus';
  } catch {
    return false;
  }
}

export function createSound() {
  let ctx = null;
  let master = null;
  let muted = loadMuted();
  const hums = new Map(); // Drucker-ID → { osc, osc2, gain, filter, phase }

  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function setMuted(value) {
    muted = value;
    try {
      localStorage.setItem(MUTE_KEY, muted ? 'aus' : 'an');
    } catch { /* ohne localStorage wird es nur nicht gemerkt */ }
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.05);
  }

  // Einzelner Ton mit kurzer Hüllkurve
  function tone(freq, start, duration, { type = 'sine', volume = 0.25, slideTo = null } = {}) {
    const t = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  // Rauschen, z. B. fürs Schnurren
  function noise(duration, { volume = 0.2, lowpass = 400, wobble = 0 } = {}) {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const env = wobble ? 0.5 + 0.5 * Math.sin((i / ctx.sampleRate) * Math.PI * 2 * wobble) : 1;
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(master);
    src.start();
  }

  const EFFECTS = {
    // Drei aufsteigende Töne wie beim echten Drucker
    done: () => [880, 1108, 1318].forEach((f, i) => tone(f, i * 0.14, 0.22, { volume: 0.18 })),
    error: () => [0, 0.25].forEach((s) => tone(330, s, 0.18, { type: 'square', volume: 0.08 })),
    warn: () => [0, 0.18, 0.36].forEach((s) => tone(660, s, 0.12, { type: 'triangle', volume: 0.12 })),
    cash: () => {
      tone(1568, 0, 0.12, { type: 'triangle', volume: 0.15 });
      tone(2093, 0.08, 0.35, { type: 'triangle', volume: 0.15 });
    },
    achievement: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.3, { type: 'triangle', volume: 0.14 })),
    poke: () => tone(1800, 0, 0.05, { type: 'square', volume: 0.05, slideTo: 900 }),
    pop: () => tone(500, 0, 0.12, { volume: 0.2, slideTo: 1400 }),
    clunk: () => {
      tone(140, 0, 0.18, { type: 'triangle', volume: 0.3, slideTo: 60 });
      tone(90, 0.12, 0.15, { type: 'triangle', volume: 0.2, slideTo: 50 });
    },
    meow: () => {
      tone(520, 0, 0.45, { type: 'sawtooth', volume: 0.05, slideTo: 760 });
      tone(760, 0.3, 0.35, { type: 'sawtooth', volume: 0.04, slideTo: 420 });
    },
    purr: () => noise(1.6, { volume: 0.25, lowpass: 180, wobble: 24 }),
    bill: () => tone(240, 0, 0.12, { type: 'triangle', volume: 0.06 }),
    whoosh: () => noise(0.35, { volume: 0.18, lowpass: 900 }),
    yowl: () => {
      tone(820, 0, 0.5, { type: 'sawtooth', volume: 0.06, slideTo: 260 });
      tone(610, 0.05, 0.45, { type: 'square', volume: 0.025, slideTo: 200 });
    },
    // Stromausfall (#57): Klacken des Sicherungsautomaten, dann fällt das Netzbrummen ab
    outage: () => {
      noise(0.08, { volume: 0.3, lowpass: 2500 });
      tone(100, 0.05, 1.2, { type: 'sawtooth', volume: 0.08, slideTo: 30 });
      tone(50, 0.05, 1.2, { type: 'sine', volume: 0.15, slideTo: 20 });
    },
    // Strom wieder da: Netzbrummen fährt hoch, kurzer Bestätigungston
    'power-back': () => {
      tone(40, 0, 0.8, { type: 'sawtooth', volume: 0.06, slideTo: 100 });
      tone(660, 0.7, 0.15, { type: 'triangle', volume: 0.12 });
      tone(990, 0.85, 0.2, { type: 'triangle', volume: 0.12 });
    },
  };

  // Dieselgenerator (#59): Anlasser und Abstellen
  EFFECTS['generator-start'] = () => {
    for (let i = 0; i < 5; i++) tone(70 + i * 6, i * 0.11, 0.1, { type: 'square', volume: 0.06, slideTo: 50 }); // Anlasser
    noise(0.9, { volume: 0.22, lowpass: 300, wobble: 9 });
    tone(30, 0.5, 0.8, { type: 'sawtooth', volume: 0.12, slideTo: 48 }); // Motor dreht hoch
  };
  EFFECTS['generator-stop'] = () => {
    tone(48, 0, 1.4, { type: 'sawtooth', volume: 0.1, slideTo: 18 });
    noise(0.6, { volume: 0.12, lowpass: 220 });
  };

  function play(name) {
    if (!ctx || muted || ctx.state !== 'running') return;
    EFFECTS[name]?.();
  }

  // Surren der druckenden Drucker. printers: [{ id, distance, headSpeed (m/s), printing }]
  // Schrittmotoren singen umso höher, je schneller sie drehen: Die Tonhöhe folgt der tatsächlichen Geschwindigkeit
  // des Druckkopfs – tief beim langsamen Drucken, höher bei schnellen Stufen, Leerfahrten und Düsenwechseln.
  function updatePrinters(printers, dt) {
    if (!ctx || ctx.state !== 'running') return;
    const active = new Set();
    for (const p of printers) {
      if (!p.printing) continue;
      active.add(p.id);
      let hum = hums.get(p.id);
      if (!hum) {
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc2.type = 'square';
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 3;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(filter);
        osc2.connect(filter);
        filter.connect(gain).connect(master);
        osc.start();
        osc2.start();
        hum = { osc, osc2, gain, filter, phase: Math.random() * 10 };
        hums.set(p.id, hum);
      }
      hum.phase += dt * 3;
      // 0,06 m/s (Standard) ≈ 210 Hz, Turbo ≈ 300 Hz, Leerfahrten und Düsenwechsel ≈ 400–470 Hz
      const base = HUM_BASE_HZ + p.headSpeed * HUM_HZ_PER_SPEED + Math.sin(hum.phase) * 4;
      const t = ctx.currentTime;
      hum.osc.frequency.setTargetAtTime(base, t, 0.03);
      hum.osc2.frequency.setTargetAtTime(base * 1.5, t, 0.03);
      hum.filter.frequency.setTargetAtTime(base * 2, t, 0.05);
      const volume = 0.05 / (1 + p.distance * p.distance * 0.35);
      hum.gain.gain.setTargetAtTime(volume, t, 0.1);
    }
    // Drucker, die nicht mehr drucken, ausblenden und abbauen
    for (const [id, hum] of hums) {
      if (active.has(id)) continue;
      hum.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      hum.osc.stop(ctx.currentTime + 0.5);
      hum.osc2.stop(ctx.currentTime + 0.5);
      hums.delete(id);
    }
  }

  // Laufende Dieselgeneratoren (#59, #71): tiefes Tuckern (Sägezahn ~ 25 Hz Zündfolge) und gefiltertes Rauschen, leiser mit
  // Abstand – ein Ton für alle zusammen, lauter mit mehr laufender Leistung. running: läuft mindestens einer?
  // distance: Meter bis zur Kamera (nächster laufender) · kw: laufende Leistung zusammen (40 kW = bisherige
  // Lautstärke, 240 kW etwa doppelt so laut, höchstens 2,2-fach). Aufrufen in jedem Bild (main.js)
  let generator = null; // { osc, osc2, lfo, lfoGain, noiseSrc, gain }
  function updateGenerator(running, distance = Infinity, kw = 40) {
    if (!ctx || ctx.state !== 'running') return;
    // 40 kW → 1, 80 → 1,35, 120 → 1,62, 240 → 2,23 (gedeckelt 2,2), 280 → 2,2
    const loud = Math.min(2.2, 0.15 + 0.85 * Math.sqrt(Math.max(40, Number.isFinite(kw) ? kw : 40) / 40));
    const volume = running ? (0.16 * loud) / (1 + distance * distance * 0.06) : 0;
    if (!generator && volume > 0.0005) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 25;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 50;
      // Rauschen in einer Schleife (eine Sekunde Puffer)
      const length = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buffer;
      noiseSrc.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.value = 260;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      // Tuckern: Lautstärke schwankt mit der Zündfolge
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 12.5;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.35;
      const pulse = ctx.createGain();
      pulse.gain.value = 0.65;
      lfo.connect(lfoGain).connect(pulse.gain);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter);
      osc2.connect(filter);
      noiseSrc.connect(noiseFilter).connect(noiseGain).connect(filter);
      filter.connect(pulse).connect(gain).connect(master);
      osc.start();
      osc2.start();
      lfo.start();
      noiseSrc.start();
      generator = { osc, osc2, lfo, noiseSrc, gain };
    }
    if (!generator) return;
    generator.gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.25);
    if (volume <= 0.0005) {
      // ausgeblendet: nach dem Abklingen abbauen
      const g = generator;
      generator = null;
      g.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      const t = ctx.currentTime + 1.2;
      for (const node of [g.osc, g.osc2, g.lfo, g.noiseSrc]) node.stop(t);
    }
  }

  // Lüfter der Drucker: Jeder Lüfter über 0 % rauscht – lauter und heller, je schneller er dreht, auch ohne Druck.
  // Klang je Lüfter: geloopte Rauschquelle (ein gemeinsamer Puffer) durch einen Bandpass, dessen Mitte mit der
  // Drehzahl steigt, dazu ein leiser Ton für die Blattfrequenz, der mit der Drehzahl steigt und leicht schwankt.
  // part = Bauteillüfter (Radialgebläse am Kopf, hohes Sirren), aux = Seitenlüfter (großer Axiallüfter, tiefes
  // kräftiges Rauschen, am lautesten), chamber = Kammerlüfter hinten (gedämpftes, mittleres Rauschen, am leisesten).
  // level: Pegel bei 100 % direkt daneben (Motorsurren hat 0,05) · noise: Ausgleich, weil der Bandpass viel
  // Rauschenergie wegschneidet · tone: Anteil des Blatttons · fMin/fMax: Bandmitte bei 0 / 100 % · bMin/bMax: Blattton
  const FAN_TYPES = {
    part: { level: 0.042, noise: 2.0, q: 1.1, fMin: 1100, fMax: 3600, tone: 0.07, wave: 'triangle', bMin: 700, bMax: 2600 },
    aux: { level: 0.065, noise: 2.6, q: 0.6, fMin: 220, fMax: 900, tone: 0.1, wave: 'triangle', bMin: 70, bMax: 340 },
    chamber: { level: 0.028, noise: 2.2, q: 0.8, fMin: 400, fMax: 1400, tone: 0.06, wave: 'sine', bMin: 120, bMax: 520 },
  };
  const FAN_MAX_PRINTERS = 8;     // nur die lautesten Drucker bekommen Klangknoten
  const FAN_DIST_DAMP = 0.35;     // Abstandsdämpfung wie beim Motorsurren: /(1 + d² · k)
  const FAN_AUDIBLE = 0.0005;     // darunter gilt ein Lüfter als unhörbar
  const FAN_SUM_CAP = 0.14;       // Summe aller Lüfter wird sanft auf etwa diesen Pegel begrenzt
  let fanNoise = null;            // gemeinsamer Rauschpuffer (2 s) für alle Lüfter
  const fans = new Map();         // Drucker-ID → Map(Lüftertyp → { src, filter, osc, oscGain, gain, phase })

  function fanNoiseBuffer() {
    if (!fanNoise) {
      const length = ctx.sampleRate * 2;
      fanNoise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = fanNoise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    return fanNoise;
  }

  function createFanVoice(type) {
    const cfg = FAN_TYPES[type];
    const src = ctx.createBufferSource();
    src.buffer = fanNoiseBuffer();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = cfg.q;
    filter.frequency.value = cfg.fMin;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = cfg.noise;
    const osc = ctx.createOscillator();
    osc.type = cfg.wave;
    osc.frequency.value = cfg.bMin;
    const oscGain = ctx.createGain();
    oscGain.gain.value = cfg.tone;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(noiseGain).connect(gain);
    osc.connect(oscGain).connect(gain);
    gain.connect(master);
    // Zufälliger Einstieg in den Puffer, damit gleiche Lüfter nebeneinander nicht phasengleich rauschen
    src.start(0, Math.random() * src.buffer.duration);
    osc.start();
    // nach dem Stoppen aus dem Graphen lösen
    src.onended = () => gain.disconnect();
    return { src, filter, osc, oscGain, gain, phase: Math.random() * 10 };
  }

  function stopFanVoice(voice) {
    const t = ctx.currentTime;
    voice.gain.gain.setTargetAtTime(0, t, 0.08);
    voice.src.stop(t + 0.5);
    voice.osc.stop(t + 0.5);
  }

  // printers: [{ id, distance, fans: { part?: 0–100, aux?: 0–100, chamber?: 0–100 } }] – nur aufgestellte Drucker
  // mit Strom; alle anderen verstummen. Aufrufen in jedem Bild (main.js)
  function updateFans(printers, dt) {
    if (!ctx || ctx.state !== 'running') return;
    // Wunschpegel je Lüfter ausrechnen und Drucker nach Gesamtlautstärke sortieren
    const candidates = [];
    for (const p of printers || []) {
      if (!p || !p.fans) continue;
      const d = Number.isFinite(p.distance) ? p.distance : Infinity;
      const damp = 1 / (1 + d * d * FAN_DIST_DAMP);
      const list = [];
      let total = 0;
      for (const type of Object.keys(FAN_TYPES)) {
        const raw = Number(p.fans[type]);
        const pct = Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) : 0;
        if (pct <= 0) continue;
        const s = pct / 100;
        // 5 % kaum hörbar (≈ 1 %), 50 % ≈ 35 %, 100 % voll
        const volume = FAN_TYPES[type].level * Math.pow(s, 1.5) * damp;
        if (volume < FAN_AUDIBLE) continue;
        list.push({ type, s, volume });
        total += volume;
      }
      if (list.length) candidates.push({ id: p.id, list, total });
    }
    candidates.sort((a, b) => b.total - a.total);
    const chosen = candidates.slice(0, FAN_MAX_PRINTERS);
    // Summe sanft begrenzen, damit viele Drucker zusammen nicht übersteuern (kleine Summen bleiben unverändert)
    const sum = chosen.reduce((acc, c) => acc + c.total, 0);
    const scale = sum > 0 ? (FAN_SUM_CAP * Math.tanh(sum / FAN_SUM_CAP)) / sum : 1;

    const t = ctx.currentTime;
    const keep = new Set();
    for (const c of chosen) {
      keep.add(c.id);
      let voices = fans.get(c.id);
      if (!voices) {
        voices = new Map();
        fans.set(c.id, voices);
      }
      const used = new Set();
      for (const { type, s, volume } of c.list) {
        used.add(type);
        const cfg = FAN_TYPES[type];
        let voice = voices.get(type);
        if (!voice) {
          voice = createFanVoice(type);
          voices.set(type, voice);
        }
        voice.phase += dt * (1.3 + s * 2);
        // Blattton schwankt leicht (±1,5 %), Bandmitte folgt der Drehzahl – sanft überblendet, keine Knackser
        const blade = (cfg.bMin + (cfg.bMax - cfg.bMin) * s) * (1 + Math.sin(voice.phase) * 0.015);
        voice.osc.frequency.setTargetAtTime(blade, t, 0.15);
        voice.filter.frequency.setTargetAtTime(cfg.fMin + (cfg.fMax - cfg.fMin) * s, t, 0.25);
        voice.gain.gain.setTargetAtTime(volume * scale, t, 0.25);
      }
      // Lüfter dieses Druckers, die auf 0 % stehen oder unhörbar sind, ausblenden und abbauen
      for (const [type, voice] of voices) {
        if (used.has(type)) continue;
        stopFanVoice(voice);
        voices.delete(type);
      }
    }
    // Drucker, die nicht mehr dabei sind (weg, kein Strom, zu leise, nicht unter den lautesten), verstummen
    for (const [id, voices] of fans) {
      if (keep.has(id)) continue;
      for (const voice of voices.values()) stopFanVoice(voice);
      fans.delete(id);
    }
  }

  return {
    unlock,
    play,
    updatePrinters,
    updateGenerator,
    updateFans,
    get muted() { return muted; },
    toggleMute: () => setMuted(!muted),
  };
}

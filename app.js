(() => {
  'use strict';

  /* ======================================================================
     1. Music theory & key maps
     ====================================================================== */
  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const HARMONICA_BASE_MIDI = 60; // C4 = middle C
  const BLOW_SEMITONES = [0, 4, 7, 12]; // C  E  G  C
  const DRAW_SEMITONES = [2, 5, 9, 11]; // D  F  A  B
  const BLOW_CODES = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'];
  const DRAW_CODES = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter'];
  const BLOW_LABELS = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']'];
  const DRAW_LABELS = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'Enter'];
  const SLIDE_CODES = new Set(['Backslash', 'IntlRo']);

  /* 十孔蓝调口琴（C 调 Richter 调音）：吹吸各 10 音；
     低音区 1–6 孔吸气、高音区 7–10 孔吹气可以压音降低半音。 */
  const BLUES_TUNING = [
    { blow: 60, draw: 62 }, // 1: C4  D4
    { blow: 64, draw: 67 }, // 2: E4  G4
    { blow: 67, draw: 71 }, // 3: G4  B4
    { blow: 72, draw: 74 }, // 4: C5  D5
    { blow: 76, draw: 77 }, // 5: E5  F5
    { blow: 79, draw: 81 }, // 6: G5  A5
    { blow: 84, draw: 83 }, // 7: C6  B5
    { blow: 88, draw: 86 }, // 8: E6  D6
    { blow: 91, draw: 89 }, // 9: G6  F6
    { blow: 96, draw: 93 }, // 10: C7 A6
  ];

  function buildChromaticHoles() {
    const holes = [];
    for (let i = 1; i <= 12; i += 1) {
      const group = Math.floor((i - 1) / 4);
      const pos = (i - 1) % 4;
      const base = HARMONICA_BASE_MIDI + group * 12;
      holes.push({
        hole: i,
        blowMidi: base + BLOW_SEMITONES[pos],
        drawMidi: base + DRAW_SEMITONES[pos],
        blowCode: BLOW_CODES[i - 1],
        drawCode: DRAW_CODES[i - 1],
        blowLabel: BLOW_LABELS[i - 1],
        drawLabel: DRAW_LABELS[i - 1],
        blowBendable: false,
        drawBendable: false,
      });
    }
    return holes;
  }

  function buildBluesHoles() {
    return BLUES_TUNING.map((tuning, index) => {
      const hole = index + 1;
      return {
        hole,
        blowMidi: tuning.blow,
        drawMidi: tuning.draw,
        blowCode: BLOW_CODES[index],
        drawCode: DRAW_CODES[index],
        blowLabel: BLOW_LABELS[index],
        drawLabel: DRAW_LABELS[index],
        blowBendable: hole >= 7,
        drawBendable: hole <= 6,
      };
    });
  }

  const INSTRUMENTS = {
    chromatic: {
      id: 'chromatic',
      name: '半音阶口琴',
      holeMin: 1,
      holeMax: 12,
      notesPerHole: 4,
      groupSize: 4,
      rangeKey: 'chromatica:holeRange',
      modifierName: '推杆',
      modifierActive: '升半音',
      holeCenter: 6.5,
      holeSpan: 5.5,
      holes: buildChromaticHoles(),
    },
    blues: {
      id: 'blues',
      name: '蓝调口琴',
      holeMin: 1,
      holeMax: 10,
      notesPerHole: 2,
      groupSize: 5,
      rangeKey: 'chromatica:holeRange:blues',
      modifierName: '压音',
      modifierActive: '降半音',
      holeCenter: 5.5,
      holeSpan: 4.5,
      holes: buildBluesHoles(),
    },
  };

  let activeInstrument = INSTRUMENTS.chromatic;
  let HOLES = activeInstrument.holes;
  let NOTE_BY_ID = new Map();
  let KEY_ACTIONS = new Map();

  /* 简谱（C 调）：C4 = 低音 1（下加一点），C5 = 中音 1，C6 = 高音 1，C7 = 倍高音 1。
     升半音写作 ♯1 … ♯7；八度点用独立的圆点元素绘制，不依赖字体。 */
  const JIANPU_DIGITS = ['1', '1', '2', '2', '3', '4', '4', '5', '5', '6', '6', '7'];
  const JIANPU_SHARP = [false, true, false, true, false, false, true, false, true, false, true, false];
  const NOTATION_STORAGE_KEY = 'chromatica:notation';
  const NOTATION_MODES = new Set(['jianpu', 'scientific']);
  const INSTRUMENT_STORAGE_KEY = 'chromatica:instrument';
  let RANGE_STORAGE_KEY = activeInstrument.rangeKey;
  let HOLE_MIN = activeInstrument.holeMin;
  let HOLE_MAX = activeInstrument.holeMax;

  function jianpuInfo(midi) {
    const pc = ((midi % 12) + 12) % 12;
    const octave = Math.floor(midi / 12) - 5; // C4 → 0，C5 → 1，C6 → 2，C7 → 3
    let dotsAbove = 0;
    let dotsBelow = 0;
    if (octave <= 0) dotsBelow = 1;
    else if (octave >= 2) dotsAbove = octave - 1;
    return { digit: JIANPU_DIGITS[pc], sharp: JIANPU_SHARP[pc], dotsAbove, dotsBelow };
  }

  function loadNotation() {
    try {
      const saved = window.localStorage.getItem(NOTATION_STORAGE_KEY);
      if (saved && NOTATION_MODES.has(saved)) return saved;
    } catch (err) { /* file:// 或隐私模式下 localStorage 可能不可用 */ }
    return 'jianpu';
  }

  function loadInstrument() {
    try {
      const saved = window.localStorage.getItem(INSTRUMENT_STORAGE_KEY);
      if (saved && INSTRUMENTS[saved]) return saved;
    } catch (err) { /* file:// 或隐私模式下 localStorage 可能不可用 */ }
    return 'chromatic';
  }

  /* 保留孔位：支持压缩区间，如 "3-10" 或 "1-5,7,9-12"；按当前琴型完整保留 */
  function parseHoleList(text) {
    const holes = new Set();
    String(text || '').split(',').forEach((part) => {
      const token = part.trim();
      if (!token) return;
      const m = /^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/.exec(token);
      if (!m) return;
      const a = clamp(Number(m[1]), HOLE_MIN, HOLE_MAX);
      const b = m[2] == null ? a : clamp(Number(m[2]), HOLE_MIN, HOLE_MAX);
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      for (let hole = low; hole <= high; hole += 1) holes.add(hole);
    });
    return holes;
  }

  function serializeHoleList(holes) {
    const sorted = Array.from(holes).sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i < sorted.length; i += 1) {
      const start = sorted[i];
      let end = start;
      while (i + 1 < sorted.length && sorted[i + 1] === end + 1) {
        end = sorted[i + 1];
        i += 1;
      }
      parts.push(start === end ? String(start) : `${start}-${end}`);
    }
    return parts.join(',');
  }

  function loadHoleRange() {
    try {
      const holes = parseHoleList(window.localStorage.getItem(RANGE_STORAGE_KEY));
      if (holes.size > 0) return holes;
    } catch (err) { /* file:// 或隐私模式下 localStorage 可能不可用 */ }
    return new Set(HOLES.map((h) => h.hole));
  }

  function scientificLabel(midi) {
    const m = ((midi % 12) + 12) % 12;
    return `${NOTE_NAMES[m]}${Math.floor(midi / 12) - 1}`;
  }

  function jianpuPlain(midi) {
    const jp = jianpuInfo(midi);
    let zone = '';
    if (jp.dotsBelow > 0) zone = '低音';
    else if (jp.dotsAbove === 1) zone = '高音';
    else if (jp.dotsAbove >= 2) zone = '倍高音';
    return `${zone}${jp.sharp ? '升' : ''}${jp.digit}`;
  }

  /* 纯文本标签：用于 aria-label 等无法渲染 HTML 的场合 */
  function noteLabel(midi, mode = state.notation) {
    return mode === 'jianpu' ? jianpuPlain(midi) : scientificLabel(midi);
  }

  /* 供 innerHTML 使用的带记号标签：简谱模式下带 ♯ 前缀与上下八度点 */
  function noteMarkup(midi, mode = state.notation) {
    if (mode !== 'jianpu') return escapeHtml(scientificLabel(midi));
    const jp = jianpuInfo(midi);
    const dots = (n) => `<span class="jp-dots">${'<i class="jp-dot"></i>'.repeat(n)}</span>`;
    const acc = jp.sharp ? '<span class="jp-acc">♯</span>' : '';
    return `<span class="jp">${dots(jp.dotsAbove)}<span class="jp-core">${acc}<span class="jp-digit">${jp.digit}</span></span>${dots(jp.dotsBelow)}</span>`;
  }
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function rebuildNoteMaps() {
    NOTE_BY_ID = new Map();
    KEY_ACTIONS = new Map();
    HOLES.forEach((h) => {
      const blowId = `${h.hole}-blow`;
      const drawId = `${h.hole}-draw`;
      NOTE_BY_ID.set(blowId, { midi: h.blowMidi, hole: h.hole, dir: 'blow', bendable: Boolean(h.blowBendable) });
      NOTE_BY_ID.set(drawId, { midi: h.drawMidi, hole: h.hole, dir: 'draw', bendable: Boolean(h.drawBendable) });
      KEY_ACTIONS.set(h.blowCode, { type: 'note', noteId: blowId, code: h.blowCode, uiCode: h.blowCode, dir: 'blow', hole: h.hole });
      KEY_ACTIONS.set(h.drawCode, { type: 'note', noteId: drawId, code: h.drawCode, uiCode: h.drawCode, dir: 'draw', hole: h.hole });
    });
    // 小键盘回车也可以演奏第 12 孔吸气（仅半音阶口琴）
    if (activeInstrument.id === 'chromatic') {
      KEY_ACTIONS.set('NumpadEnter', { type: 'note', noteId: '12-draw', code: 'NumpadEnter', uiCode: 'Enter', dir: 'draw', hole: 12 });
    }
  }

  /* 推杆 / 压音对某个音的半音偏移：半音阶统一 +1；蓝调仅可压音的音 -1 */
  function modifierOffset(instrumentId, info) {
    if (!info) return 0;
    if (instrumentId === 'blues') return info.bendable ? -1 : 0;
    return 1;
  }

  function activateInstrument(id) {
    activeInstrument = INSTRUMENTS[id] || INSTRUMENTS.chromatic;
    HOLES = activeInstrument.holes;
    HOLE_MIN = activeInstrument.holeMin;
    HOLE_MAX = activeInstrument.holeMax;
    RANGE_STORAGE_KEY = activeInstrument.rangeKey;
    rebuildNoteMaps();
    DEMO_SCORE = DEMO_SCORES[activeInstrument.id] || DEMO_SCORES.chromatic;
    DEMO_EVENTS = buildDemoEvents(DEMO_SCORE);
    DEMO_LOW_HOLE = Math.min(...DEMO_SCORE.map((note) => Number(note.id.split('-')[0])));
    DEMO_HIGH_HOLE = Math.max(...DEMO_SCORE.map((note) => Number(note.id.split('-')[0])));
  }

  /* ======================================================================
     2. DOM references & tiny helpers
     ====================================================================== */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const el = {
    enginePill: $('#enginePill'),
    engineStatus: $('#engineStatus'),
    fullscreenBtn: $('#fullscreenBtn'),
    holes: $('#holes'),
    harmonica: $('#harmonica'),
    harmonicaRange: $('#harmonicaRange'),
    readout: $('#readout'),
    nowNotes: $('#nowNotes'),
    notationSwitch: $('#notationSwitch'),
    settingsBtn: $('#settingsBtn'),
    settingsOverlay: $('#settingsOverlay'),
    settingsBackdrop: $('#settingsBackdrop'),
    settingsPanel: $('#settingsPanel'),
    settingsClose: $('#settingsClose'),
    editRangeBtn: $('#editRangeBtn'),
    rangeEditBar: $('#rangeEditBar'),
    rangeEditSummary: $('#rangeEditSummary'),
    rangeEditReset: $('#rangeEditReset'),
    rangeEditDone: $('#rangeEditDone'),
    rangeEditOpen: $('#rangeEditOpen'),
    rangeReset: $('#rangeReset'),
    rangeSummary: $('#rangeSummary'),
    chipAir: $('#chipAir'),
    chipSlide: $('#chipSlide'),
    stageSlideState: $('#stageSlideState'),
    slideBtn: $('#slideBtn'),
    slideBtnKicker: $('#slideBtnKicker'),
    slideBtnGlyph: $('#slideBtnGlyph'),
    slideBtnLabel: $('#slideBtnLabel'),
    slideBtnHint: $('#slideBtnHint'),
    brandSub: $('#brandSub'),
    heroEyebrow: $('#heroEyebrowText'),
    heroLede: $('#heroLede'),
    railTitle: $('#railTitle'),
    legendSlideText: $('#legendSlideText'),
    stageTipText: $('#stageTipText'),
    footerSpec: $('#footerSpec'),
    footerKeys: $('#footerKeys'),
    instrumentDesc: $('#instrumentDesc'),
    metaDescription: $('meta[name="description"]'),
    latchToggle: $('#latchToggle'),
    demoBtn: $('#demoBtn'),
    demoBtnLabel: $('#demoBtnLabel'),
    demoBtnSub: $('#demoBtnSub'),
    scope: $('#scope'),
    scopeState: $('#scopeState'),
    noteFxLayer: $('#noteFxLayer'),
    sliders: {
      volume: { input: $('#volume'), out: $('#volumeOut') },
      brightness: { input: $('#brightness'), out: $('#brightnessOut') },
      reverb: { input: $('#reverb'), out: $('#reverbOut') },
      vibrato: { input: $('#vibrato'), out: $('#vibratoOut') },
    },
  };

  /* ======================================================================
     3. Build instrument & demo score
     ====================================================================== */
  function buildHarmonica() {
    setHoveredNoteBtn(null);
    el.holes.innerHTML = '';
    const frag = document.createDocumentFragment();
    const instrument = activeInstrument;
    HOLES.forEach((h) => {
      const blowNote = noteLabel(h.blowMidi);
      const drawNote = noteLabel(h.drawMidi);
      const blowMarkup = noteMarkup(h.blowMidi);
      const drawMarkup = noteMarkup(h.drawMidi);
      const isGroupEnd = h.hole % instrument.groupSize === 0 && h.hole < HOLE_MAX;
      // group-end：半音阶每 4 孔一组标出八度组边界；蓝调 10 孔在第 5 孔后分组
      const holeEl = document.createElement('div');
      holeEl.className = `hole${isGroupEnd ? ' group-end' : ''}`;
      holeEl.dataset.hole = String(h.hole);
      holeEl.innerHTML = `
        <button class="note-btn blow${h.blowBendable ? ' is-bendable' : ''}" type="button" data-note-id="${h.hole}-blow" data-base-midi="${h.blowMidi}" data-dir="blow" data-key-label="${escapeAttr(h.blowLabel)}" aria-label="第 ${h.hole} 孔吹气，${blowNote}，键盘 ${escapeAttr(h.blowLabel)}">
          <span class="note-key">${escapeHtml(h.blowLabel)}</span>
          <span class="note-name">${blowMarkup}</span>
        </button>
        <div class="hole-port" aria-hidden="true">
          <span class="hole-num">${pad2(h.hole)}</span>
          <span class="hole-wind"><i></i><i></i><i></i></span>
        </div>
        <button class="note-btn draw${h.drawBendable ? ' is-bendable' : ''}" type="button" data-note-id="${h.hole}-draw" data-base-midi="${h.drawMidi}" data-dir="draw" data-key-label="${escapeAttr(h.drawLabel)}" aria-label="第 ${h.hole} 孔吸气，${drawNote}，键盘 ${escapeAttr(h.drawLabel)}">
          <span class="note-key">${escapeHtml(h.drawLabel)}</span>
          <span class="note-name">${drawMarkup}</span>
        </button>`;
      frag.appendChild(holeEl);
    });
    el.holes.appendChild(frag);
    bindNoteButtons();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(s) {
    return escapeHtml(s);
  }

  /* 乐句：半音阶为 D 小调色彩（含三次推杆升半音）；蓝调为带压音（3 孔 / 4 孔吸气）的短句。t / d 以拍为单位。 */
  const DEMO_BEAT = 0.44;
  const DEMO_SCORES = {
    chromatic: [
      { t: 0.00, d: 0.50, id: '5-draw' },
      { t: 0.50, d: 0.50, id: '5-draw' },
      { t: 1.00, d: 0.50, id: '6-blow' },
      { t: 1.50, d: 0.50, id: '6-draw' },
      { t: 2.00, d: 0.72, id: '6-draw' },
      { t: 2.75, d: 0.25, id: '6-blow' },
      { t: 3.00, d: 0.50, id: '5-draw' },
      { t: 3.50, d: 0.50, id: '5-blow', slide: true },
      { t: 4.00, d: 1.30, id: '5-draw' },
      { t: 5.50, d: 0.50, id: '3-draw' },
      { t: 6.00, d: 0.50, id: '5-blow', slide: true },
      { t: 6.50, d: 0.50, id: '6-blow' },
      { t: 7.00, d: 0.72, id: '6-draw' },
      { t: 7.75, d: 0.25, id: '6-blow' },
      { t: 8.00, d: 0.50, id: '5-draw' },
      { t: 8.50, d: 0.50, id: '5-blow', slide: true },
      { t: 9.00, d: 1.25, id: '5-draw' },
      { t: 10.50, d: 0.46, id: '6-draw' },
      { t: 11.00, d: 0.46, id: '7-blow' },
      { t: 11.50, d: 0.46, id: '7-draw' },
      { t: 12.00, d: 0.46, id: '7-draw', slide: true },
      { t: 12.50, d: 0.46, id: '8-draw' },
      { t: 13.00, d: 0.46, id: '8-blow' },
      { t: 13.50, d: 0.46, id: '9-blow', slide: true },
      { t: 14.00, d: 0.50, id: '9-draw' },
      { t: 14.50, d: 1.45, id: '9-draw' },
    ],
    blues: [
      { t: 0.00, d: 0.50, id: '2-draw' },
      { t: 0.50, d: 0.50, id: '3-draw' },
      { t: 1.00, d: 0.72, id: '3-draw', slide: true },
      { t: 1.75, d: 0.25, id: '2-draw' },
      { t: 2.00, d: 0.50, id: '2-blow' },
      { t: 2.50, d: 0.50, id: '1-draw' },
      { t: 3.00, d: 1.20, id: '1-blow' },
      { t: 4.25, d: 0.50, id: '2-draw' },
      { t: 4.75, d: 0.50, id: '3-draw' },
      { t: 5.25, d: 0.50, id: '4-draw' },
      { t: 5.75, d: 0.72, id: '4-draw', slide: true },
      { t: 6.50, d: 0.25, id: '4-draw' },
      { t: 6.75, d: 0.50, id: '4-blow' },
      { t: 7.25, d: 0.50, id: '3-draw' },
      { t: 7.75, d: 0.72, id: '3-draw', slide: true },
      { t: 8.50, d: 0.25, id: '2-draw' },
      { t: 8.75, d: 0.50, id: '1-draw' },
      { t: 9.25, d: 0.50, id: '1-blow' },
      { t: 9.75, d: 1.50, id: '1-blow' },
    ],
  };
  let DEMO_SCORE = DEMO_SCORES.chromatic;
  let DEMO_EVENTS = [];
  let DEMO_LOW_HOLE = 3;
  let DEMO_HIGH_HOLE = 9;

  function isDemoAvailable() {
    for (let hole = DEMO_LOW_HOLE; hole <= DEMO_HIGH_HOLE; hole += 1) {
      if (!state.range.has(hole)) return false;
    }
    return true;
  }

  function buildDemoEvents(score) {
    const events = [];
    let prevSlide = false;
    let lastEnd = 0;
    score.forEach((note, index) => {
      const start = note.t * DEMO_BEAT;
      const end = start + Math.max(0.1, note.d * DEMO_BEAT - 0.045);
      const wantSlide = Boolean(note.slide);
      if (wantSlide !== prevSlide) {
        events.push({ t: Math.max(0, start - 0.012), type: 'slide', value: wantSlide });
        prevSlide = wantSlide;
      }
      const token = `demo:${index}`;
      events.push({ t: start, type: 'on', id: note.id, token });
      events.push({ t: end, type: 'off', id: note.id, token });
      lastEnd = Math.max(lastEnd, end);
    });
    if (prevSlide) events.push({ t: lastEnd + 0.05, type: 'slide', value: false });
    events.push({ t: lastEnd + 0.42, type: 'end' });
    events.sort((a, b) => a.t - b.t);
    return events;
  }

  activateInstrument(loadInstrument());

  /* ======================================================================
     4. Web Audio engine — reed synthesis, breath, slide glide & reverb
     ====================================================================== */
  const REED_HARMONICS_A = [1, .62, .48, .35, .27, .2, .15, .11, .085, .065, .05, .038, .028, .022, .016];
  const REED_HARMONICS_B = [1, .72, .34, .4, .17, .22, .1, .13, .06, .075, .04, .048, .025, .03, .016];

  class HarmonicaEngine {
    constructor() {
      this.ctx = null;
      this.ready = false;
      this.instrument = 'chromatic';
      this.slide = false;
      this.voices = new Map();
      this.volume = 0.75;
      this.brightness = 0.55;
      this.reverb = 0.28;
      this.vibrato = 0.35;
      this.shakeVibrato = 0;
      this.waveA = null;
      this.waveB = null;
      this.noiseBuffer = null;
      this.mix = null;
      this.compressor = null;
      this.tone = null;
      this.dry = null;
      this.wet = null;
      this.master = null;
      this.analyser = null;
      this.vibratoLfo = null;
      this.vibratoLfoGain = null;
      this.onStateChange = null;
    }

    /* 同步搭好音频图：即使上下文被浏览器自动播放策略挂起，也可以先接收按键、随后立刻发声 */
    setup() {
      if (this.ctx) { this.ready = true; return; }
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error('当前浏览器不支持 Web Audio API');
      const ctx = new AudioCtor({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.buildGraph(ctx);
      this.ready = true;
      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', () => {
          if (typeof this.onStateChange === 'function') this.onStateChange(ctx.state);
        });
      }
    }

    /* 浏览器可能要求一次用户手势才允许出声：在任意点按 / 按键里调用 resume 即可 */
    resume() {
      if (!this.ctx || this.ctx.state === 'running') return Promise.resolve();
      try {
        const result = this.ctx.resume();
        return result && typeof result.catch === 'function' ? result.catch(() => {}) : Promise.resolve();
      } catch (err) {
        return Promise.resolve();
      }
    }

    buildGraph(ctx) {
      this.waveA = this.makeReedWave(ctx, REED_HARMONICS_A);
      this.waveB = this.makeReedWave(ctx, REED_HARMONICS_B);
      this.noiseBuffer = this.makeNoiseBuffer(ctx, 2);

      const mix = ctx.createGain();
      mix.gain.value = 0.88;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -17;
      compressor.knee.value = 18;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.Q.value = 0.5;
      tone.frequency.value = this.toneCutoff(this.brightness);
      const dry = ctx.createGain();
      dry.gain.value = 1;
      const convolver = ctx.createConvolver();
      convolver.buffer = this.makeImpulse(ctx, 2.7, 3.1);
      const wet = ctx.createGain();
      wet.gain.value = this.reverb * 1.9;
      const master = ctx.createGain();
      master.gain.value = this.volumeGain(this.volume);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.82;

      mix.connect(compressor);
      compressor.connect(tone);
      tone.connect(dry);
      dry.connect(master);
      tone.connect(convolver);
      convolver.connect(wet);
      wet.connect(master);
      master.connect(ctx.destination);
      master.connect(analyser);

      // 全局颤音 LFO：输出以“音分”为单位，连接到每个振荡器的 detune
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 5.1;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = this.vibrato * 15;
      lfo.connect(lfoGain);
      lfo.start();

      this.mix = mix;
      this.compressor = compressor;
      this.tone = tone;
      this.dry = dry;
      this.wet = wet;
      this.master = master;
      this.analyser = analyser;
      this.vibratoLfo = lfo;
      this.vibratoLfoGain = lfoGain;
      this.applyVibrato(0.01);
    }

    makeReedWave(ctx, harmonics) {
      const n = harmonics.length + 1;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let i = 0; i < harmonics.length; i += 1) imag[i + 1] = harmonics[i];
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    }

    makeNoiseBuffer(ctx, seconds) {
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      return buffer;
    }

    makeImpulse(ctx, seconds, decay) {
      const rate = ctx.sampleRate;
      const length = Math.floor(rate * seconds);
      const impulse = ctx.createBuffer(2, length, rate);
      for (let ch = 0; ch < 2; ch += 1) {
        const data = impulse.getChannelData(ch);
        let last = 0;
        for (let i = 0; i < length; i += 1) {
          const t = i / length;
          const white = Math.random() * 2 - 1;
          last = last * 0.58 + white * 0.42; // 稍微磨平高频，让混响更暗更自然
          const fadeIn = Math.min(1, i / (rate * 0.012));
          data[i] = last * Math.pow(1 - t, decay) * fadeIn;
        }
      }
      return impulse;
    }

    /* 切换琴型：推杆 / 压音初始为松开状态，声部由调用方先行释放 */
    setInstrument(id) {
      this.instrument = id === 'blues' ? 'blues' : 'chromatic';
      this.slide = false;
    }

    pitchOffsetFor(info) {
      return modifierOffset(this.instrument, info);
    }

    panForHole(hole) {
      const instrument = INSTRUMENTS[this.instrument] || INSTRUMENTS.chromatic;
      return ((hole - instrument.holeCenter) / instrument.holeSpan) * 0.34;
    }

    volumeGain(v) {
      return 0.95 * Math.pow(clamp(v, 0, 1), 1.4);
    }
    toneCutoff(v) {
      return 1400 * Math.pow(13000 / 1400, clamp(v, 0, 1));
    }

    cancelHold(param, time) {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(time);
      } else {
        const current = param.value;
        param.cancelScheduledValues(time);
        param.setValueAtTime(current, time);
      }
    }

    /* ----- 发声：每个音符 = 双簧片波表 + 基音三角波 + 气流噪声 ----- */
    noteOn(noteId, baseMidi) {
      if (!this.ready || !this.ctx) return;
      const info = NOTE_BY_ID.get(noteId);
      if (!info) return;
      const ctx = this.ctx;
      const now = ctx.currentTime + 0.002;

      const stale = this.voices.get(noteId);
      if (stale) this.releaseVoice(stale, true);

      const isDraw = info.dir === 'draw';
      const hole = info.hole;
      const pitchOffset = this.slide ? this.pitchOffsetFor(info) : 0;
      const midi = baseMidi + pitchOffset;
      const freq = midiToFreq(midi);

      const env = ctx.createGain();
      env.gain.value = 0.0001;
      const formant = ctx.createBiquadFilter();
      formant.type = 'peaking';
      formant.frequency.value = clamp(freq * 2.2, 950, 3800);
      formant.Q.value = 1.0;
      formant.gain.value = isDraw ? 3.4 : 2.8;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = clamp(freq * (isDraw ? 9.5 : 8.6), 3200, 11500);
      lowpass.Q.value = 0.55;

      env.connect(formant);
      formant.connect(lowpass);
      let tail = lowpass;
      let panner = null;
      if (typeof ctx.createStereoPanner === 'function') {
        panner = ctx.createStereoPanner();
        panner.pan.value = this.panForHole(hole);
        lowpass.connect(panner);
        tail = panner;
      }
      tail.connect(this.mix);

      const oscs = [];
      const specs = [
        { wave: this.waveA, gain: isDraw ? 0.29 : 0.33, detune: 5 },
        { wave: this.waveB, gain: 0.24, detune: -6 },
        { wave: null, gain: 0.13, detune: 0 },
      ];
      specs.forEach((spec) => {
        const osc = ctx.createOscillator();
        if (spec.wave) osc.setPeriodicWave(spec.wave);
        else osc.type = 'triangle';
        osc.detune.value = spec.detune;
        if (this.vibratoLfoGain) this.vibratoLfoGain.connect(osc.detune);
        // 起音时轻微向上“立音”，模拟簧片起振
        osc.frequency.setValueAtTime(freq * 0.986, now);
        osc.frequency.exponentialRampToValueAtTime(freq, now + 0.055);
        const g = ctx.createGain();
        g.gain.value = spec.gain;
        osc.connect(g);
        g.connect(env);
        osc.start(now);
        oscs.push(osc);
      });

      // 气流噪声：吸音略更“透气”，低音区更明显
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      noise.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = clamp(freq * 2.3, 750, 4200);
      noiseFilter.Q.value = 0.85;
      const noiseGain = ctx.createGain();
      const breath = (isDraw ? 0.108 : 0.08) * clamp(1.35 - (baseMidi - 60) / 42, 0.5, 1.25);
      noiseGain.gain.setValueAtTime(breath * 0.5, now);
      noiseGain.gain.linearRampToValueAtTime(breath * 1.75, now + 0.022);
      noiseGain.gain.exponentialRampToValueAtTime(breath * 0.82, now + 0.2);
      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(env);
      noise.start(now, Math.random() * 1.5);

      // 音量包络
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(1, now + 0.028);
      env.gain.exponentialRampToValueAtTime(0.84, now + 0.24);

      const voice = {
        noteId, baseMidi, midi, pitchOffset,
        oscs, env, noise, noiseFilter, noiseGain, formant, lowpass, panner,
      };
      this.voices.set(noteId, voice);
    }

    releaseVoice(voice, fast) {
      const ctx = this.ctx;
      if (!ctx) return;
      const now = ctx.currentTime;
      // 正常松开：指数式自然渐弱（约 0.5 秒尾音）；抢占同一音时才用极短淡出
      const tau = fast ? 0.02 : 0.11;
      const tail = fast ? 0.12 : 0.85;
      const env = voice.env.gain;
      try {
        this.cancelHold(env, now);
        env.setTargetAtTime(0.0001, now, tau);
      } catch (err) {
        env.setValueAtTime(0.0001, now);
      }
      const stopAt = now + tail;
      voice.oscs.forEach((osc) => {
        try { osc.stop(stopAt); } catch (err) { /* already stopped */ }
      });
      try { voice.noise.stop(stopAt); } catch (err) { /* already stopped */ }
    }

    noteOff(noteId, fast = false) {
      const voice = this.voices.get(noteId);
      if (!voice) return;
      this.voices.delete(noteId);
      this.releaseVoice(voice, fast);
    }

    releaseAll() {
      Array.from(this.voices.keys()).forEach((id) => this.noteOff(id));
    }

    /* 把声部平滑调到 baseMidi + offset 对应的音高（推杆 / 压音、滑动迁移共用） */
    applyVoicePitch(voice, offset, glide = 0.022) {
      voice.pitchOffset = offset;
      voice.midi = voice.baseMidi + offset;
      if (!this.ready || !this.ctx) return;
      const now = this.ctx.currentTime;
      const freq = midiToFreq(voice.midi);
      voice.oscs.forEach((osc) => {
        const param = osc.frequency;
        this.cancelHold(param, now);
        param.setTargetAtTime(freq, now, glide);
      });
      this.cancelHold(voice.noiseFilter.frequency, now);
      voice.noiseFilter.frequency.setTargetAtTime(clamp(freq * 2.3, 750, 4200), now, glide + 0.006);
      this.cancelHold(voice.formant.frequency, now);
      voice.formant.frequency.setTargetAtTime(clamp(freq * 2.2, 950, 3800), now, glide + 0.006);
    }

    /* 同一音高在相邻孔位重复（如 4/5 孔吹气都是 C5、蓝调 2 吸 / 3 吹都是 G4）时，滑动换孔只迁移声部，不重新起音 */
    moveVoice(fromId, toId) {
      if (!fromId || !toId || fromId === toId) return false;
      const voice = this.voices.get(fromId);
      const info = NOTE_BY_ID.get(toId);
      if (!voice || !info || this.voices.has(toId)) return false;
      this.voices.delete(fromId);
      this.voices.set(toId, voice);
      voice.noteId = toId;
      voice.baseMidi = info.midi;
      const nextOffset = this.slide ? this.pitchOffsetFor(info) : 0;
      if (nextOffset !== (voice.pitchOffset || 0)) this.applyVoicePitch(voice, nextOffset, 0.022);
      else voice.midi = info.midi + nextOffset;
      if (voice.panner && this.ctx && typeof voice.panner.pan.setTargetAtTime === 'function') {
        voice.panner.pan.setTargetAtTime(this.panForHole(info.hole), this.ctx.currentTime, 0.03);
      }
      return true;
    }

    /* ----- 推杆（半音阶）/ 压音（蓝调）：让正在发声的音平滑滑到偏移后的音高 ----- */
    setSlide(on) {
      const next = Boolean(on);
      if (this.slide === next) return;
      this.slide = next;
      if (!this.ready || !this.ctx) return;
      this.voices.forEach((voice) => {
        const info = NOTE_BY_ID.get(voice.noteId);
        const offset = this.slide ? this.pitchOffsetFor(info) : 0;
        if (offset === voice.pitchOffset) return;
        this.applyVoicePitch(voice, offset, 0.022);
      });
    }

    /* ----- 推杆机械轻响 ----- */
    slideClick(engaging) {
      if (!this.ready || !this.ctx) return;
      const ctx = this.ctx;
      if (ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = engaging ? 2300 : 1500;
      bp.Q.value = 1.7;
      const g = ctx.createGain();
      const peak = engaging ? 0.2 : 0.14;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(peak, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.mix);
      src.start(now, Math.random() * 1.4, 0.075);
    }

    setVolume(v) {
      this.volume = clamp(v, 0, 1);
      if (this.master) this.master.gain.setTargetAtTime(this.volumeGain(this.volume), this.ctx.currentTime, 0.03);
    }
    setBrightness(v) {
      this.brightness = clamp(v, 0, 1);
      if (this.tone) this.tone.frequency.setTargetAtTime(this.toneCutoff(this.brightness), this.ctx.currentTime, 0.035);
    }
    setReverb(v) {
      this.reverb = clamp(v, 0, 1);
      if (this.wet) this.wet.gain.setTargetAtTime(this.reverb * 1.9, this.ctx.currentTime, 0.04);
    }
    setVibrato(v) {
      this.vibrato = clamp(v, 0, 1);
      this.applyVibrato(0.04);
    }
    setShakeVibrato(v) {
      const next = clamp(v, 0, 1);
      if (Math.abs(next - this.shakeVibrato) < 0.004) return;
      this.shakeVibrato = next;
      this.applyVibrato(0.045);
    }
    /* 全局颤音 LFO：设置里的常驻颤音 + 触屏抖动颤音叠加；抖动时略微加快颤动频率 */
    applyVibrato(timeConstant) {
      if (!this.ready || !this.ctx || !this.vibratoLfoGain) return;
      const now = this.ctx.currentTime;
      const cents = this.vibrato * 15 + this.shakeVibrato * 48;
      this.vibratoLfoGain.gain.setTargetAtTime(cents, now, timeConstant);
      if (this.vibratoLfo) {
        this.vibratoLfo.frequency.setTargetAtTime(5.1 + this.shakeVibrato * 1.25, now, Math.max(0.06, timeConstant * 1.5));
      }
    }
  }

  const engine = new HarmonicaEngine();

  /* ======================================================================
     5. Application state & source management
     - 一个音符可以被多个“来源”按住：键盘、指针、延音锁、示范乐句
     - 只有当来源集合为空时，音符才真正停止
     ====================================================================== */
  const state = {
    audioReady: false,
    slide: false,
    latch: false,
    demoPlaying: false,
    notation: loadNotation(),
    instrument: loadInstrument(),
    range: loadHoleRange(),
    rangeEditing: false,
  };
  const heldCodes = new Set();
  const noteSources = new Map(); // noteId -> Set<source>
  const slideSources = new Set();
  const slidePointerIds = new Set();
  const pointerNotes = new Map(); // pointerId -> { noteId, source, btn, captureBtn }（noteId 为 null 表示手指在音孔外）
  const demo = { timers: [] };

  /* ----- 触屏抖动颤音：按住音孔快速来回抖动手指时，按抖动能量叠加额外颤音 ----- */
  const SHAKE_WINDOW_MS = 220;
  const shakeState = { timer: 0, lastTick: 0, applied: 0, active: false };

  function isTouchLikePointer(e) {
    return e.pointerType === 'touch' || e.pointerType === 'pen';
  }

  function createShakeTrack(e) {
    if (!isTouchLikePointer(e)) return null;
    return { samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }], energy: 0 };
  }

  function resetShakeTrack(entry, x, y) {
    if (!entry.shake) return;
    entry.shake.samples = [{ x, y, t: performance.now() }];
    entry.shake.energy = 0;
  }

  function trackShakeMove(entry, e) {
    const track = entry.shake;
    if (!track) return;
    const now = performance.now();
    const samples = track.samples;
    const last = samples[samples.length - 1];
    if (last && e.clientX === last.x && e.clientY === last.y) return;
    samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (samples.length && now - samples[0].t > SHAKE_WINDOW_MS) samples.shift();
    if (samples.length < 3) return;
    let path = 0;
    for (let i = 1; i < samples.length; i += 1) {
      path += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
    }
    const first = samples[0];
    const tail = samples[samples.length - 1];
    const net = Math.hypot(tail.x - first.x, tail.y - first.y);
    // 路径很长但净位移很小 = 来回抖动；单纯滑过音孔时 path - net 接近 0
    const raw = clamp((path - net - 10) / 30, 0, 1);
    if (raw <= 0) return;
    if (raw > track.energy) track.energy += (raw - track.energy) * 0.6;
    else track.energy += (raw - track.energy) * 0.25;
    ensureShakeTick();
    syncShakeOutput();
  }

  function currentShakeEnergy() {
    let max = 0;
    pointerNotes.forEach((entry) => {
      if (entry.noteId && entry.shake) max = Math.max(max, entry.shake.energy);
    });
    return clamp(max, 0, 1);
  }

  function syncShakeOutput() {
    const energy = currentShakeEnergy();
    const active = energy > 0.08;
    const target = active ? energy : 0;
    if (active === shakeState.active && Math.abs(target - shakeState.applied) <= 0.01) return;
    shakeState.active = active;
    shakeState.applied = target;
    engine.setShakeVibrato(target);
    document.body.classList.toggle('shake-vibrato', active);
  }

  function ensureShakeTick() {
    if (shakeState.timer) return;
    shakeState.lastTick = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.008, (now - shakeState.lastTick) / 1000));
      shakeState.lastTick = now;
      let any = false;
      pointerNotes.forEach((entry) => {
        if (!entry.shake || entry.shake.energy <= 0) return;
        entry.shake.energy *= Math.exp(-dt / 0.24);
        if (entry.shake.energy < 0.008) entry.shake.energy = 0;
        if (entry.shake.energy > 0) any = true;
      });
      syncShakeOutput();
      if (any) {
        shakeState.timer = setTimeout(tick, 32);
      } else {
        shakeState.timer = 0;
      }
    };
    shakeState.timer = setTimeout(tick, 32);
  }

  function clearShake() {
    if (shakeState.timer) {
      clearTimeout(shakeState.timer);
      shakeState.timer = 0;
    }
    pointerNotes.forEach((entry) => { if (entry.shake) entry.shake.energy = 0; });
    if (shakeState.active || shakeState.applied !== 0) {
      shakeState.active = false;
      shakeState.applied = 0;
      engine.setShakeVibrato(0);
    }
    document.body.classList.remove('shake-vibrato');
  }

  function setChipText(chip, text) {
    const span = chip.querySelector('span');
    if (span) span.textContent = text;
  }

  function noteSortKey(id) {
    const info = NOTE_BY_ID.get(id);
    return info ? info.hole * 2 + (info.dir === 'blow' ? 0 : 1) : 999;
  }

  function isHoleActive(hole) {
    return state.range.has(Number(hole));
  }

  function rangeBounds(holes) {
    let low = HOLE_MAX;
    let high = HOLE_MIN;
    holes.forEach((hole) => {
      if (hole < low) low = hole;
      if (hole > high) high = hole;
    });
    return { low, high };
  }

  function rangeHoleLabel(holes) {
    const sorted = Array.from(holes).sort((a, b) => a - b);
    const segments = [];
    sorted.forEach((hole) => {
      const last = segments[segments.length - 1];
      if (last && hole === last.end + 1) last.end = hole;
      else segments.push({ start: hole, end: hole });
    });
    return segments
      .map((seg) => (seg.start === seg.end ? String(seg.start) : `${seg.start}–${seg.end}`))
      .join('、');
  }

  function rangeSummaryText() {
    const holes = state.range;
    const count = holes.size;
    const perHole = activeInstrument.notesPerHole;
    const { low, high } = rangeBounds(holes);
    if (count !== high - low + 1) return `保留 ${count} 孔 · ${count * perHole} 音`;
    const span = count === 1 ? `第 ${low} 孔` : `第 ${low}–${high} 孔`;
    return `${span} · ${count} 孔 ${count * perHole} 音`;
  }

  function syncRangeUI() {
    const holes = state.range;
    const editing = Boolean(state.rangeEditing);
    const count = holes.size;
    const instrument = activeInstrument;
    const perHole = instrument.notesPerHole;
    const totalNotes = count * perHole;
    const { low, high } = rangeBounds(holes);
    const contiguous = count === high - low + 1;
    // 手机竖屏两排布局：编辑时总是展示全部孔位；平时 ≤4 孔单排，其余尽量均分两排
    const compactCols = editing ? Math.ceil(HOLE_MAX / 2) : (count <= 4 ? count : Math.ceil(count / 2));
    const displayCols = editing ? HOLE_MAX : count;
    if (el.holes) {
      el.holes.style.setProperty('--hole-count', String(displayCols));
      el.holes.style.setProperty('--hole-cols-compact', String(compactCols));
      $$('.hole', el.holes).forEach((holeEl) => {
        const hole = Number(holeEl.dataset.hole);
        const kept = isHoleActive(hole);
        holeEl.hidden = !editing && !kept;
        holeEl.classList.toggle('is-range-kept', editing && kept);
        holeEl.classList.toggle('is-range-off', editing && !kept);
      });
    }
    if (el.rangeReset) el.rangeReset.hidden = count === HOLE_MAX;
    if (el.rangeEditReset) el.rangeEditReset.hidden = count === HOLE_MAX;
    const summary = rangeSummaryText();
    if (el.rangeSummary) {
      el.rangeSummary.textContent = summary;
      el.rangeSummary.title = count === HOLE_MAX
        ? `完整 ${HOLE_MAX} 孔`
        : `保留第 ${rangeHoleLabel(holes)} 孔；隐藏 ${HOLE_MAX - count} 孔；共 ${count} 孔 ${totalNotes} 音`;
    }
    if (el.rangeEditSummary) el.rangeEditSummary.textContent = summary;
    if (el.editRangeBtn) el.editRangeBtn.hidden = editing;
    if (el.rangeEditBar) el.rangeEditBar.hidden = !editing;
    document.body.classList.toggle('range-editing', editing);
    if (el.harmonica) {
      el.harmonica.classList.toggle('is-editing', editing);
      const fullLabel = instrument.id === 'blues' ? '十孔蓝调口琴，上排吹气，下排吸气' : '十二孔半音阶口琴，上排吹气，下排吸气';
      el.harmonica.setAttribute('aria-label', editing
        ? `编辑保留孔位，当前保留第 ${rangeHoleLabel(holes)} 孔，共 ${count} 孔；点按音孔保留或取消，按住拖动可框选一段孔位`
        : (count === HOLE_MAX
          ? fullLabel
          : `${instrument.name}，保留第 ${rangeHoleLabel(holes)} 孔，共 ${count} 孔，上排吹气，下排吸气`));
    }
    if (el.harmonicaRange) {
      const span = editing
        ? `${pad2(count)} KEPT`
        : (contiguous ? (count === 1 ? pad2(low) : `${pad2(low)}–${pad2(high)}`) : `${pad2(count)} KEPT`);
      el.harmonicaRange.textContent = `HOLES ${span}`;
    }
    updateDemoButton();
  }

  function applyKeptHoles(nextHoles) {
    const sorted = Array.from(nextHoles).sort((a, b) => a - b);
    if (sorted.length === 0) return false;
    const current = Array.from(state.range).sort((a, b) => a - b);
    if (sorted.length === current.length && sorted.every((hole, index) => hole === current[index])) {
      syncRangeUI();
      return false;
    }
    // 改动孔位前先停掉所有音和示范，避免被隐藏的孔位还在发声
    panic();
    state.range = new Set(sorted);
    try { window.localStorage.setItem(RANGE_STORAGE_KEY, serializeHoleList(state.range)); } catch (err) { /* noop */ }
    syncRangeUI();
    refreshReadout();
    return true;
  }

  function setHoleRange(low, high) {
    const next = new Set();
    for (let hole = low; hole <= high; hole += 1) next.add(hole);
    applyKeptHoles(next);
  }

  function toggleKeptHole(hole) {
    const next = new Set(state.range);
    if (next.has(hole)) {
      if (next.size === 1) return; // 至少保留一个孔位
      next.delete(hole);
    } else {
      next.add(hole);
    }
    applyKeptHoles(next);
  }

  function setRangeEditing(on) {
    const next = Boolean(on);
    if (state.rangeEditing === next) return;
    state.rangeEditing = next;
    if (next) {
      setHoveredNoteBtn(null);
      clearNoteFocus();
      panic();
    }
    syncRangeUI();
  }

  function refreshReadout() {
    const ids = [];
    noteSources.forEach((set, id) => { if (set.size > 0) ids.push(id); });
    ids.sort((a, b) => noteSortKey(a) - noteSortKey(b));

    const count = ids.length;
    const hasBlow = ids.some((id) => NOTE_BY_ID.get(id).dir === 'blow');
    const hasDraw = ids.some((id) => NOTE_BY_ID.get(id).dir === 'draw');
    let air = 'idle';
    if (hasBlow && hasDraw) air = 'both';
    else if (hasBlow) air = 'blow';
    else if (hasDraw) air = 'draw';

    el.readout.classList.toggle('is-live', count > 0);
    el.readout.classList.toggle('slide-on', state.slide && count > 0);
    el.readout.dataset.air = air;
    el.chipAir.classList.remove('is-blow', 'is-draw', 'is-both');
    if (air === 'blow') { el.chipAir.classList.add('is-blow'); setChipText(el.chipAir, '吹气中'); }
    else if (air === 'draw') { el.chipAir.classList.add('is-draw'); setChipText(el.chipAir, '吸气中'); }
    else if (air === 'both') { el.chipAir.classList.add('is-both'); setChipText(el.chipAir, '吹吸合奏'); }
    else { setChipText(el.chipAir, '等待气流'); }

    el.nowNotes.dataset.count = String(count);
    if (count === 0) {
      el.nowNotes.textContent = '—';
      el.nowNotes.style.setProperty('--np-size', '56px');
      el.nowNotes.style.removeProperty('--np-gap');
    } else {
      const jianpu = state.notation === 'jianpu';
      const narrow = window.innerWidth <= 620;
      // 简谱字形带上下八度点，行高略高于科学音名，字号相应收一点，确保 62px 读数区不裁切
      const base = jianpu ? (narrow ? 34 : 44) : (narrow ? 42 : 54);
      let size = base;
      if (count === 2) size = Math.round(base * 0.8);
      else if (count >= 3 && count <= 4) size = Math.round(base * 0.64);
      else if (count >= 5 && count <= 6) size = jianpu ? 23 : 27;
      else if (count > 6) size = jianpu ? 20 : 22;
      const compact = count > 12;
      el.nowNotes.style.setProperty('--np-size', `${size}px`);
      el.nowNotes.style.setProperty('--np-gap', `${compact ? (jianpu ? 6 : 5) : (jianpu ? 10 : 12)}px`);
      el.nowNotes.innerHTML = ids.map((id) => {
        const info = NOTE_BY_ID.get(id);
        const midi = info.midi + (state.slide ? modifierOffset(state.instrument, info) : 0);
        return `<span class="np-note">${noteMarkup(midi)}</span>`;
      }).join('');
      // 13 个音以上（例如用延音锁住很多音）时按需缩小字号，固定高度的读数区始终不裁切
      if (compact) {
        while (size > 9 && (el.nowNotes.scrollHeight > el.nowNotes.clientHeight + 0.5
          || el.nowNotes.scrollWidth > el.nowNotes.clientWidth + 0.5)) {
          size -= 1;
          el.nowNotes.style.setProperty('--np-size', `${size}px`);
        }
      }
    }
    el.scopeState.textContent = count > 0 ? `正在发声 · ${count} 音` : '静候气流';
  }

  function refreshSlideUI() {
    const on = state.slide;
    const instrument = activeInstrument;
    const blues = instrument.id === 'blues';
    document.body.classList.toggle('slide-on', on);
    document.body.classList.toggle('bend-on', on && blues);
    el.slideBtn.classList.toggle('is-active', on);
    el.slideBtn.setAttribute('aria-pressed', String(on));
    el.chipSlide.classList.toggle('is-active', on);
    setChipText(el.chipSlide, on ? `${instrument.modifierName} · ${instrument.modifierActive}` : `${instrument.modifierName}原位`);
    el.stageSlideState.classList.toggle('is-active', on);
    const stateSpan = el.stageSlideState.querySelector('span');
    if (stateSpan) {
      if (blues) stateSpan.textContent = on ? 'BEND ON · 降半音' : 'BEND OFF · 原位';
      else stateSpan.textContent = on ? 'SLIDE ON · 升半音' : 'SLIDE OFF · 原位';
    }

    const mode = state.notation;
    $$('.note-btn').forEach((btn) => {
      const info = NOTE_BY_ID.get(btn.dataset.noteId);
      const midi = info
        ? info.midi + (on ? modifierOffset(state.instrument, info) : 0)
        : Number(btn.dataset.baseMidi) + (on ? 1 : 0);
      const nameEl = btn.querySelector('.note-name');
      if (nameEl) nameEl.innerHTML = noteMarkup(midi, mode);
      const hole = btn.closest('.hole');
      const action = btn.dataset.dir === 'blow' ? '吹气' : '吸气';
      btn.setAttribute('aria-label', `第 ${hole ? hole.dataset.hole : ''} 孔${action}，${noteLabel(midi, mode)}，键盘 ${btn.dataset.keyLabel}`);
    });
  }

  function syncInstrumentUI() {
    const id = state.instrument;
    const instrument = INSTRUMENTS[id] || INSTRUMENTS.chromatic;
    const blues = instrument.id === 'blues';
    document.body.classList.toggle('instrument-blues', blues);
    document.body.dataset.instrument = instrument.id;
    $$('.instrument-btn').forEach((btn) => {
      const active = btn.dataset.instrument === instrument.id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (el.brandSub) el.brandSub.textContent = blues ? '蓝调电子口琴' : '半音阶电子口琴';
    const brand = document.querySelector('.topbar .brand');
    if (brand) brand.setAttribute('aria-label', blues ? 'CHROMATICA 蓝调电子口琴' : 'CHROMATICA 半音阶电子口琴');
    if (el.heroEyebrow) el.heroEyebrow.innerHTML = blues
      ? 'DIATONIC HARMONICA <span class="dot-sep">·</span> 10 HOLES / 20 NOTES'
      : 'CHROMATIC HARMONICA <span class="dot-sep">·</span> 12 HOLES / 48 NOTES';
    if (el.heroLede) el.heroLede.innerHTML = blues
      ? '按下 <span class="inline-keys"><kbd>Q</kbd><i>–</i><kbd>P</kbd></span> 吹气，<span class="inline-keys"><kbd>A</kbd><i>–</i><kbd>;</kbd></span> 吸气，按住 <kbd class="kbd-slide">\\</kbd> <span class="nowrap">压音</span>让可压音的音降低半音。<a class="inline-link" href="guide.html">键位与简谱说明 →</a>'
      : '按下 <span class="inline-keys"><kbd>Q</kbd><i>–</i><kbd>]</kbd></span> 吹气，<span class="inline-keys"><kbd>A</kbd><i>–</i><kbd>Enter</kbd></span> 吸气，按住 <kbd class="kbd-slide">\\</kbd> <span class="nowrap">推杆</span>，每个音都能向上滑出半音。<a class="inline-link" href="guide.html">键位与简谱说明 →</a>';
    if (el.railTitle) el.railTitle.textContent = blues ? 'CHROMATICA · RICHTER TUNING' : 'CHROMATICA · SOLO TUNING';
    if (el.legendSlideText) el.legendSlideText.textContent = instrument.modifierName;
    if (el.slideBtnKicker) el.slideBtnKicker.textContent = blues ? 'BEND' : 'SLIDE';
    if (el.slideBtnGlyph) el.slideBtnGlyph.textContent = blues ? '♭' : '\\';
    if (el.slideBtnLabel) el.slideBtnLabel.textContent = instrument.modifierName;
    if (el.slideBtnHint) el.slideBtnHint.innerHTML = '或按 <b>、</b> 键';
    if (el.slideBtn) {
      el.slideBtn.setAttribute('aria-label', blues ? '压音：按住使可压音的吸音（1–6 孔）与高音吹音（7–10 孔）降低半音' : '推杆：按住升高半音');
      el.slideBtn.title = blues ? '压音：按住降低半音' : '推杆：按住升高半音';
    }
    if (el.stageTipText) el.stageTipText.textContent = blues
      ? '按住音符上下滑动切换吹 / 吸、左右滑动连续换孔；滑过音孔间隙会保持上一个音，触屏按住音孔快速抖动可加颤音，另一只手按住压音即可让可压音的音降低半音。'
      : '按住音符上下滑动切换吹 / 吸、左右滑动连续换孔；滑过音孔间隙会保持上一个音，触屏按住音孔快速抖动可加颤音，另一只手按住推杆即可带半音滑音。';
    if (el.footerSpec) el.footerSpec.textContent = blues ? '10 孔 · 20 音 · Web Audio 实时合成' : '12 孔 · 48 音 · Web Audio 实时合成';
    if (el.footerKeys) el.footerKeys.innerHTML = blues
      ? '<kbd>Q</kbd>–<kbd>P</kbd> 吹 · <kbd>A</kbd>–<kbd>;</kbd> 吸 · <kbd>\\</kbd> 压音 · <a class="footer-link" href="guide.html">键位与简谱说明</a>'
      : '<kbd>Q</kbd>–<kbd>]</kbd> 吹 · <kbd>A</kbd>–<kbd>Enter</kbd> 吸 · <kbd>\\</kbd> 推杆 · <a class="footer-link" href="guide.html">键位与简谱说明</a>';
    if (el.rangeReset) el.rangeReset.textContent = `恢复 ${HOLE_MAX} 孔`;
    if (el.rangeEditReset) el.rangeEditReset.textContent = `恢复 ${HOLE_MAX} 孔`;
    if (el.instrumentDesc) el.instrumentDesc.textContent = blues
      ? '10 孔蓝调口琴（Richter 调音，C 调）：吹吸共 20 音，低音区 1–6 孔吸气与高音区 7–10 孔吹气可按住「压音」或 \\ 键降低半音；键盘为吹气 Q–P、吸气 A–;。'
      : '12 孔半音阶口琴（Solo Tuning，C 调）：吹吸共 48 音，每个音都能按住推杆或 \\ 键升高半音；键盘为吹气 Q–]、吸气 A–Enter。';
    document.title = blues ? 'CHROMATICA · 蓝调电子口琴' : 'CHROMATICA · 半音阶电子口琴';
    if (el.metaDescription) el.metaDescription.setAttribute('content', blues
      ? 'CHROMATICA 蓝调电子口琴：10 孔 20 音 Richter 调音，用键盘 Q–P / A–; 或触屏吹吸，按住压音降低半音，支持触屏抖动颤音与实时 Web Audio 合成。'
      : 'CHROMATICA 电子口琴：半音阶 12 孔 48 音与蓝调 10 孔 20 音，用键盘或触屏吹吸演奏，实时 Web Audio 合成。');
  }

  function setInstrument(id) {
    if (!INSTRUMENTS[id] || state.instrument === id) return;
    panic();
    state.rangeEditing = false;
    state.instrument = id;
    activateInstrument(id);
    state.range = loadHoleRange();
    engine.setInstrument(id);
    try { window.localStorage.setItem(INSTRUMENT_STORAGE_KEY, id); } catch (err) { /* noop */ }
    buildHarmonica();
    syncInstrumentUI();
    syncRangeUI();
    refreshSlideUI();
    refreshHoleUI();
    refreshReadout();
  }

  function syncNotationUI() {
    const mode = state.notation;
    document.body.dataset.notation = mode;
    $$('.notation-btn').forEach((btn) => {
      const active = btn.dataset.notation === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setNotation(mode) {
    const next = NOTATION_MODES.has(mode) ? mode : 'jianpu';
    const changed = state.notation !== next;
    state.notation = next;
    syncNotationUI();
    try { window.localStorage.setItem(NOTATION_STORAGE_KEY, next); } catch (err) { /* noop */ }
    if (changed) {
      refreshSlideUI();
      refreshReadout();
    }
  }

  /* ======================================================================
     5.1 Hold-note pop particles (按住音符时向外蹦出的音符 / 光点)
     ====================================================================== */
  const noteFx = {
    active: new Map(),
    timer: 0,
    glyphs: ['♪', '♫', '♩', '✦'],
  };

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* 在强制横屏里 body 被旋转 90°，粒子层也在旋转容器内，需要把视口坐标换算成容器内坐标 */
  function fxLayerPoint(clientX, clientY) {
    if (document.documentElement.classList.contains('force-landscape')) {
      return { x: clientY, y: window.innerWidth - clientX };
    }
    return { x: clientX, y: clientY };
  }

  function removeFxNode(node) {
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  function spawnNoteFx(btn, options = {}) {
    const layer = el.noteFxLayer;
    if (!layer || !btn || !btn.isConnected || prefersReducedMotion()) return;
    const rect = btn.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const bw = btn.offsetWidth || rect.width;
    const bh = btn.offsetHeight || rect.height;
    const center = fxLayerPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const small = Math.min(bw, bh);
    const kind = options.kind || 'glyph';
    const node = document.createElement('span');
    const activeClasses = ['note-fx', `is-${kind}`];
    if (btn.classList.contains('blow')) activeClasses.push('is-blow');
    else activeClasses.push('is-draw');
    if (state.slide) activeClasses.push('is-mod');
    node.className = activeClasses.join(' ');
    node.setAttribute('aria-hidden', 'true');

    let duration = 620;
    let delay = 0;
    let jitterX = 0;
    let jitterY = 0;

    if (kind === 'ring') {
      const dir = options.angle != null ? options.angle : Math.random() * Math.PI * 2;
      const startR = small * 0.12;
      jitterX = Math.cos(dir) * startR;
      jitterY = Math.sin(dir) * startR;
      duration = 460;
      node.style.setProperty('--fx-w', `${Math.round(bw * 0.86)}px`);
      node.style.setProperty('--fx-h', `${Math.round(bh * 0.86)}px`);
      node.style.setProperty('--fx-dur', `${duration}ms`);
    } else {
      const angle = options.angle != null ? options.angle : Math.random() * Math.PI * 2;
      const dist = Math.max(bw, bh) * (0.5 + Math.random() * 0.55) + 16;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const startR = Math.random() * small * 0.2;
      jitterX = Math.cos(angle) * startR;
      jitterY = Math.sin(angle) * startR;
      duration = 540 + Math.round(Math.random() * 220);
      delay = Math.round(Math.random() * 30);
      const rot = Math.round((Math.random() < 0.5 ? -1 : 1) * (50 + Math.random() * 100));
      node.style.setProperty('--fx-dx', `${dx.toFixed(1)}px`);
      node.style.setProperty('--fx-dy', `${dy.toFixed(1)}px`);
      node.style.setProperty('--fx-mx', `${(dx * 0.26).toFixed(1)}px`);
      node.style.setProperty('--fx-my', `${(dy * 0.26).toFixed(1)}px`);
      node.style.setProperty('--fx-lx', `${(dx * 0.84).toFixed(1)}px`);
      node.style.setProperty('--fx-ly', `${(dy * 0.84).toFixed(1)}px`);
      node.style.setProperty('--fx-r1', `${Math.round(rot * 0.35)}deg`);
      node.style.setProperty('--fx-r2', `${Math.round(rot * 0.8)}deg`);
      node.style.setProperty('--fx-rot', `${rot}deg`);
      node.style.setProperty('--fx-dur', `${duration}ms`);
      if (delay) node.style.animationDelay = `${delay}ms`;
      if (kind === 'dot') {
        node.style.setProperty('--fx-dot', `${(3.5 + Math.random() * 2.5).toFixed(1)}px`);
      } else {
        node.textContent = noteFx.glyphs[Math.floor(Math.random() * noteFx.glyphs.length)];
        node.style.setProperty('--fx-font', `${Math.round(11 + Math.random() * 6)}px`);
      }
    }

    node.style.left = `${(center.x + jitterX).toFixed(1)}px`;
    node.style.top = `${(center.y + jitterY).toFixed(1)}px`;
    node.addEventListener('animationend', () => removeFxNode(node), { once: true });
    window.setTimeout(() => removeFxNode(node), duration + delay + 220);
    layer.appendChild(node);
  }

  function spawnNoteFxBurst(btn) {
    if (!btn || !btn.isConnected) return;
    // 每次起音先弹出一圈光环，再向四周蹦出几颗音符 / 光点
    spawnNoteFx(btn, { kind: 'ring' });
    const count = prefersReducedMotion() ? 0 : 4;
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i += 1) {
      const kind = i === 2 ? 'dot' : 'glyph';
      spawnNoteFx(btn, { kind, angle: base + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5 });
    }
  }

  function noteFxTick() {
    const btns = Array.from(noteFx.active.values()).filter((btn) => btn && btn.isConnected && btn.classList.contains('is-active'));
    if (!btns.length || prefersReducedMotion()) return;
    const budget = Math.min(3, btns.length);
    const start = Math.floor(Math.random() * btns.length);
    for (let i = 0; i < budget; i += 1) {
      const btn = btns[(start + i) % btns.length];
      spawnNoteFx(btn, { kind: Math.random() < 0.18 ? 'dot' : 'glyph' });
    }
  }

  function syncNoteFx(activeMap) {
    activeMap.forEach((btn, id) => {
      if (!noteFx.active.has(id)) spawnNoteFxBurst(btn);
    });
    noteFx.active = activeMap;
    if (activeMap.size > 0 && !noteFx.timer) {
      noteFx.timer = window.setInterval(noteFxTick, 95);
    } else if (activeMap.size === 0 && noteFx.timer) {
      window.clearInterval(noteFx.timer);
      noteFx.timer = 0;
    }
  }

  function clearNoteFx() {
    if (noteFx.timer) {
      window.clearInterval(noteFx.timer);
      noteFx.timer = 0;
    }
    noteFx.active = new Map();
    if (el.noteFxLayer) el.noteFxLayer.textContent = '';
  }

  function refreshHoleUI() {
    const activeFx = new Map();
    $$('.note-btn').forEach((btn) => {
      const noteId = btn.dataset.noteId;
      const set = noteSources.get(noteId);
      const active = Boolean(set && set.size > 0);
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-latched', Boolean(set && set.has(`latch:${noteId}`)));
      if (active) activeFx.set(noteId, btn);
    });
    $$('.hole', el.holes).forEach((holeEl) => {
      let blow = false;
      let draw = false;
      const hole = holeEl.dataset.hole;
      const blowSet = noteSources.get(`${hole}-blow`);
      const drawSet = noteSources.get(`${hole}-draw`);
      if (blowSet && blowSet.size > 0) blow = true;
      if (drawSet && drawSet.size > 0) draw = true;
      holeEl.classList.toggle('has-blow', blow);
      holeEl.classList.toggle('has-draw', draw);
    });
    syncNoteFx(activeFx);
  }

  function pressNote(noteId, source) {
    const info = NOTE_BY_ID.get(noteId);
    if (!info || !isHoleActive(info.hole)) return;
    let set = noteSources.get(noteId);
    if (!set) { set = new Set(); noteSources.set(noteId, set); }
    const wasEmpty = set.size === 0;
    set.add(source);
    // 先更新界面，再创建音频节点，保证按下瞬间就有视觉反馈
    refreshHoleUI();
    refreshReadout();
    if (wasEmpty) engine.noteOn(noteId, info.midi);
  }

  function releaseNote(noteId, source, fast = false) {
    const set = noteSources.get(noteId);
    if (!set) return;
    set.delete(source);
    const emptied = set.size === 0;
    if (emptied) noteSources.delete(noteId);
    refreshHoleUI();
    refreshReadout();
    // fast 用于同一根手指滑动换音：快速淡出上一个音，避免滑音时前后两音长时间叠在一起
    if (emptied) engine.noteOff(noteId, fast);
  }

  function releaseSourcesByPrefix(prefix) {
    const pairs = [];
    noteSources.forEach((set, id) => {
      set.forEach((src) => { if (src.startsWith(prefix)) pairs.push([id, src]); });
    });
    pairs.forEach(([id, src]) => releaseNote(id, src));
  }

  function setSlideSource(source, on) {
    const before = slideSources.size > 0;
    if (on) slideSources.add(source);
    else slideSources.delete(source);
    const after = slideSources.size > 0;
    if (before === after) return;
    state.slide = after;
    engine.setSlide(after);
    engine.slideClick(after);
    refreshSlideUI();
    refreshReadout();
  }

  /* 全部松开：失焦、切换示范或异常时使用，避免“卡音” */
  function panic() {
    demo.timers.forEach((id) => clearTimeout(id));
    demo.timers = [];
    if (state.demoPlaying) {
      state.demoPlaying = false;
      updateDemoButton();
    }
    heldCodes.clear();
    slidePointerIds.clear();
    slideSources.clear();
    if (state.slide) {
      state.slide = false;
      engine.setSlide(false);
    }
    const pairs = [];
    noteSources.forEach((set, id) => set.forEach((src) => pairs.push([id, src])));
    pairs.forEach(([id, src]) => releaseNote(id, src));
    clearShake();
    pointerNotes.clear();
    noteSources.clear();
    engine.releaseAll();
    clearNoteFx();
    refreshSlideUI();
    refreshHoleUI();
    refreshReadout();
  }

  /* ======================================================================
     6. Demo phrase (auto-play)
     ====================================================================== */
  function updateDemoButton() {
    const available = isDemoAvailable();
    const playing = state.demoPlaying;
    const blues = activeInstrument.id === 'blues';
    el.demoBtn.disabled = !available;
    el.demoBtn.classList.toggle('is-playing', playing);
    el.demoBtn.classList.toggle('is-unavailable', !available);
    el.demoBtn.setAttribute('aria-pressed', String(playing));
    el.demoBtnLabel.textContent = playing ? '停止示范' : '试听乐句';
    if (!available) {
      el.demoBtnSub.textContent = `需保留第 ${DEMO_LOW_HOLE}–${DEMO_HIGH_HOLE} 孔`;
      el.demoBtn.title = `示范乐句使用第 ${DEMO_LOW_HOLE}–${DEMO_HIGH_HOLE} 孔，请先放宽「保留孔位」范围`;
    } else {
      el.demoBtnSub.textContent = playing
        ? '正在演奏 · 点击可停止'
        : (blues ? '一段带压音的蓝调短句' : '一段带推杆滑音的示范');
      el.demoBtn.title = '';
    }
  }

  function stopDemo() {
    if (!state.demoPlaying) return;
    state.demoPlaying = false;
    demo.timers.forEach((id) => clearTimeout(id));
    demo.timers = [];
    releaseSourcesByPrefix('demo:');
    setSlideSource('demo', false);
    updateDemoButton();
  }

  function runDemoEvent(ev) {
    if (!state.demoPlaying) return;
    if (ev.type === 'slide') setSlideSource('demo', ev.value);
    else if (ev.type === 'on') pressNote(ev.id, ev.token);
    else if (ev.type === 'off') releaseNote(ev.id, ev.token);
    else if (ev.type === 'end') stopDemo();
  }

  async function startDemo() {
    if (!isDemoAvailable()) return;
    if (!state.audioReady) {
      try { await ensureStarted(); } catch (err) { return; }
    }
    panic();
    state.demoPlaying = true;
    updateDemoButton();
    DEMO_EVENTS.forEach((ev) => {
      const delay = Math.max(0, ev.t * 1000 + 30);
      demo.timers.push(setTimeout(() => runDemoEvent(ev), delay));
    });
  }

  /* ======================================================================
     7. Physical keyboard
     ====================================================================== */
  function getKeyAction(code) {
    const seen = KEY_ACTIONS.get(code);
    if (seen) return seen;
    if (SLIDE_CODES.has(code)) return { type: 'slide', code };
    return null;
  }

  function applyKeyDown(action, code) {
    if (state.demoPlaying) stopDemo();
    if (action.type === 'note') {
      pressNote(action.noteId, `kbd:${code}`);
    } else if (action.type === 'slide') {
      setSlideSource(`kbd:${code}`, true);
    }
  }

  function applyKeyUp(action, code) {
    if (action.type === 'note') {
      releaseNote(action.noteId, `kbd:${code}`);
    } else if (action.type === 'slide') {
      setSlideSource(`kbd:${code}`, false);
    }
  }

  function onKeyDown(e) {
    if (state.rangeEditing) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setRangeEditing(false);
      }
      return;
    }
    if (settingsOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSettings();
      }
      return;
    }
    if (e.key === 'Escape' && state.demoPlaying) {
      e.preventDefault();
      stopDemo();
      return;
    }
    const action = getKeyAction(e.code);
    if (!action) {
      if (e.key !== 'Control' && e.key !== 'Meta' && e.key !== 'Alt' && e.key !== 'Shift') resumeAudioOnGesture();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // 不拦截浏览器快捷键
    if (action.type === 'note' && !isHoleActive(action.hole)) {
      // 被「保留孔位」隐藏的孔位不发声，也不拦截按键默认行为
      if (e.key !== 'Control' && e.key !== 'Meta' && e.key !== 'Alt' && e.key !== 'Shift') resumeAudioOnGesture();
      return;
    }
    e.preventDefault();
    if (e.repeat) return;
    if (heldCodes.has(e.code)) return;
    heldCodes.add(e.code);
    resumeAudioOnGesture();

    if (!state.audioReady) {
      ensureStarted().then(() => {
        if (heldCodes.has(e.code)) applyKeyDown(action, e.code);
      }).catch(() => { heldCodes.delete(e.code); });
      return;
    }
    applyKeyDown(action, e.code);
  }

  function onKeyUp(e) {
    const action = getKeyAction(e.code);
    if (!action) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!heldCodes.has(e.code)) return;
    heldCodes.delete(e.code);
    if (state.audioReady) applyKeyUp(action, e.code);
  }

  function bindKeyboard() {
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
  }

  /* ======================================================================
     8. Pointer / touch input
     ====================================================================== */
  function clearTextSelection() {
    try {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) selection.removeAllRanges();
    } catch (err) { /* noop */ }
  }

  /* 按住音孔滑动时，手指（或鼠标）下面的音孔；不在音孔上时返回 null */
  function noteButtonAtPoint(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const hit = document.elementFromPoint(x, y);
    const btn = hit && hit.closest ? hit.closest('.note-btn') : null;
    return btn && el.holes.contains(btn) ? btn : null;
  }

  /* 相邻重复音（4/5 孔吹气 C5、8/9 孔吹气 C6）之间的窄缝也算作同一音的过渡区 */
  function duplicateGapButtonAtPoint(previousId, x, y) {
    const previousInfo = previousId ? NOTE_BY_ID.get(previousId) : null;
    if (!previousInfo || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const previousBtn = el.holes.querySelector(`.note-btn[data-note-id="${previousId}"]`);
    if (!previousBtn) return null;
    let partner = null;
    $$('.note-btn', el.holes).forEach((btn) => {
      const holeEl = btn.closest('.hole');
      if (btn === previousBtn || (holeEl && holeEl.hidden)) return;
      const info = NOTE_BY_ID.get(btn.dataset.noteId);
      if (info && info.midi === previousInfo.midi) partner = btn;
    });
    if (!partner) return null;
    const a = previousBtn.getBoundingClientRect();
    const b = partner.getBoundingClientRect();
    if (y < Math.min(a.top, b.top) || y > Math.max(a.bottom, b.bottom)) return null;
    const leftBtn = a.left <= b.left ? previousBtn : partner;
    const rightBtn = leftBtn === previousBtn ? partner : previousBtn;
    const leftRect = leftBtn === previousBtn ? a : b;
    const rightRect = rightBtn === previousBtn ? a : b;
    const gapStart = leftRect.right;
    const gapEnd = rightRect.left;
    if (gapStart > gapEnd || gapEnd - gapStart > 24) return null;
    if (x < gapStart || x > gapEnd) return null;
    return x < (gapStart + gapEnd) / 2 ? leftBtn : rightBtn;
  }

  /* 指针操作时不让音孔保留焦点圈；键盘 Tab 聚焦仍由 :focus-visible 正常显示 */
  function clearNoteFocus() {
    const active = document.activeElement;
    if (active && active.closest && active.closest('.note-btn')) active.blur();
  }

  /* 悬停高亮由 JS 跟随真实鼠标位置维护，不依赖可能粘滞的 CSS :hover */
  let hoveredNoteBtn = null;
  function setHoveredNoteBtn(btn) {
    if (hoveredNoteBtn === btn) return;
    if (hoveredNoteBtn) hoveredNoteBtn.classList.remove('is-hover');
    hoveredNoteBtn = btn || null;
    if (hoveredNoteBtn) hoveredNoteBtn.classList.add('is-hover');
  }

  function pointInHolesArea(x, y) {
    const rect = el.holes.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function updateHoverHighlight(e) {
    if (state.rangeEditing || e.pointerType !== 'mouse' || pointerNotes.size > 0) {
      setHoveredNoteBtn(null);
      return;
    }
    setHoveredNoteBtn(noteButtonAtPoint(e.clientX, e.clientY));
  }

  function onNotePointerDown(e) {
    if (state.rangeEditing) return;
    const btn = e.currentTarget;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    clearTextSelection();
    clearNoteFocus();
    setTimeout(clearNoteFocus, 0);
    setHoveredNoteBtn(null);
    if (!state.audioReady) { ensureStarted().catch(() => {}); if (!state.audioReady) return; }
    engine.resume();
    if (state.demoPlaying) stopDemo();
    const noteId = btn.dataset.noteId;

    if (state.latch) {
      const token = `latch:${noteId}`;
      const set = noteSources.get(noteId);
      if (set && set.has(token)) releaseNote(noteId, token);
      else pressNote(noteId, token);
      return;
    }

    const source = `ptr:${e.pointerId}`;
    const existing = pointerNotes.get(e.pointerId);
    if (existing) {
      if (existing.noteId) releaseNote(existing.noteId, existing.source, true);
      pointerNotes.delete(e.pointerId);
    }
    // 尽量把起始音孔捕获为指针捕获目标；部分浏览器在按住鼠标移动时会提前释放捕获，
    // 所以滑动换音与松手收音只依赖 window 上的 pointermove / pointerup / pointercancel
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 某些浏览器不支持多点捕获 */ }
    pointerNotes.set(e.pointerId, { noteId, source, btn, captureBtn: btn, shake: createShakeTrack(e) });
    pressNote(noteId, source);
  }

  /* 按住不放并滑动：实时命中手指下方的音孔，松开旧音并奏响新音（同孔上下滑动即切换吹 / 吸） */
  function onNotePointerMove(e) {
    const entry = pointerNotes.get(e.pointerId);
    if (!entry) return;
    // 先记录触屏抖动，再处理滑动换音；同一音孔内的小幅来回移动不会触发换音
    trackShakeMove(entry, e);
    clearNoteFocus();
    let btn = noteButtonAtPoint(e.clientX, e.clientY);
    if (!btn && entry.noteId) btn = duplicateGapButtonAtPoint(entry.noteId, e.clientX, e.clientY);
    const noteId = btn ? btn.dataset.noteId : null;
    if (noteId === entry.noteId) return;
    if (!btn && entry.noteId) {
      // 滑过相邻音孔之间、上下吹/吸按钮之间的孔口或缝隙时，保持上一个音不断；
      // 只有离开整个音孔网格（琴体外、铭牌等）才收音
      if (pointInHolesArea(e.clientX, e.clientY)) return;
    }
    resetShakeTrack(entry, e.clientX, e.clientY);

    const previousId = entry.noteId;
    const info = noteId ? NOTE_BY_ID.get(noteId) : null;
    const previousInfo = previousId ? NOTE_BY_ID.get(previousId) : null;
    if (info && isHoleActive(info.hole) && previousInfo && previousInfo.midi === info.midi) {
      // 相邻孔位实际是同一个音（如 4 孔吹气与 5 孔吹气都是 C5）：不重新起音，
      // 只把指针来源和正在响的声部迁移到新孔位，滑动过程中声音保持连续
      const prevSet = noteSources.get(previousId);
      if (prevSet && prevSet.size === 1 && prevSet.has(entry.source) && engine.moveVoice(previousId, noteId)) {
        prevSet.delete(entry.source);
        noteSources.delete(previousId);
        noteSources.set(noteId, new Set([entry.source]));
        entry.noteId = noteId;
        entry.btn = btn;
        refreshHoleUI();
        refreshReadout();
        return;
      }
    }

    entry.noteId = null;
    entry.btn = null;
    // 换音时用很短的淡出，避免滑音过程中上一个音拖尾太久
    if (previousId) releaseNote(previousId, entry.source, true);
    if (!noteId) return;

    if (!info || !isHoleActive(info.hole)) return;
    entry.noteId = noteId;
    entry.btn = btn;
    pressNote(noteId, entry.source);
  }

  function onNotePointerEnd(e) {
    const entry = pointerNotes.get(e.pointerId);
    if (!entry) return;
    pointerNotes.delete(e.pointerId);
    syncShakeOutput();
    clearNoteFocus();
    if (entry.noteId) releaseNote(entry.noteId, entry.source);
    try {
      if (entry.captureBtn && entry.captureBtn.hasPointerCapture(e.pointerId)) entry.captureBtn.releasePointerCapture(e.pointerId);
    } catch (err) { /* noop */ }
  }

  function onSlidePointerDown(e) {
    if (state.rangeEditing) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    clearTextSelection();
    if (!state.audioReady) { ensureStarted().catch(() => {}); if (!state.audioReady) return; }
    engine.resume();
    if (state.demoPlaying) stopDemo();
    try { el.slideBtn.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    slidePointerIds.add(e.pointerId);
    setSlideSource(`ptr-slide:${e.pointerId}`, true);
  }

  function onSlidePointerEnd(e) {
    if (!slidePointerIds.has(e.pointerId)) return;
    slidePointerIds.delete(e.pointerId);
    setSlideSource(`ptr-slide:${e.pointerId}`, false);
    try {
      if (el.slideBtn.hasPointerCapture(e.pointerId)) el.slideBtn.releasePointerCapture(e.pointerId);
    } catch (err) { /* noop */ }
  }

  function bindInteractionGuards() {
    // 长按或拖动演奏时不让浏览器选中文字 / 拖拽文本
    document.addEventListener('selectstart', (e) => {
      const target = e.target;
      if (target && target.closest && target.closest('input, textarea, [contenteditable="true"]')) return;
      e.preventDefault();
    });
    document.addEventListener('dragstart', (e) => e.preventDefault());
    const stage = document.querySelector('.stage-card');
    if (stage) stage.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /* 音孔按钮会在切换乐器时重建，每次重建后重新绑定 pointerdown */
  function bindNoteButtons() {
    $$('.note-btn', el.holes).forEach((btn) => {
      btn.addEventListener('pointerdown', onNotePointerDown);
      // 不监听 lostpointercapture：部分浏览器在按住鼠标移动时会提前释放捕获，
      // 之后的 pointermove / pointerup 仍会冒泡到 window，滑动跟踪与松手收音统一交给 window 兜底
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  function bindPointer() {
    // pointermove / pointerup / pointercancel 统一在 window 上处理（命中用坐标计算）
    window.addEventListener('pointermove', (e) => {
      onNotePointerMove(e);
      updateHoverHighlight(e);
    }, { passive: true });
    window.addEventListener('pointerup', onNotePointerEnd);
    window.addEventListener('pointercancel', onNotePointerEnd);
    window.addEventListener('blur', () => { setHoveredNoteBtn(null); clearNoteFocus(); });
    document.addEventListener('pointerleave', () => setHoveredNoteBtn(null));

    el.slideBtn.addEventListener('pointerdown', onSlidePointerDown);
    el.slideBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerup', onSlidePointerEnd);
    window.addEventListener('pointercancel', onSlidePointerEnd);
  }

  /* ======================================================================
     9. Controls: sliders, latch, demo, notation, fullscreen
     ====================================================================== */
  function syncSlider(slider) {
    const value = Number(slider.input.value);
    slider.out.textContent = String(value);
    slider.input.style.setProperty('--pct', `${value}%`);
  }

  function applyEngineSettings() {
    engine.setVolume(Number(el.sliders.volume.input.value) / 100);
    engine.setBrightness(Number(el.sliders.brightness.input.value) / 100);
    engine.setReverb(Number(el.sliders.reverb.input.value) / 100);
    engine.setVibrato(Number(el.sliders.vibrato.input.value) / 100);
  }

  let settingsOpen = false;
  let settingsReturnFocus = null;

  function openSettings() {
    if (settingsOpen) return;
    setRangeEditing(false);
    settingsReturnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    settingsOpen = true;
    if (el.settingsOverlay) el.settingsOverlay.hidden = false;
    document.body.classList.add('settings-open');
    if (el.settingsBtn) el.settingsBtn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      resizeScope();
      if (el.settingsClose) el.settingsClose.focus({ preventScroll: true });
    });
  }

  function closeSettings(options = {}) {
    if (!settingsOpen) return;
    settingsOpen = false;
    if (el.settingsOverlay) el.settingsOverlay.hidden = true;
    document.body.classList.remove('settings-open');
    if (el.settingsBtn) el.settingsBtn.setAttribute('aria-expanded', 'false');
    const restore = options.restoreFocus !== false ? settingsReturnFocus : null;
    settingsReturnFocus = null;
    if (restore && typeof restore.focus === 'function' && !restore.hidden) {
      try { restore.focus({ preventScroll: true }); } catch (err) { restore.focus(); }
    }
  }

  function bindSettings() {
    if (!el.settingsBtn || !el.settingsOverlay) return;
    el.settingsBtn.addEventListener('click', (event) => {
      if (settingsOpen) closeSettings({ restoreFocus: false });
      else openSettings();
      if (event.detail > 0) el.settingsBtn.blur();
    });
    if (el.settingsClose) {
      el.settingsClose.addEventListener('click', (event) => {
        closeSettings({ restoreFocus: false });
        if (event.detail > 0) el.settingsClose.blur();
      });
    }
    if (el.settingsBackdrop) {
      el.settingsBackdrop.addEventListener('click', () => closeSettings({ restoreFocus: false }));
    }
    window.addEventListener('keydown', (e) => {
      if (!settingsOpen || e.key !== 'Tab') return;
      const focusables = $$('button:not([disabled]):not([hidden]), input:not([disabled]), a[href]', el.settingsPanel)
        .filter((node) => node.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !el.settingsPanel.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !el.settingsPanel.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  function bindControls() {
    const setters = {
      volume: (v) => engine.setVolume(v),
      brightness: (v) => engine.setBrightness(v),
      reverb: (v) => engine.setReverb(v),
      vibrato: (v) => engine.setVibrato(v),
    };
    Object.keys(el.sliders).forEach((key) => {
      const slider = el.sliders[key];
      syncSlider(slider);
      slider.input.addEventListener('input', () => {
        syncSlider(slider);
        setters[key](Number(slider.input.value) / 100);
      });
    });

    el.latchToggle.addEventListener('click', (event) => {
      state.latch = !state.latch;
      el.latchToggle.setAttribute('aria-checked', String(state.latch));
      if (!state.latch) releaseSourcesByPrefix('latch:');
      if (event.detail > 0) el.latchToggle.blur();
    });

    el.demoBtn.addEventListener('click', (event) => {
      if (event.detail > 0) el.demoBtn.blur();
      if (state.demoPlaying) stopDemo();
      else startDemo();
    });

    updateFullscreenButton();
    document.addEventListener('fullscreenchange', updateFullscreenButton);
  }

  function bindRangeControls() {
    if (el.editRangeBtn) {
      el.editRangeBtn.addEventListener('click', (event) => {
        if (event.detail > 0) el.editRangeBtn.blur();
        setRangeEditing(true);
      });
    }
    if (el.rangeEditDone) {
      el.rangeEditDone.addEventListener('click', (event) => {
        if (event.detail > 0) el.rangeEditDone.blur();
        setRangeEditing(false);
      });
    }
    const resetRange = (event) => {
      setHoleRange(HOLE_MIN, HOLE_MAX);
      if (event && event.currentTarget && event.detail > 0) event.currentTarget.blur();
    };
    if (el.rangeReset) el.rangeReset.addEventListener('click', resetRange);
    if (el.rangeEditReset) el.rangeEditReset.addEventListener('click', resetRange);
    if (el.rangeEditOpen) {
      el.rangeEditOpen.addEventListener('click', (event) => {
        if (event.detail > 0) el.rangeEditOpen.blur();
        closeSettings({ restoreFocus: false });
        setRangeEditing(true);
      });
    }

    // 直接在演奏台琴面上编辑保留孔位：点按开关，按住左右拖动框选一段
    if (el.harmonica && el.holes) {
      const findHoleEl = (target) => {
        const holeEl = target && target.closest ? target.closest('.hole') : null;
        return holeEl && el.holes.contains(holeEl) ? holeEl : null;
      };
      let drag = null;

      const syncDragAtPoint = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const holeEl = findHoleEl(document.elementFromPoint(event.clientX, event.clientY));
        if (!holeEl) return;
        const hole = Number(holeEl.dataset.hole);
        if (!Number.isFinite(hole)) return;
        if (!drag.moved && hole !== drag.anchor) drag.moved = true;
        drag.current = hole;
        if (!drag.moved) return;
        setHoleRange(Math.min(drag.anchor, hole), Math.max(drag.anchor, hole));
      };

      const finishRangeDrag = (event, cancelled) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (!cancelled) syncDragAtPoint(event);
        const finished = drag;
        drag = null;
        try {
          if (el.holes.hasPointerCapture(event.pointerId)) el.holes.releasePointerCapture(event.pointerId);
        } catch (err) { /* noop */ }
        if (cancelled) {
          if (finished.moved) applyKeptHoles(finished.before);
          return;
        }
        if (!finished.moved) toggleKeptHole(finished.anchor);
      };

      el.holes.addEventListener('pointerdown', (event) => {
        if (!state.rangeEditing) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (drag) return;
        const holeEl = findHoleEl(event.target);
        if (!holeEl) return;
        const hole = Number(holeEl.dataset.hole);
        if (!Number.isFinite(hole)) return;
        drag = {
          pointerId: event.pointerId,
          anchor: hole,
          current: hole,
          moved: false,
          before: new Set(state.range),
        };
        clearTextSelection();
        clearNoteFocus();
        try { el.holes.setPointerCapture(event.pointerId); } catch (err) { /* noop */ }
        event.preventDefault();
      });

      window.addEventListener('pointermove', syncDragAtPoint, { passive: true });
      window.addEventListener('pointerup', (event) => finishRangeDrag(event, false));
      window.addEventListener('pointercancel', (event) => finishRangeDrag(event, true));

      // 键盘 Enter / 空格与读屏触发 click（detail 为 0）；指针点击已在 pointerup 处理
      el.holes.addEventListener('click', (event) => {
        if (!state.rangeEditing || event.detail !== 0) return;
        const holeEl = findHoleEl(event.target);
        if (!holeEl) return;
        event.preventDefault();
        toggleKeptHole(Number(holeEl.dataset.hole));
      });
    }
  }

  function updateFullscreenButton() {
    const active = Boolean(document.fullscreenElement);
    el.fullscreenBtn.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
    el.fullscreenBtn.title = active ? '退出全屏' : '全屏演奏';
  }

  function bindUtilityButtons() {
    el.fullscreenBtn.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      } catch (err) { /* 用户取消或浏览器限制 */ }
      if (el.fullscreenBtn) el.fullscreenBtn.blur();
    });

    $$('.notation-btn').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        setNotation(btn.dataset.notation);
        if (event.detail > 0) btn.blur();
      });
    });

    $$('.instrument-btn').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        setInstrument(btn.dataset.instrument);
        if (event.detail > 0) btn.blur();
      });
    });
  }

  function updateEngineBadge(stateName) {
    if (stateName === 'running') setEngineBadge('音频引擎已就绪', 'live');
    else if (stateName === 'interrupted') setEngineBadge('点按页面恢复声音', 'idle');
    else if (stateName === 'closed') setEngineBadge('音频已关闭', 'error');
    else setEngineBadge('点按或按键开启', 'idle');
  }

  /* 不设启动页 / 启动按钮：进页面就搭好音频图；若浏览器挂起上下文，第一次手势自动恢复 */
  function ensureStarted() {
    if (state.audioReady) { engine.resume(); return Promise.resolve(); }
    try {
      engine.setup();
      engine.onStateChange = updateEngineBadge;
      applyEngineSettings();
      state.audioReady = true;
      updateEngineBadge(engine.ctx ? engine.ctx.state : 'suspended');
      engine.resume();
      return Promise.resolve();
    } catch (err) {
      state.audioReady = false;
      setEngineBadge('音频不可用', 'error');
      return Promise.reject(err);
    }
  }

  function resumeAudioOnGesture() {
    if (!state.audioReady) { ensureStarted().catch(() => {}); return; }
    engine.resume();
  }

  function bindAudioUnlock() {
    const unlock = () => { resumeAudioOnGesture(); };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
  }

  /* ======================================================================
     10. Window-level safety: never leave a note ringing
     ====================================================================== */
  function bindWindowEvents() {
    window.addEventListener('blur', () => { panic(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) panic();
    });
    window.addEventListener('resize', () => {
      refreshReadout();
      resizeScope();
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { refreshReadout(); resizeScope(); }, 180);
    });
  }

  function setEngineBadge(text, mode) {
    el.engineStatus.textContent = text;
    el.enginePill.classList.toggle('is-live', mode === 'live');
    el.enginePill.classList.toggle('is-error', mode === 'error');
    el.enginePill.setAttribute('aria-label', `音频引擎：${text}`);
    el.enginePill.title = `音频引擎：${text}`;
  }

  /* ======================================================================
     11. Oscilloscope canvas (idle breathing line + live waveform)
     ====================================================================== */
  const scope = {
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    data: new Uint8Array(2048),
    gradient: null,
    gradientW: 0,
    raf: 0,
    observer: null,
    io: null,
    visible: true,
    lastDraw: 0,
    reduceMotion: false,
  };

  function resizeScope() {
    const canvas = el.scope;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(60, Math.round(rect.width));
    const h = Math.max(12, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(w * dpr);
    const pixelH = Math.round(h * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    scope.w = w;
    scope.h = h;
    scope.dpr = dpr;
    scope.ctx = canvas.getContext('2d');
  }

  function drawScope(ts) {
    scope.raf = requestAnimationFrame(drawScope);
    const time = ts || 0;
    if (!scope.visible) return;
    // 每 28ms 最多绘制一帧（60Hz 下约 30fps），够用且把主线程留给按键与音频
    if (time - scope.lastDraw < 28) return;
    scope.lastDraw = time;

    const ctx = scope.ctx;
    if (!ctx || !scope.w || !scope.h) return;
    const w = scope.w;
    const h = scope.h;

    ctx.setTransform(scope.dpr, 0, 0, scope.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 淡网格：中线与四分线
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.045)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2 + 0.5);
    ctx.lineTo(w, h / 2 + 0.5);
    ctx.stroke();
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,.035)';
    ctx.beginPath();
    ctx.moveTo(w / 4 + 0.5, 0);
    ctx.lineTo(w / 4 + 0.5, h);
    ctx.moveTo((w * 3) / 4 + 0.5, 0);
    ctx.lineTo((w * 3) / 4 + 0.5, h);
    ctx.stroke();
    ctx.restore();

    let live = false;
    const analyser = state.audioReady ? engine.analyser : null;
    if (analyser) {
      if (scope.data.length !== analyser.fftSize) scope.data = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(scope.data);
      let deviation = 0;
      for (let i = 0; i < scope.data.length; i += 8) {
        deviation = Math.max(deviation, Math.abs(scope.data[i] - 128));
      }
      live = deviation > 2;
    }

    if (!scope.gradient || scope.gradientW !== w) {
      const gradient = ctx.createLinearGradient(0, 0, w, 0);
      gradient.addColorStop(0, '#ffb454');
      gradient.addColorStop(0.52, '#ffe2b1');
      gradient.addColorStop(1, '#5fe3d0');
      scope.gradient = gradient;
      scope.gradientW = w;
    }

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (live) {
      const n = scope.data.length;
      const points = Math.max(64, Math.min(220, Math.round(w / 2)));
      const step = Math.max(1, Math.floor(n / points));
      let first = true;
      let lastX = 0;
      let lastY = h / 2;
      for (let i = 0; i < n; i += step) {
        const x = (i / (n - 1)) * w;
        const v = (scope.data[i] - 128) / 128;
        const y = h / 2 + clamp(v * h * 0.74, -h * 0.46, h * 0.46);
        if (first) { ctx.moveTo(x, y); first = false; } else { ctx.lineTo(x, y); }
        lastX = x;
        lastY = y;
      }
      if (lastX < w) ctx.lineTo(w, lastY);
      // 用两层描边模拟辉光，避免每帧 shadowBlur 带来的高额绘制开销
      ctx.strokeStyle = scope.gradient;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const amp = Math.min(2.6, h * 0.055);
      const idleTime = scope.reduceMotion ? 0 : time;
      for (let x = 0; x <= w; x += 4) {
        const p = x / w;
        const envelope = Math.pow(Math.sin(Math.PI * p), 0.8);
        const y = h / 2
          + Math.sin(p * 9.5 + idleTime * 0.0015) * amp * envelope
          + Math.sin(p * 24 - idleTime * 0.0011) * amp * 0.32 * envelope;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(255, 180, 84, .38)';
      ctx.globalAlpha = 0.12;
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  function startScope() {
    resizeScope();
    if (typeof ResizeObserver !== 'undefined') {
      scope.observer = new ResizeObserver(resizeScope);
      scope.observer.observe(el.scope);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      scope.io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => { scope.visible = entry.isIntersecting; });
      }, { rootMargin: '120px' });
      scope.io.observe(el.scope);
    }
    scope.reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    scope.raf = requestAnimationFrame(drawScope);
  }

  /* ======================================================================
     12. Boot
     ====================================================================== */
  function init() {
    engine.setInstrument(state.instrument);
    buildHarmonica();
    bindRangeControls();
    bindInteractionGuards();
    bindAudioUnlock();
    bindPointer();
    bindKeyboard();
    bindControls();
    bindSettings();
    bindUtilityButtons();
    bindWindowEvents();
    el.demoBtn.setAttribute('aria-pressed', 'false');
    syncNotationUI();
    syncInstrumentUI();
    syncRangeUI();
    refreshSlideUI();
    refreshHoleUI();
    refreshReadout();
    startScope();
    ensureStarted().catch(() => {});
  }

  init();
})();

// SlatePlayer: writes a lesson onto the dark Math Notes slate and narrates it with the phone's own
// speech engine. A frame (the problem, a step, the answer) is made of beats: one heading or one board
// line, written while its own sentence is spoken, the way a teacher talks while the chalk moves.
const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', te: 'te-IN', ta: 'ta-IN' };
const INK = { amber: '#FFB800', white: '#F6F7F9', label: 'rgba(255,255,255,.45)', rule: 'rgba(255,255,255,.07)', aura: '#FFF9E6' };
const GLOW = { [INK.amber]: ['rgba(255,184,0,.28)', 14], [INK.white]: ['rgba(246,247,249,.12)', 10] };
const SCRIPT = '"Kalam", "Noto Sans Telugu", "Noto Sans Devanagari", "Kavivanar", "Noto Sans Tamil", cursive, sans-serif';
const CHROME = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
const CHAR_MS = 32;     // fastest writing speed
const SLOW_CHAR_MS = 95; // slowest: writing stretches towards the length of the spoken sentence
const SPEECH_RATE = 0.9; // a little slower than default, for a classroom pace
const BEAT_PAUSE = 550;  // breath after each line
const STEP_PAUSE = 1100; // longer pause before the next step
const BOX_MS = 340;     // four strokes around the final answer

export class SlatePlayer {
  constructor(canvas, { onStep = () => {}, onCaption = () => {}, onEnd = () => {}, onState = () => {} } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = { onStep, onCaption, onEnd, onState };
    this.frames = [];
    this.index = 0;
    this.beat = 0;          // which beat of the current frame is being written
    this.chars = 0;         // characters of the current beat written so far
    this.box = 0;           // 0..1 progress of the answer box
    this.scroll = 0;
    this.playing = false;
    this.voice = true;
    this.speed = 1;
    this.lang = 'en';
    this.token = 0;         // invalidates callbacks from earlier frames
    this.raf = 0;
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.tick = this.tick.bind(this);
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.fonts?.ready.then(() => { this.layout(); this.draw(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing) this.pause(); });
  }

  get speechAvailable() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; }
  get atEnd() { return this.index === this.frames.length - 1 && this.frameDone; }

  load(scene, lang = 'en', { label = 'Your problem' } = {}) {
    this.stopSpeech();
    this.lang = lang;
    this.frames = [];
    if (scene.question) {
      this.frames.push({ kind: 'intro', label, beats: [{ lines: [scene.question], say: scene.intro_say || '', caption: scene.intro_say || scene.question }] });
    }
    for (const st of scene.steps) {
      this.frames.push({
        kind: 'step',
        beats: [
          { heading: st.heading, say: st.say || '' },
          ...st.lines.map((l) => (typeof l === 'string' ? { lines: [l], say: '' } : { lines: [l.write], say: l.say || '' })),
        ],
      });
    }
    if (scene.final_answer) {
      this.frames.push({ kind: 'answer', beats: [{ lines: [scene.final_answer], say: scene.outro_say || '', caption: scene.outro_say || scene.final_answer }] });
    }
    this.index = 0; this.beat = 0; this.chars = 0; this.box = 0; this.scroll = 0; this.frameDone = false;
    this.resize();
  }

  play() {
    if (!this.frames.length) return;
    this.playing = true;
    this.cb.onState(true);
    if (this.atEnd) this.startFrame(0);
    else this.startBeat();            // resume from the line that was being written
  }

  pause() {
    this.playing = false;
    this.token++;
    this.stopSpeech();
    cancelAnimationFrame(this.raf);
    this.cb.onState(false);
    this.draw(true);
  }

  restart() { this.playing = true; this.cb.onState(true); this.startFrame(0); }
  seek(i) { this.playing = true; this.cb.onState(true); this.startFrame(Math.max(0, Math.min(this.frames.length - 1, i))); }
  setVoice(on) { this.voice = on; if (!on) this.stopSpeech(); }

  startFrame(i) {
    this.index = i;
    this.beat = 0;
    this.frameDone = false;
    this.cb.onStep(i, this.frames.length);
    this.startBeat();
  }

  startBeat() {
    const token = ++this.token;
    const frame = this.frames[this.index];
    const beat = frame.beats[this.beat];
    const lastBeat = this.beat === frame.beats.length - 1;
    this.chars = 0; this.box = 0;
    this.total = frame.rows.reduce((n, r) => n + (r.beat === this.beat && !r.instant ? r.text.length : 0), 0);
    this.started = performance.now();
    // Silent reading time for the sentence; also the target the writing is stretched towards.
    const readMs = beat.say ? Math.max(1500, beat.say.length * 62) : 0;
    const writeMs = Math.min(Math.max(this.total * CHAR_MS, readMs * 0.75), this.total * SLOW_CHAR_MS);
    this.writeMs = this.reduced ? 0 : writeMs / this.speed;
    this.boxMs = frame.kind === 'answer' && lastBeat && !this.reduced ? BOX_MS / this.speed : 0;
    this.holdMs = (lastBeat ? STEP_PAUSE : BEAT_PAUSE) / this.speed;
    this.speechDone = false;
    this.cb.onCaption(beat.say || beat.caption || '');
    this.stopSpeech();

    const done = () => { if (token === this.token) this.speechDone = true; };
    const silent = readMs / this.speed;
    if (this.voice && this.speechAvailable && beat.say) {
      const u = new SpeechSynthesisUtterance(beat.say);
      u.lang = SPEECH_LANG[this.lang] || 'en-IN';
      const voice = pickVoice(u.lang);
      if (voice) u.voice = voice;
      u.rate = Math.min(2, SPEECH_RATE * this.speed);
      u.onend = done;
      u.onerror = () => setTimeout(done, silent);   // no voice pack, or narration switched off
      speechSynthesis.speak(u);
      setTimeout(done, silent * 2.5 + 6000);        // some Android builds never fire onend
    } else {
      setTimeout(done, silent);
    }
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  tick(now) {
    if (!this.playing) return;
    const frame = this.frames[this.index];
    const elapsed = now - this.started;
    this.chars = this.writeMs ? Math.min(this.total, Math.floor((elapsed / this.writeMs) * this.total)) : this.total;
    this.box = this.boxMs ? Math.max(0, Math.min(1, (elapsed - this.writeMs) / this.boxMs)) : (this.chars >= this.total ? 1 : 0);
    this.draw(false);
    const written = elapsed >= this.writeMs + this.boxMs;
    if (written && this.speechDone && elapsed >= this.writeMs + this.boxMs + this.holdMs) {
      if (this.beat < frame.beats.length - 1) { this.beat++; this.startBeat(); return; }
      this.frameDone = true;
      if (this.index < this.frames.length - 1) { this.startFrame(this.index + 1); return; }
      this.playing = false;
      this.draw(true);
      this.cb.onState(false);
      this.cb.onEnd();
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  }

  stopSpeech() { if (this.speechAvailable) speechSynthesis.cancel(); }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.w = rect.width; this.h = rect.height; this.dpr = dpr;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.layout();
    this.draw(true);
  }

  // Measure every frame once: each row gets a font, a colour and a position in lesson space.
  layout() {
    const { ctx, w } = this;
    if (!w) return;
    this.pad = w >= 520 ? 32 : 24;
    const maxWidth = Math.min(w - this.pad * 2, 640);
    let y = 20;
    for (const frame of this.frames) {
      frame.rows = [];
      frame.top = y;
      const add = (text, font, color, lead, x = 0, extra = {}) => {
        ctx.font = font;
        ctx.letterSpacing = extra.spacing || '0px';
        for (const part of wrap(ctx, text, maxWidth - x)) { y += lead; frame.rows.push({ text: part, font, color, x, y, width: ctx.measureText(part).width, ...extra }); }
        ctx.letterSpacing = '0px';
      };
      if (frame.kind === 'intro') {
        add(frame.label.toUpperCase(), `600 10.5px ${CHROME}`, INK.label, 14, 0, { instant: true, spacing: '1px', beat: 0 });
        y += 2;
        for (const line of frame.beats[0].lines) add(line, `700 22px ${SCRIPT}`, INK.white, 30, 0, { beat: 0 });
        y += 16;
        frame.ruleY = y;
      } else if (frame.kind === 'step') {
        y += 20;
        frame.beats.forEach((beat, bi) => {
          if (beat.heading !== undefined) { add(beat.heading, `700 19.5px ${SCRIPT}`, INK.amber, 27, 0, { beat: bi }); y += 4; }
          for (const line of beat.lines || []) add(line, `400 21px ${SCRIPT}`, INK.white, 34, 14, { spacing: '0.5px', beat: bi });
        });
      } else {
        y += 28;
        const top = y;
        y += 12;
        for (const line of frame.beats[0].lines) add(line, `700 24px ${SCRIPT}`, INK.white, 36, 24, { spacing: '0.5px', beat: 0 });
        y += 20;
        frame.boxRect = { x: 0, y: top, w: Math.min(maxWidth, Math.max(...frame.rows.map((r) => r.width)) + 48), h: y - top };
        y += 16;
      }
      frame.bottom = y;
    }
  }

  draw(settle) {
    const { ctx, w, h, dpr } = this;
    if (!w) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);                      // the slate's own background shows through
    const current = this.frames[this.index];
    if (!current?.rows) return;

    // Find where the pen is, then keep it in view.
    let penY = current.top + 30;
    let budget = this.chars;
    for (const row of current.rows) {
      if (this.frameDone || row.instant || row.beat < this.beat) { penY = row.y; continue; }
      if (row.beat > this.beat || budget <= 0) break;
      penY = row.y; budget -= row.text.length;
    }
    if (current.kind === 'answer' && (this.box > 0 || this.frameDone)) penY = current.boxRect.y + current.boxRect.h;
    const target = Math.max(0, penY + 56 - h);
    this.scroll = settle || this.reduced ? target : this.scroll + (target - this.scroll) * 0.22;
    ctx.translate(this.pad, -this.scroll);
    ctx.textBaseline = 'alphabetic';

    let pen = null;
    this.frames.forEach((frame, fi) => {
      if (fi > this.index) return;
      const complete = fi < this.index || this.frameDone;
      let left = this.chars;
      for (const row of frame.rows) {
        const whole = complete || row.instant || row.beat < this.beat;
        if (!whole && (row.beat > this.beat || left <= 0)) break;
        const shown = whole || left >= row.text.length ? row.text : row.text.slice(0, left);
        if (!whole) left -= row.text.length;
        ctx.font = row.font;
        ctx.letterSpacing = row.spacing || '0px';
        ctx.fillStyle = row.color;
        const glow = GLOW[row.color];
        ctx.shadowColor = glow ? glow[0] : 'transparent';
        ctx.shadowBlur = glow ? glow[1] : 0;
        ctx.fillText(shown, row.x, row.y);
        if (!whole && left < 0) pen = { x: row.x + ctx.measureText(shown).width, y: row.y };
      }
      ctx.shadowBlur = 0; ctx.letterSpacing = '0px';
      if (frame.kind === 'intro' && (complete || this.beat > 0 || this.chars >= this.total)) {
        ctx.fillStyle = INK.rule;
        ctx.fillRect(0, frame.ruleY, Math.min(w - this.pad * 2, 640), 1);
      }
      if (frame.kind === 'answer') {
        const p = complete ? 1 : this.box;
        if (p > 0) strokeBox(ctx, frame.boxRect, p);
      }
    });

    // Pencil contact aura: a warm dot leading the character being written.
    if (pen && this.playing) {
      const pulse = 0.84 + 0.4 * Math.abs(Math.sin(performance.now() / 270));
      ctx.shadowColor = 'rgba(255,184,0,.92)'; ctx.shadowBlur = 13; ctx.fillStyle = INK.aura;
      ctx.beginPath(); ctx.arc(pen.x + 7, pen.y - 7, 4 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}

// Prefer the most natural-sounding installed voice for the language; phones often ship a robotic default.
function pickVoice(lang) {
  const two = lang.slice(0, 2).toLowerCase();
  const voices = speechSynthesis.getVoices().filter((v) => v.lang?.replace('_', '-').toLowerCase().startsWith(two));
  if (!voices.length) return null;
  const score = (v) => (/natural|neural|enhanced|premium|wavenet/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0)
    + (v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase() ? 1 : 0) + (/compact|espeak/i.test(v.name) ? -3 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0];
}

// Four sequential hand-set strokes: top, right, bottom, left. Each is a shallow curve, not a ruled line.
function strokeBox(ctx, { x, y, w, h }, progress) {
  const sides = [
    [x + 4, y + 7, x + w / 2, y + 3, x + w - 4, y + 6],
    [x + w - 5, y + 5, x + w - 3, y + h / 2, x + w - 6, y + h - 6],
    [x + w - 5, y + h - 7, x + w / 2, y + h - 3, x + 5, y + h - 6],
    [x + 6, y + h - 6, x + 4, y + h / 2, x + 6, y + 5],
  ];
  ctx.strokeStyle = INK.amber; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255,184,0,.45)'; ctx.shadowBlur = 10;
  sides.forEach(([x1, y1, cx, cy, x2, y2], i) => {
    const p = Math.max(0, Math.min(1, progress * 4 - i));
    if (!p) return;
    ctx.beginPath(); ctx.moveTo(x1, y1);
    for (let t = 0.05; t <= p + 1e-6; t += 0.05) {
      const u = 1 - t;
      ctx.lineTo(u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2);
    }
    ctx.stroke();
  });
  ctx.shadowBlur = 0;
}

function wrap(ctx, text, maxWidth) {
  const whole = String(text || '').trim();
  if (!whole) return [];
  if (ctx.measureText(whole).width <= maxWidth) return [whole];   // keep hand-set spacing, e.g. matrix rows
  const out = [];
  let line = '';
  for (const word of whole.split(/\s+/)) {
    const trial = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(trial).width > maxWidth) { out.push(line); line = word; }
    else line = trial;
  }
  if (line) out.push(line);
  return out;
}

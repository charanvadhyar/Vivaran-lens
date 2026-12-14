// SlatePlayer: writes a lesson onto the dark Math Notes slate, frame after frame, and narrates it
// with the phone's own speech engine. Frames append vertically; the view follows the writing.
const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', te: 'te-IN', ta: 'ta-IN' };
const INK = { amber: '#FFB800', white: '#F6F7F9', aura: '#FFE3A1', top: '#15171C', bottom: '#0D0E12' };
const FONT = '"Kalam", "Noto Sans Telugu", "Noto Sans Devanagari", "Noto Sans Tamil", cursive, sans-serif';
const CHAR_MS = 32;     // writing speed
const BOX_MS = 340;     // four strokes around the final answer
const SIZE = 22, LEAD = 34;

export class SlatePlayer {
  constructor(canvas, { onStep = () => {}, onCaption = () => {}, onEnd = () => {}, onState = () => {} } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = { onStep, onCaption, onEnd, onState };
    this.frames = [];
    this.index = 0;
    this.chars = 0;         // characters of the current frame written so far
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

  load(scene, lang = 'en') {
    this.stopSpeech();
    this.lang = lang;
    this.frames = [];
    if (scene.question) this.frames.push({ kind: 'intro', heading: '', lines: [scene.question], narration: '' });
    for (const s of scene.steps) this.frames.push({ kind: 'step', heading: s.heading, lines: s.lines, narration: s.narration });
    if (scene.final_answer) this.frames.push({ kind: 'answer', heading: '', lines: [scene.final_answer], narration: '' });
    this.index = 0; this.chars = 0; this.box = 0; this.scroll = 0; this.frameDone = false;
    this.resize();
  }

  play() {
    if (!this.frames.length) return;
    this.playing = true;
    this.cb.onState(true);
    this.startFrame(this.atEnd ? 0 : this.index);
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

  startFrame(i) {
    const token = ++this.token;
    this.index = i;
    const frame = this.frames[i];
    this.chars = 0; this.box = 0; this.frameDone = false;
    this.total = frame.rows.reduce((n, r) => n + r.text.length, 0);
    this.started = performance.now();
    this.writeMs = this.reduced ? 0 : (this.total * CHAR_MS) / this.speed;
    this.boxMs = frame.kind === 'answer' && !this.reduced ? BOX_MS / this.speed : 0;
    this.holdMs = (frame.kind === 'step' ? 500 : 1100) / this.speed;
    this.speechDone = false;
    this.cb.onStep(i, this.frames.length);
    this.cb.onCaption(frame.narration);
    this.stopSpeech();

    const done = () => { if (token === this.token) this.speechDone = true; };
    // With no voice, hold each step for a silent reading time instead.
    const readMs = frame.narration ? Math.max(1600, frame.narration.length * 58) / this.speed : 0;
    if (this.voice && this.speechAvailable && frame.narration) {
      const u = new SpeechSynthesisUtterance(frame.narration);
      u.lang = SPEECH_LANG[this.lang] || 'en-IN';
      const match = speechSynthesis.getVoices().find((v) => v.lang?.replace('_', '-').toLowerCase().startsWith(u.lang.slice(0, 2)));
      if (match) u.voice = match;
      u.rate = Math.min(2, this.speed);
      u.onend = done;
      u.onerror = () => setTimeout(done, readMs);   // no voice pack for this language
      speechSynthesis.speak(u);
      setTimeout(done, readMs * 2 + 5000);          // some Android builds never fire onend
    } else {
      setTimeout(done, readMs);
    }
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  tick(now) {
    if (!this.playing) return;
    const elapsed = now - this.started;
    this.chars = this.writeMs ? Math.min(this.total, Math.floor((elapsed / this.writeMs) * this.total)) : this.total;
    this.box = this.boxMs ? Math.max(0, Math.min(1, (elapsed - this.writeMs) / this.boxMs)) : (this.chars >= this.total ? 1 : 0);
    this.draw(false);
    const written = elapsed >= this.writeMs + this.boxMs;
    if (written && this.speechDone && elapsed >= this.writeMs + this.boxMs + this.holdMs) {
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

  // Measure every frame once: each row gets a font, a colour and a y position in lesson space.
  layout() {
    const { ctx, w } = this;
    if (!w) return;
    this.pad = Math.max(20, Math.min(40, w * 0.06));
    const maxWidth = Math.min(w - this.pad * 2, 640);
    let y = 14;
    for (const frame of this.frames) {
      frame.rows = [];
      frame.top = y;
      const add = (text, font, color, lead) => {
        ctx.font = font;
        for (const part of wrap(ctx, text, maxWidth)) { y += lead; frame.rows.push({ text: part, font, color, y, width: ctx.measureText(part).width }); }
      };
      if (frame.kind === 'intro') {
        for (const line of frame.lines) add(line, `400 ${SIZE - 2}px ${FONT}`, INK.white, LEAD - 3);
        y += 14;
      } else if (frame.kind === 'step') {
        y += 10;
        add(frame.heading, `700 ${SIZE}px ${FONT}`, INK.amber, LEAD);
        for (const line of frame.lines) add(line, `400 ${SIZE}px ${FONT}`, INK.white, LEAD);
        y += 8;
      } else {
        y += 30;
        frame.boxTop = y - 4;
        for (const line of frame.lines) add(line, `700 ${SIZE + 4}px ${FONT}`, INK.amber, LEAD + 6);
        frame.boxWidth = Math.min(maxWidth, Math.max(...frame.rows.map((r) => r.width)) + 36);
        y += 18;
        frame.boxBottom = y;
        y += 12;
      }
      frame.bottom = y;
    }
  }

  draw(settle) {
    const { ctx, w, h, dpr } = this;
    if (!w) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, INK.top); bg.addColorStop(1, INK.bottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const current = this.frames[this.index];
    if (!current?.rows) return;

    // Find where the pen is, then keep it in view.
    let budget = this.frameDone ? Infinity : this.chars;
    let penY = current.top + LEAD;
    for (const row of current.rows) { if (budget <= 0) break; penY = row.y; budget -= row.text.length; }
    if (current.kind === 'answer' && (this.box > 0 || this.frameDone)) penY = current.boxBottom;
    const target = Math.max(0, penY + 28 - h);
    this.scroll = settle || this.reduced ? target : this.scroll + (target - this.scroll) * 0.14;
    ctx.translate(this.pad, -this.scroll);
    ctx.textBaseline = 'alphabetic';

    let pen = null;
    this.frames.forEach((frame, fi) => {
      if (fi > this.index) return;
      let left = fi < this.index || this.frameDone ? Infinity : this.chars;
      const inset = frame.kind === 'answer' ? 18 : 0;
      for (const row of frame.rows) {
        if (left <= 0) break;
        const shown = left >= row.text.length ? row.text : row.text.slice(0, left);
        left -= row.text.length;
        ctx.font = row.font;
        ctx.fillStyle = row.color;
        ctx.shadowColor = row.color === INK.amber ? 'rgba(255,184,0,.45)' : 'transparent';
        ctx.shadowBlur = row.color === INK.amber ? 10 : 0;
        ctx.fillText(shown, inset, row.y);
        if (fi === this.index && left < 0) pen = { x: inset + ctx.measureText(shown).width, y: row.y };
      }
      ctx.shadowBlur = 0;
      if (frame.kind === 'answer') {
        const p = fi < this.index || this.frameDone ? 1 : this.box;
        if (p > 0) strokeBox(ctx, 0, frame.boxTop, frame.boxWidth, frame.boxBottom - frame.boxTop, p);
      }
    });

    // Pencil contact aura: a warm dot leading the character being written.
    if (pen && this.playing) {
      ctx.shadowColor = INK.aura; ctx.shadowBlur = 14; ctx.fillStyle = INK.aura;
      ctx.beginPath(); ctx.arc(pen.x + 6, pen.y - SIZE * 0.32, 4, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}

// Four sequential rounded strokes: top, right, bottom, left.
function strokeBox(ctx, x, y, w, h, progress) {
  const sides = [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];
  ctx.strokeStyle = INK.amber; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255,184,0,.45)'; ctx.shadowBlur = 8;
  sides.forEach(([x1, y1, x2, y2], i) => {
    const p = Math.max(0, Math.min(1, progress * 4 - i));
    if (!p) return;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p); ctx.stroke();
  });
  ctx.shadowBlur = 0;
}

function wrap(ctx, text, maxWidth) {
  const whole = String(text || '').trim();
  if (!whole) return [];
  if (ctx.measureText(whole).width <= maxWidth) return [whole];   // keep hand-set spacing, e.g. matrix rows
  const out = [];
  let line = '';
  for (const word of String(text || '').split(/\s+/).filter(Boolean)) {
    const trial = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(trial).width > maxWidth) { out.push(line); line = word; }
    else line = trial;
  }
  if (line) out.push(line);
  return out;
}

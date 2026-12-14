// BoardPlayer: draws a scene as a blackboard animation on a canvas and narrates it with the phone's own speech engine.
const SPEECH_LANG = { en: 'en-IN', hi: 'hi-IN', te: 'te-IN', ta: 'ta-IN' };
const COLORS = { bg: '#0b0d10', chalk: '#ffd54a', text: '#f4f6f8', dim: '#8792a0', accent: '#4fd1a5', rule: '#1b2129' };
const FONT = '"Kalam", "Noto Sans", "Noto Sans Telugu", "Noto Sans Devanagari", "Noto Sans Tamil", system-ui, sans-serif';

export class BoardPlayer {
  constructor(canvas, { onStep = () => {}, onCaption = () => {}, onEnd = () => {}, onState = () => {} } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = { onStep, onCaption, onEnd, onState };
    this.frames = [];
    this.index = 0;
    this.progress = 0;      // 0..1 of the current frame's writing
    this.playing = false;
    this.voice = true;
    this.speed = 1;
    this.lang = 'en';
    this.token = 0;         // invalidates callbacks from earlier frames
    this.raf = 0;
    this.resize = this.resize.bind(this);
    this.tick = this.tick.bind(this);
    new ResizeObserver(this.resize).observe(canvas);
    document.fonts?.ready.then(() => this.draw());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing) this.pause(); });
  }

  get speechAvailable() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; }

  load(scene, lang = 'en') {
    this.stopSpeech();
    this.lang = lang;
    this.frames = [
      { kind: 'intro', heading: scene.title, lines: wrapPlain(scene.question, 60), narration: scene.question ? '' : scene.title },
      ...scene.steps.map((s) => ({ kind: 'step', ...s })),
    ];
    if (scene.final_answer) this.frames.push({ kind: 'answer', heading: 'Answer', lines: [scene.final_answer], narration: '' });
    this.index = 0;
    this.progress = 0;
    this.resize();
  }

  play() {
    if (!this.frames.length) return;
    if (this.index >= this.frames.length) this.index = 0;
    this.playing = true;
    this.cb.onState(true);
    this.startFrame();
  }

  pause() {
    this.playing = false;
    this.token++;
    this.stopSpeech();
    cancelAnimationFrame(this.raf);
    this.cb.onState(false);
    this.draw();
  }

  restart() { this.index = 0; this.play(); }
  go(delta) { this.index = Math.max(0, Math.min(this.frames.length - 1, this.index + delta)); this.play(); }

  startFrame() {
    const token = ++this.token;
    const frame = this.frames[this.index];
    this.progress = 0;
    this.speechDone = false;
    this.started = performance.now();
    const chars = frame.heading.length + frame.lines.join('').length;
    const spoken = frame.narration.length;
    // Writing takes as long as it would take to say the narration, with sensible bounds.
    this.writeMs = Math.min(14000, Math.max(1800, Math.max(spoken * 55, chars * 45))) / this.speed;
    this.holdMs = (frame.kind === 'step' ? 700 : 1600) / this.speed;
    this.cb.onStep(this.index, this.frames.length);
    this.cb.onCaption(frame.narration || (frame.kind === 'answer' ? frame.lines[0] : ''));
    this.stopSpeech();

    if (this.voice && this.speechAvailable && frame.narration) {
      const u = new SpeechSynthesisUtterance(frame.narration);
      u.lang = SPEECH_LANG[this.lang] || 'en-IN';
      const match = speechSynthesis.getVoices().find((v) => v.lang?.replace('_', '-').toLowerCase().startsWith(u.lang.slice(0, 2)));
      if (match) u.voice = match;
      u.rate = Math.min(2, this.speed);
      const done = () => { if (token === this.token) this.speechDone = true; };
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
      // Some Android builds never fire onend; never let the lesson hang on it.
      setTimeout(done, this.writeMs * 1.8 + 4000);
    } else {
      this.speechDone = true;
    }
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  tick(now) {
    if (!this.playing) return;
    const elapsed = now - this.started;
    this.progress = Math.min(1, elapsed / this.writeMs);
    this.draw();
    if (this.progress >= 1 && this.speechDone && elapsed >= this.writeMs + this.holdMs) {
      if (this.index < this.frames.length - 1) { this.index++; this.startFrame(); }
      else { this.playing = false; this.cb.onState(false); this.cb.onEnd(); }
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  }

  stopSpeech() { if (this.speechAvailable) speechSynthesis.cancel(); }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.w = rect.width; this.h = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  draw() {
    const { ctx, w, h } = this;
    if (!w) return;
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, w, h);
    const frame = this.frames[Math.min(this.index, this.frames.length - 1)];
    if (!frame) return;

    const pad = Math.round(w * 0.07);
    const unit = Math.max(15, Math.min(24, w / 17));
    ctx.textBaseline = 'alphabetic';

    // step counter
    ctx.font = `400 ${unit * 0.62}px ${FONT}`;
    ctx.fillStyle = COLORS.dim;
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.min(this.index + 1, this.frames.length)} / ${this.frames.length}`, w - pad, pad + unit * 0.3);
    ctx.textAlign = 'left';

    // Lay out everything first so the reveal can run across heading and lines as one stroke of writing.
    const rows = [];
    const headSize = frame.kind === 'intro' ? unit * 1.25 : unit * 1.05;
    ctx.font = `700 ${headSize}px ${FONT}`;
    for (const part of wrap(ctx, frame.heading, w - pad * 2)) rows.push({ text: part, font: ctx.font, color: COLORS.chalk, size: headSize, gap: 0.35 });
    if (rows.length) rows[rows.length - 1].rule = true;
    const lineSize = frame.kind === 'answer' ? unit * 1.35 : frame.kind === 'intro' ? unit * 0.9 : unit * 1.12;
    ctx.font = `${frame.kind === 'answer' ? 700 : 400} ${lineSize}px ${FONT}`;
    for (const line of frame.lines) {
      const parts = wrap(ctx, line, w - pad * 2);
      parts.forEach((part, i) => rows.push({ text: part, font: ctx.font, color: frame.kind === 'answer' ? COLORS.accent : COLORS.text, size: lineSize, gap: i === parts.length - 1 ? 0.75 : 0.3 }));
    }

    const total = rows.reduce((n, r) => n + r.text.length, 0) || 1;
    let budget = this.playing || this.progress > 0 ? Math.ceil(total * this.progress) : total;
    let y = pad + unit * 1.9;
    let cursor = null;
    let boxTop = null;
    for (const row of rows) {
      if (row.color !== COLORS.chalk && boxTop === null) boxTop = y + row.size * 0.1;
      y += row.size;
      if (budget <= 0) break;
      const shown = row.text.slice(0, budget);
      budget -= row.text.length;
      ctx.font = row.font;
      ctx.fillStyle = row.color;
      ctx.fillText(shown, pad, y);
      cursor = { x: pad + ctx.measureText(shown).width, y };
      if (row.rule && shown.length === row.text.length) {
        ctx.strokeStyle = COLORS.rule; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(pad, y + row.size * 0.45); ctx.lineTo(w - pad, y + row.size * 0.45); ctx.stroke();
        y += row.size * 0.75;
      }
      y += row.size * row.gap;
    }
    // chalk tip while writing
    if (cursor && this.playing && this.progress < 1) {
      ctx.fillStyle = COLORS.chalk;
      ctx.beginPath(); ctx.arc(cursor.x + 5, cursor.y - unit * 0.3, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    if (frame.kind === 'answer' && this.progress >= 1 && cursor) {
      ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 2;
      const top = boxTop ?? pad;
      roundRect(ctx, pad - 10, top, w - pad * 2 + 20, y - top - lineSize * 0.25, 12); ctx.stroke();
    }
  }
}

function wrap(ctx, text, maxWidth) {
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

function wrapPlain(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean ? [clean.length > max * 4 ? clean.slice(0, max * 4 - 1) + '…' : clean] : [];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

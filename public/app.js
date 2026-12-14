import { BoardPlayer } from './player.js';

const $ = (id) => document.getElementById(id);
const el = {
  capture: $('capture'), watch: $('watch'), check: $('check'),
  photo: $('photo'), snapLabel: $('snapLabel'), previewWrap: $('previewWrap'), preview: $('preview'), ocrStatus: $('ocrStatus'),
  question: $('question'), language: $('language'), voice: $('voice'), go: $('go'), status: $('status'),
  notice: $('notice'), board: $('board'), caption: $('caption'), dots: $('dots'),
  prev: $('prev'), next: $('next'), playPause: $('playPause'), replay: $('replay'),
  quiz: $('quiz'), score: $('score'), again: $('again'),
};
const params = new URLSearchParams(location.search);
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
let photoDataUrl = null;
let ocrRun = 0;

// Small per-device conveniences only; storage can be unavailable, so never depend on it.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
if (store.get('lang')) el.language.value = store.get('lang');
el.language.addEventListener('change', () => store.set('lang', el.language.value));

const player = new BoardPlayer(el.board, {
  onStep(i, n) {
    if (el.dots.childElementCount !== n) el.dots.innerHTML = '<i></i>'.repeat(n);
    [...el.dots.children].forEach((d, k) => d.classList.toggle('on', k <= i));
  },
  onCaption(text) { el.caption.textContent = text; },
  onState(playing) { el.playPause.textContent = playing ? 'Pause' : 'Play'; },
  onEnd() { if (el.quiz.childElementCount) el.check.hidden = false; },
});
if (params.has('fast')) { player.speed = 8; el.voice.checked = false; }
window.__player = player;

function setStatus(text, isError = false) {
  el.status.textContent = text;
  el.status.classList.toggle('error', isError);
}

// ---- 1. Capture: photo -> downscale -> on-device OCR -> editable text ----
el.photo.addEventListener('change', async () => {
  const file = el.photo.files?.[0];
  if (!file) return;
  const run = ++ocrRun;
  try {
    photoDataUrl = await downscale(file, 1280);
  } catch {
    el.ocrStatus.textContent = 'Could not read that image. Try again or type the question.';
    return;
  }
  el.preview.src = photoDataUrl;
  el.previewWrap.hidden = false;
  el.snapLabel.textContent = 'Retake photo';
  el.ocrStatus.textContent = 'Reading the question on your phone…';
  try {
    const T = await loadTesseract();
    const { data } = await T.recognize(photoDataUrl, 'eng', {
      logger: (m) => {
        if (run === ocrRun && m.status === 'recognizing text') el.ocrStatus.textContent = `Reading the question on your phone… ${Math.round(m.progress * 100)}%`;
      },
    });
    if (run !== ocrRun) return;
    const text = (data.text || '').replace(/[ \t]+\n/g, '\n').trim();
    if (text.length >= 4) {
      el.question.value = text.slice(0, 2000);
      el.ocrStatus.textContent = 'Read on your phone. Fix anything that looks wrong below.';
    } else {
      el.ocrStatus.textContent = 'Could not read any text. Retake with better light, or type the question.';
    }
  } catch {
    if (run === ocrRun) el.ocrStatus.textContent = 'Text recognition is unavailable right now. Type the question below.';
  }
});

function downscale(file, maxSide) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

let tesseractPromise = null;
function loadTesseract() {
  tesseractPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TESSERACT_URL;
    s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('tesseract')));
    s.onerror = () => { tesseractPromise = null; reject(new Error('tesseract')); };
    document.head.append(s);
  });
  return tesseractPromise;
}

// ---- 2. Explain: ask the server for a scene, then play it ----
el.go.addEventListener('click', async () => {
  const question = el.question.value.trim();
  if (!question && !photoDataUrl) { setStatus('Photograph or type a question first.', true); el.question.focus(); return; }
  // Speech must be unlocked inside a tap on mobile browsers.
  if (el.voice.checked && player.speechAvailable) { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* ignore */ } }
  el.go.disabled = true;
  setStatus('Writing your explanation…');
  try {
    const res = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, language: el.language.value, image: photoDataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    showScene(data);
    setStatus('');
  } catch (err) {
    setStatus(err.message || 'Something went wrong. Check your connection and try again.', true);
  } finally {
    el.go.disabled = false;
  }
});

function showScene({ scene, source, language }) {
  el.notice.hidden = source !== 'sample';
  if (source === 'sample') el.notice.textContent = 'Sample mode: the server has no model key yet, so this is a built-in example, not an answer to your question.';
  renderQuiz(scene.quiz || []);
  el.check.hidden = true;
  el.watch.hidden = false;
  player.voice = el.voice.checked;
  player.load(scene, language);
  el.watch.scrollIntoView({ behavior: 'smooth', block: 'start' });
  player.play();
}

el.playPause.addEventListener('click', () => (player.playing ? player.pause() : player.play()));
el.replay.addEventListener('click', () => player.restart());
el.prev.addEventListener('click', () => player.go(-1));
el.next.addEventListener('click', () => player.go(1));

// ---- 3. Check: two quick questions, with the reason shown after each answer ----
function renderQuiz(quiz) {
  el.quiz.textContent = '';
  el.score.textContent = '';
  let answered = 0, correct = 0;
  quiz.forEach((item, qi) => {
    const box = document.createElement('div');
    box.className = 'q';
    const p = document.createElement('p');
    p.textContent = `${qi + 1}. ${item.q}`;
    box.append(p);
    const why = document.createElement('div');
    why.className = 'why';
    item.options.forEach((opt, oi) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt;
      b.addEventListener('click', () => {
        if (box.dataset.done) return;
        box.dataset.done = '1';
        answered++;
        const right = oi === item.answer;
        if (right) correct++;
        b.classList.add(right ? 'right' : 'wrong');
        box.querySelectorAll('button')[item.answer]?.classList.add('right');
        box.querySelectorAll('button').forEach((x) => (x.disabled = true));
        why.textContent = (right ? 'Correct. ' : 'Not quite. ') + (item.explain || '');
        if (answered === quiz.length) el.score.textContent = `You got ${correct} of ${quiz.length}.`;
      });
      box.append(b);
    });
    box.append(why);
    el.quiz.append(box);
  });
}

el.again.addEventListener('click', () => {
  player.pause();
  el.watch.hidden = true;
  el.check.hidden = true;
  el.question.value = '';
  photoDataUrl = null;
  el.photo.value = '';
  el.previewWrap.hidden = true;
  el.snapLabel.textContent = 'Photograph the question';
  el.capture.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

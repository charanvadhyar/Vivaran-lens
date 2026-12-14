import { BoardPlayer } from './player.js';

const $ = (id) => document.getElementById(id);
const el = {
  ask: $('ask'), check: $('check'), date: $('date'),
  finder: $('finder'), video: $('video'), shot: $('shot'), openCamera: $('openCamera'), shutter: $('shutter'), retake: $('retake'), photo: $('photo'),
  ocrStatus: $('ocrStatus'), question: $('question'), voice: $('voice'), go: $('go'), status: $('status'),
  boardScreen: $('boardScreen'), board: $('board'), notice: $('notice'), caption: $('caption'), dots: $('dots'),
  closeBoard: $('closeBoard'), toQuiz: $('toQuiz'), prev: $('prev'), next: $('next'), playPause: $('playPause'), replay: $('replay'),
  asked: $('asked'), quiz: $('quiz'), marks: $('marks'), watchAgain: $('watchAgain'), another: $('another'),
};
const params = new URLSearchParams(location.search);
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
let photoDataUrl = null;
let stream = null;
let ocrRun = 0;
let hasQuiz = false;

el.date.textContent = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// Small per-device conveniences only; storage can be unavailable, so never depend on it.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
const langInputs = [...document.querySelectorAll('input[name="lang"]')];
const savedLang = store.get('lang');
langInputs.forEach((i) => {
  if (i.value === savedLang) i.checked = true;
  i.addEventListener('change', () => store.set('lang', i.value));
});
const currentLang = () => langInputs.find((i) => i.checked)?.value || 'en';

function setStatus(text, isError = false) {
  el.status.textContent = text;
  el.status.classList.toggle('error', isError);
}

// ---------- camera ----------
function setFinder(state) {
  el.finder.dataset.state = state;
  el.video.hidden = state !== 'live';
  el.shot.hidden = state !== 'shot';
}

function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  el.video.srcObject = null;
}

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { el.photo.click(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    el.video.srcObject = stream;
    await el.video.play();
    setFinder('live');
    el.ocrStatus.textContent = 'Fill the frame with one problem, then tap the white button.';
  } catch {
    stopCamera();
    setFinder('idle');
    el.ocrStatus.textContent = 'The camera is blocked for this page. Choose a photo instead, or write the problem below.';
  }
}

el.openCamera.addEventListener('click', openCamera);
el.retake.addEventListener('click', () => { ocrRun++; photoDataUrl = null; openCamera(); });
el.shutter.addEventListener('click', () => {
  const { videoWidth: vw, videoHeight: vh } = el.video;
  if (!vw) return;
  // Keep only what the viewfinder showed, so the photo matches what the student framed.
  const box = el.finder.getBoundingClientRect();
  const scale = Math.max(box.width / vw, box.height / vh);
  const sw = box.width / scale, sh = box.height / scale;
  const out = Math.min(1, 1280 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * out); c.height = Math.round(sh * out);
  c.getContext('2d').drawImage(el.video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  stopCamera();
  usePhoto(c.toDataURL('image/jpeg', 0.85));
});
el.photo.addEventListener('change', async () => {
  const file = el.photo.files?.[0];
  if (!file) return;
  stopCamera();
  try { usePhoto(await downscale(file, 1280)); }
  catch { el.ocrStatus.textContent = 'That file could not be opened as a photo. Try another, or write the problem below.'; }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { stopCamera(); setFinder('idle'); } });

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
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

// ---------- reading the photo on the phone ----------
async function usePhoto(dataUrl) {
  const run = ++ocrRun;
  photoDataUrl = dataUrl;
  el.shot.src = dataUrl;
  setFinder('shot');
  el.ocrStatus.textContent = 'Reading it on your phone…';
  try {
    const T = await loadTesseract();
    const { data } = await T.recognize(dataUrl, 'eng', {
      logger: (m) => { if (run === ocrRun && m.status === 'recognizing text') el.ocrStatus.textContent = `Reading it on your phone… ${Math.round(m.progress * 100)}%`; },
    });
    if (run !== ocrRun) return;
    const text = (data.text || '').replace(/[ \t]+\n/g, '\n').trim();
    if (text.length >= 4) {
      el.question.value = text.slice(0, 2000);
      el.ocrStatus.textContent = 'Read on your phone. Correct anything it got wrong.';
    } else {
      el.ocrStatus.textContent = 'No text found. The photo will still be sent, or retake it in better light.';
    }
  } catch {
    if (run === ocrRun) el.ocrStatus.textContent = 'Could not read the text here. The photo will still be sent with your question.';
  }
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

// ---------- the board ----------
const player = new BoardPlayer(el.board, {
  onStep(i, n) {
    if (el.dots.childElementCount !== n) el.dots.innerHTML = '<i></i>'.repeat(n);
    [...el.dots.children].forEach((d, k) => d.classList.toggle('on', k <= i));
  },
  onCaption(text) { el.caption.textContent = text; },
  onState(playing) { el.playPause.textContent = playing ? 'Pause' : 'Play'; },
  onEnd() { el.toQuiz.hidden = !hasQuiz; },
});
if (params.has('fast')) { player.speed = 8; el.voice.checked = false; }
window.__player = player;

function openBoard() {
  stopCamera();
  el.boardScreen.hidden = false;
  document.body.classList.add('board-open');
  player.resize();
  el.closeBoard.focus({ preventScroll: true });
}
function closeBoard() {
  player.pause();
  el.boardScreen.hidden = true;
  document.body.classList.remove('board-open');
}

el.go.addEventListener('click', async () => {
  const question = el.question.value.trim();
  if (!question && !photoDataUrl) { setStatus('Photograph the problem or write it first.', true); el.question.focus(); return; }
  // Mobile browsers only allow speech that starts inside a tap.
  if (el.voice.checked && player.speechAvailable) { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* ignore */ } }
  el.go.disabled = true;
  setStatus('Writing it on the board…');
  try {
    const res = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, language: currentLang(), image: photoDataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `The board could not be written (${res.status}). Try again.`);
    setStatus('');
    showScene(data);
  } catch (err) {
    setStatus(err instanceof TypeError ? 'No connection. Check your internet and try again.' : err.message, true);
  } finally {
    el.go.disabled = false;
  }
});

function showScene({ scene, source, language }) {
  el.notice.hidden = source !== 'sample';
  el.asked.textContent = scene.question || '';
  renderQuiz(scene.quiz || []);
  el.toQuiz.hidden = true;
  openBoard();
  player.voice = el.voice.checked;
  player.load(scene, language);
  player.play();
}

el.playPause.addEventListener('click', () => (player.playing ? player.pause() : player.play()));
el.replay.addEventListener('click', () => { el.toQuiz.hidden = true; player.restart(); });
el.prev.addEventListener('click', () => player.go(-1));
el.next.addEventListener('click', () => player.go(1));
el.closeBoard.addEventListener('click', closeBoard);
el.toQuiz.addEventListener('click', () => {
  closeBoard();
  el.ask.hidden = true;
  el.check.hidden = false;
  window.scrollTo(0, 0);
});
el.watchAgain.addEventListener('click', () => { openBoard(); el.toQuiz.hidden = true; player.restart(); });
el.another.addEventListener('click', () => {
  ocrRun++;
  photoDataUrl = null;
  el.photo.value = '';
  el.question.value = '';
  el.ocrStatus.textContent = '';
  setFinder('idle');
  el.check.hidden = true;
  el.ask.hidden = false;
  window.scrollTo(0, 0);
});

// ---------- marked like a teacher would: tick or cross in the margin, marks circled at the top ----------
function renderQuiz(quiz) {
  hasQuiz = quiz.length > 0;
  el.quiz.textContent = '';
  el.marks.hidden = true;
  let answered = 0, correct = 0;
  quiz.forEach((item) => {
    const li = document.createElement('li');
    const q = document.createElement('p');
    q.className = 'q';
    q.textContent = item.q;
    li.append(q);
    const why = document.createElement('p');
    why.className = 'why';
    const buttons = item.options.map((opt, oi) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      b.textContent = `(${'abcd'[oi]}) ${opt}`;
      b.addEventListener('click', () => {
        const right = oi === item.answer;
        answered++;
        if (right) correct++;
        buttons.forEach((x) => (x.disabled = true));
        buttons[item.answer]?.classList.add('correct');
        const mark = document.createElement('span');
        mark.className = 'mark';
        mark.textContent = right ? '✓' : '✗';
        mark.setAttribute('aria-label', right ? 'Correct' : 'Wrong');
        b.prepend(mark);
        why.textContent = item.explain || '';
        if (answered === quiz.length) {
          el.marks.textContent = `${correct}/${quiz.length}`;
          el.marks.setAttribute('aria-label', `${correct} out of ${quiz.length} correct`);
          el.marks.hidden = false;
        }
      });
      li.append(b);
      return b;
    });
    li.append(why);
    el.quiz.append(li);
  });
}

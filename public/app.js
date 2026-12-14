import { SlatePlayer } from './player.js';

const $ = (id) => document.getElementById(id);
const el = {
  ask: $('ask'), check: $('check'), askDock: $('askDock'), checkDock: $('checkDock'),
  finder: $('finder'), video: $('video'), shot: $('shot'), openCamera: $('openCamera'), shutter: $('shutter'), retake: $('retake'), photo: $('photo'),
  ocrStroke: $('ocrStroke'), ocrStatus: $('ocrStatus'), question: $('question'),
  seg: $('seg'), voice: $('voice'), voiceState: $('voiceState'), go: $('go'), error: $('error'),
  boardScreen: $('boardScreen'), board: $('board'), lessonTitle: $('lessonTitle'), notice: $('notice'), caption: $('caption'), dots: $('dots'),
  closeBoard: $('closeBoard'), toQuiz: $('toQuiz'), prev: $('prev'), next: $('next'), playPause: $('playPause'), ppIcon: $('ppIcon'), replay: $('replay'),
  asked: $('asked'), quiz: $('quiz'), score: $('score'), watchAgain: $('watchAgain'), another: $('another'),
};
const params = new URLSearchParams(location.search);
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const ICON = { pause: 'M7 5h4v14H7zM13 5h4v14h-4z', play: 'M8 5l11 7-11 7Z' };
const CROP_INSET = 24;   // matches .crop in style.css
let photoDataUrl = null;
let stream = null;
let ocrRun = 0;
let lesson = null;       // cached lesson, so "Watch it again" needs no network

// Small per-device conveniences only; storage can be unavailable, so never depend on it.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

// ---------- language pill and voice toggle ----------
const langInputs = [...el.seg.querySelectorAll('input')];
const thumb = el.seg.querySelector('.thumb');
const currentLang = () => langInputs.find((i) => i.checked)?.value || 'en';
function moveThumb() {
  const label = langInputs.find((i) => i.checked)?.parentElement;
  if (!label) return;
  thumb.style.width = `${label.offsetWidth}px`;
  thumb.style.transform = `translateX(${label.offsetLeft - 3}px)`;
}
const savedLang = store.get('lang');
langInputs.forEach((i) => {
  if (i.value === savedLang) i.checked = true;
  i.addEventListener('change', () => { store.set('lang', i.value); moveThumb(); });
});
moveThumb();
window.addEventListener('resize', moveThumb);
document.fonts?.ready.then(moveThumb);

let voiceOn = store.get('voice') !== 'off' && !params.has('fast');
function paintVoice() {
  el.voice.setAttribute('aria-pressed', String(voiceOn));
  el.voiceState.textContent = voiceOn ? 'On' : 'Off';
}
paintVoice();
el.voice.addEventListener('click', () => { voiceOn = !voiceOn; store.set('voice', voiceOn ? 'on' : 'off'); paintVoice(); });

// ---------- red-pencil errors: shown above the dock, cleared by typing or retrying ----------
function showError(text) { el.error.textContent = text; el.error.hidden = false; }
function clearError() { el.error.hidden = true; el.error.textContent = ''; }

function growQuestion() {
  el.question.style.height = 'auto';
  el.question.style.height = `${el.question.scrollHeight}px`;
}
el.question.addEventListener('input', () => { clearError(); growQuestion(); });

// ---------- scan card ----------
function setFinder(state) {
  el.finder.dataset.state = state;
  el.video.hidden = state !== 'live';
  el.shot.hidden = state !== 'shot';
}
function setOcr(progress, text) {
  el.ocrStroke.style.width = `${Math.round(progress * 100)}%`;
  el.ocrStatus.textContent = text;
}
function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  el.video.srcObject = null;
}

async function openCamera() {
  clearError();
  if (!navigator.mediaDevices?.getUserMedia) { el.photo.click(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    el.video.srcObject = stream;
    await el.video.play();
    setFinder('live');
    setOcr(0, 'Fit one problem inside the brackets.');
  } catch {
    stopCamera();
    setFinder('idle');
    showError('The camera is blocked for this page. Choose a photo, or write the problem.');
  }
}

el.openCamera.addEventListener('click', openCamera);
el.retake.addEventListener('click', () => { ocrRun++; photoDataUrl = null; openCamera(); });
el.shutter.addEventListener('click', () => {
  const { videoWidth: vw, videoHeight: vh } = el.video;
  if (!vw) return;
  // Crop strictly to the inner bracket rectangle of the card.
  const card = el.finder.getBoundingClientRect();
  const scale = Math.max(card.width / vw, card.height / vh);          // object-fit: cover
  const sw = (card.width - CROP_INSET * 2) / scale, sh = (card.height - CROP_INSET * 2) / scale;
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
  clearError();
  stopCamera();
  try { usePhoto(await downscale(file, 1280)); }
  catch { showError('That file could not be opened as a photo. Try another, or write the problem.'); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { stopCamera(); setFinder('idle'); setOcr(0, ''); } });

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

// ---------- on-device text recognition, before anything leaves the phone ----------
async function usePhoto(dataUrl) {
  const run = ++ocrRun;
  photoDataUrl = dataUrl;
  el.shot.src = dataUrl;
  setFinder('shot');
  setOcr(0.04, 'Reading it on your phone…');
  try {
    const T = await loadTesseract();
    const { data } = await T.recognize(dataUrl, 'eng', {
      logger: (m) => { if (run === ocrRun && m.status === 'recognizing text') setOcr(Math.max(0.04, m.progress), 'Reading it on your phone…'); },
    });
    if (run !== ocrRun) return;
    const text = (data.text || '').replace(/[ \t]+\n/g, '\n').trim();
    if (text.length >= 4) {
      el.question.value = text.slice(0, 2000);
      growQuestion();
      clearError();
      setOcr(1, 'Read on your phone. Tap the text to fix anything.');
    } else {
      setOcr(1, 'No text found. The photo will still be sent, or retake it in better light.');
    }
  } catch {
    if (run === ocrRun) setOcr(0, 'Could not read the text here. The photo will still be sent.');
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

// ---------- the slate ----------
const player = new SlatePlayer(el.board, {
  onStep(i, n) {
    if (el.dots.childElementCount !== n) {
      el.dots.textContent = '';
      for (let k = 0; k < n; k++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `Go to part ${k + 1} of ${n}`);
        b.addEventListener('click', () => { el.toQuiz.hidden = true; player.seek(k); });
        el.dots.append(b);
      }
    }
    [...el.dots.children].forEach((d, k) => { d.classList.toggle('done', k < i); d.classList.toggle('on', k === i); });
  },
  onCaption(text) { el.caption.textContent = text; },
  onState(playing) {
    el.ppIcon.setAttribute('d', playing ? ICON.pause : ICON.play);
    el.playPause.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  },
  onEnd() { el.toQuiz.hidden = !(lesson?.scene.quiz?.length); },
});
if (params.has('fast')) player.speed = 8;
window.__player = player;

function openSlate() {
  stopCamera();
  el.boardScreen.hidden = false;
  document.body.classList.add('slate-open');
  player.resize();
  el.closeBoard.focus({ preventScroll: true });
}
function closeSlate() {
  player.pause();
  el.boardScreen.hidden = true;
  document.body.classList.remove('slate-open');
}

el.go.addEventListener('click', async () => {
  clearError();
  const question = el.question.value.trim();
  if (!question && !photoDataUrl) { showError('Photograph the problem or write it first.'); el.question.focus(); return; }
  // Mobile browsers only allow speech that starts inside a tap.
  if (voiceOn && player.speechAvailable) { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* ignore */ } }
  el.go.disabled = true;
  el.go.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, language: currentLang(), image: photoDataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `The board could not be written (${res.status}). Tap again to retry.`);
    lesson = data;
    playLesson();
  } catch (err) {
    showError(err instanceof TypeError ? 'No internet connection. Reconnect and tap again.' : err.message);
  } finally {
    el.go.disabled = false;
    el.go.removeAttribute('aria-busy');
  }
});

function playLesson() {
  const { scene, source, language } = lesson;
  el.lessonTitle.textContent = scene.title;
  el.notice.hidden = source !== 'sample';
  el.caption.lang = language;
  el.toQuiz.hidden = true;
  renderQuiz(scene, language);
  openSlate();
  player.voice = voiceOn;
  player.load(scene, language);
  player.restart();
}

el.playPause.addEventListener('click', () => { if (player.playing) player.pause(); else { el.toQuiz.hidden = true; player.play(); } });
el.replay.addEventListener('click', () => { el.toQuiz.hidden = true; player.restart(); });
el.prev.addEventListener('click', () => { el.toQuiz.hidden = true; player.seek(player.index - 1); });
el.next.addEventListener('click', () => player.seek(player.index + 1));
el.closeBoard.addEventListener('click', closeSlate);
el.toQuiz.addEventListener('click', () => {
  closeSlate();
  el.ask.hidden = true; el.askDock.hidden = true;
  el.check.hidden = false; el.checkDock.hidden = false;
  window.scrollTo(0, 0);
});
el.watchAgain.addEventListener('click', () => { if (lesson) playLesson(); });
el.another.addEventListener('click', () => {
  // Clears the photo, the text, the lesson and the marks; keeps language and voice.
  ocrRun++;
  photoDataUrl = null;
  lesson = null;
  el.photo.value = '';
  el.question.value = '';
  growQuestion();
  setOcr(0, '');
  setFinder('idle');
  clearError();
  el.quiz.textContent = '';
  el.score.hidden = true;
  el.check.hidden = true; el.checkDock.hidden = true;
  el.ask.hidden = false; el.askDock.hidden = false;
  moveThumb();
  window.scrollTo(0, 0);
});

// ---------- instant on-device marking ----------
function renderQuiz(scene, language) {
  const quiz = scene.quiz || [];
  el.asked.textContent = scene.question || '';
  el.quiz.textContent = '';
  el.quiz.lang = language;
  el.score.hidden = true;
  let answered = 0, correct = 0;
  quiz.forEach((item) => {
    const li = document.createElement('li');
    const stem = document.createElement('p');
    stem.className = 'stem';
    stem.textContent = item.q;
    li.append(stem);
    const why = document.createElement('p');
    why.className = 'why';
    const whyText = document.createElement('span');
    whyText.textContent = item.explain || '';
    why.append(whyText);
    const buttons = item.options.map((opt, oi) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = `(${'abcd'[oi]}) ${opt}`;
      b.append(txt);
      b.addEventListener('click', () => {
        const right = oi === item.answer;
        answered++;
        if (right) correct++;
        buttons.forEach((x) => (x.disabled = true));
        b.classList.add('picked');
        const mark = document.createElement('span');
        mark.className = 'mark';
        mark.textContent = right ? '✓' : '✗';
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', right ? 'Correct' : 'Wrong');
        b.prepend(mark);
        buttons[item.answer]?.classList.add('correct');
        why.classList.add('open');
        if (answered === quiz.length) {
          el.score.textContent = `SCORE ${correct}/${quiz.length}`;
          el.score.setAttribute('aria-label', `Score ${correct} out of ${quiz.length}`);
          el.score.hidden = false;
        }
      });
      li.append(b);
      return b;
    });
    li.append(why);
    el.quiz.append(li);
  });
}

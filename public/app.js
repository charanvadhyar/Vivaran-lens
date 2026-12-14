import { SlatePlayer } from './player.js';

const $ = (id) => document.getElementById(id);
const el = {
  ask: $('ask'), check: $('check'), askDock: $('askDock'), checkDock: $('checkDock'), crumbText: $('crumbText'), toolText: $('toolText'),
  finder: $('finder'), video: $('video'), shot: $('shot'), openCamera: $('openCamera'), shutter: $('shutter'), retake: $('retake'), photo: $('photo'), cancelCamera: $('cancelCamera'), shotTag: $('shotTag'),
  ocr: $('ocr'), ocrStroke: $('ocrStroke'), ocrStatus: $('ocrStatus'), question: $('question'), clear: $('clear'),
  seg: $('seg'), voice: $('voice'), voiceState: $('voiceState'), go: $('go'), goText: $('goText'), error: $('error'), errorText: $('errorText'), mute: $('mute'),
  boardScreen: $('boardScreen'), board: $('board'), lessonTitle: $('lessonTitle'), notice: $('notice'), caption: $('caption'), dots: $('dots'),
  closeBoard: $('closeBoard'), toQuiz: $('toQuiz'), prev: $('prev'), next: $('next'), playPause: $('playPause'), ppIcon: $('ppIcon'), replay: $('replay'),
  asked: $('asked'), quiz: $('quiz'), score: $('score'), watchAgain: $('watchAgain'), another: $('another'),
};
const params = new URLSearchParams(location.search);
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const ICON = { pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z', play: 'M8 5v14l11-7z' };
const MARK = { right: 'M 4 15.5 C 7 18.5, 9.5 21.5, 11 23 C 15 16, 19.5 9.5, 24.5 4.5', wrong: 'M 6 6.5 L 22 21.5 M 21.5 6 L 6.5 22' };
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
  el.mute.setAttribute('aria-pressed', String(voiceOn));
  el.mute.setAttribute('aria-label', voiceOn ? 'Turn narration off' : 'Turn narration on');
  el.voiceState.textContent = voiceOn ? 'On' : 'Off';
}
function toggleVoice() {
  voiceOn = !voiceOn;
  store.set('voice', voiceOn ? 'on' : 'off');
  paintVoice();
  player.setVoice(voiceOn);
}
paintVoice();
el.voice.addEventListener('click', toggleVoice);
el.mute.addEventListener('click', toggleVoice);

// ---------- red-pencil errors: shown above the dock, cleared by typing or retrying ----------
function showError(text) { el.errorText.textContent = text; el.error.hidden = false; }
function clearError() { el.error.hidden = true; el.errorText.textContent = ''; }

function growQuestion() {
  el.question.style.height = 'auto';
  el.question.style.height = `${Math.max(74, el.question.scrollHeight)}px`;
  el.clear.disabled = !el.question.value;
}
el.clear.addEventListener('click', () => { el.question.value = ''; clearError(); growQuestion(); el.question.focus(); });
el.question.addEventListener('input', () => { clearError(); growQuestion(); });
growQuestion();

// ---------- scan card ----------
function setFinder(state) {
  el.finder.dataset.state = state;
  el.video.hidden = state !== 'live';
}
function setOcr(progress, text) {
  el.ocr.hidden = !text;
  el.ocrStroke.style.strokeDashoffset = String(325 - 325 * progress);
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
    el.ocrStroke.style.strokeDashoffset = '325';
  } catch {
    stopCamera();
    setFinder('idle');
    showError("Camera access is blocked. Allow the camera for this page, or tap 'Or choose a photo'.");
  }
}

el.openCamera.addEventListener('click', openCamera);
el.retake.addEventListener('click', () => { ocrRun++; openCamera(); });
el.cancelCamera.addEventListener('click', () => {
  stopCamera();
  setFinder(photoDataUrl ? 'shot' : 'idle');
  if (!photoDataUrl) setOcr(0, '');
});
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
  usePhoto(c.toDataURL('image/jpeg', 0.85), 'Cropped to frame');
});
el.photo.addEventListener('change', async () => {
  const file = el.photo.files?.[0];
  if (!file) return;
  clearError();
  stopCamera();
  try { usePhoto(await downscale(file, 1280), 'Your photo'); }
  catch { showError('That file could not be opened as a photo. Try another, or write your doubt.'); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { stopCamera(); setFinder(photoDataUrl ? 'shot' : 'idle'); } });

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
async function usePhoto(dataUrl, tag) {
  const run = ++ocrRun;
  photoDataUrl = dataUrl;
  el.shot.src = dataUrl;
  el.shotTag.textContent = tag;
  setFinder('shot');
  const reading = (pct) => `Reading the photo… ${pct}% — stays on this device`;
  setOcr(0.03, reading(0));
  try {
    const T = await loadTesseract();
    const { data } = await T.recognize(dataUrl, 'eng', {
      logger: (m) => { if (run === ocrRun && m.status === 'recognizing text') setOcr(Math.max(0.03, m.progress), reading(Math.round(m.progress * 100))); },
    });
    if (run !== ocrRun) return;
    const text = (data.text || '').replace(/[ \t]+\n/g, '\n').trim();
    if (text.length >= 4) {
      el.question.value = text.slice(0, 2000);
      growQuestion();
      clearError();
      setOcr(1, 'Recognised on this device ✓ The photo is sent only when you tap Explain.');
    } else {
      setOcr(1, 'No text found. The photo will still be sent, or retake it in better light.');
    }
  } catch {
    if (run === ocrRun) setOcr(0, 'Could not read the text on this device. The photo will still be sent.');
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
    el.prev.disabled = i === 0;
    el.next.disabled = i >= n - 1;
  },
  onCaption(text) { el.caption.textContent = text ? `“${text}”` : ''; },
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
function setMode(checking) {
  document.body.classList.toggle('check-mode', checking);
  el.crumbText.textContent = checking ? 'Self-check' : 'New doubt';
  el.toolText.textContent = checking ? 'Red markup' : 'Smart Script';
  el.ask.hidden = el.askDock.hidden = checking;
  el.check.hidden = el.checkDock.hidden = !checking;
  window.scrollTo(0, 0);
}
function closeSlate() {
  player.pause();
  el.boardScreen.hidden = true;
  document.body.classList.remove('slate-open');
}

el.go.addEventListener('click', async () => {
  clearError();
  const question = el.question.value.trim();
  if (!question && !photoDataUrl) { showError('No question given — write your doubt on the canvas or scan a photo above.'); el.question.focus(); return; }
  if (navigator.onLine === false) { showError('No internet connection. Your note is still here — try again once online.'); return; }
  // Mobile browsers only allow speech that starts inside a tap.
  if (voiceOn && player.speechAvailable) { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* ignore */ } }
  el.go.disabled = true;
  el.go.setAttribute('aria-busy', 'true');
  el.goText.textContent = 'Preparing board…';
  try {
    const res = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, language: currentLang(), image: photoDataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(res.status >= 500 ? "Claude couldn't prepare the board lesson right now. Tap 'Explain on the board' to try again." : data.error || `The board could not be prepared (${res.status}).`);
    lesson = data;
    playLesson();
  } catch (err) {
    showError(err instanceof TypeError ? 'No internet connection. Your note is still here — try again once online.' : err.message);
  } finally {
    el.go.disabled = false;
    el.go.removeAttribute('aria-busy');
    el.goText.textContent = 'Explain on the board';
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
  player.load(scene, language, { label: source === 'sample' ? 'Sample problem' : 'Your problem' });
  player.restart();
}

el.playPause.addEventListener('click', () => { if (player.playing) player.pause(); else { el.toQuiz.hidden = true; player.play(); } });
el.replay.addEventListener('click', () => { el.toQuiz.hidden = true; player.restart(); });
el.prev.addEventListener('click', () => { el.toQuiz.hidden = true; player.seek(player.index - 1); });
el.next.addEventListener('click', () => player.seek(player.index + 1));
el.closeBoard.addEventListener('click', closeSlate);
el.toQuiz.addEventListener('click', () => {
  closeSlate();
  setMode(true);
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
  setMode(false);
  moveThumb();
});

// ---------- instant on-device marking ----------
function renderQuiz(scene, language) {
  const quiz = scene.quiz || [];
  el.asked.textContent = el.question.value.trim() || scene.question || '';
  el.quiz.textContent = '';
  el.quiz.lang = language;
  el.score.hidden = true;
  let answered = 0, correct = 0;
  quiz.forEach((item, qi) => {
    const li = document.createElement('li');
    const stem = document.createElement('p');
    stem.className = 'stem';
    stem.textContent = `${qi + 1}. ${item.q}`;
    li.append(stem);
    const why = document.createElement('p');
    why.className = 'why';
    const whyText = document.createElement('span');
    whyText.textContent = item.explain || '';
    why.append(whyText);
    const rows = item.options.map((opt, oi) => {
      const row = document.createElement('div');
      row.className = 'row';
      const gut = document.createElement('span');
      gut.className = 'gut';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      const let_ = document.createElement('span');
      let_.className = 'let';
      let_.textContent = `(${'abcd'[oi]})`;
      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = opt;
      b.append(let_, txt);
      b.addEventListener('click', () => {
        const right = oi === item.answer;
        answered++;
        if (right) correct++;
        rows.forEach((r) => (r.b.disabled = true));
        b.classList.add('picked');
        gut.innerHTML = `<svg viewBox="0 0 28 28" role="img" aria-label="${right ? 'Correct' : 'Incorrect'}"><path d="${right ? MARK.right : MARK.wrong}"/></svg>`;
        rows[item.answer]?.b.classList.add('correct');
        why.classList.add('open');
        if (answered === quiz.length) {
          setTimeout(() => {
            el.score.textContent = `SCORE ${correct}/${quiz.length}`;
            el.score.setAttribute('aria-label', `Score ${correct} out of ${quiz.length}`);
            el.score.hidden = false;
          }, 400);
        }
      });
      row.append(gut, b);
      li.append(row);
      return { b };
    });
    li.append(why);
    el.quiz.append(li);
  });
}

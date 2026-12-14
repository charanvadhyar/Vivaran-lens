import { sampleScene } from './sample.js';

export const LANGUAGES = { en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil' };

const MAX_QUESTION = 2000;
const MAX_IMAGE = 3_000_000; // characters of a data URL, about 2 MB of JPEG

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function systemPrompt(langName) {
  return `You are a patient tutor who explains one exam problem as a short blackboard animation.
Reply with ONLY a JSON object, no prose before or after and no code fences, in this exact shape:
{
  "title": string,                 // at most 40 characters
  "question": string,              // the question restated cleanly, in English
  "steps": [                       // 3 to 6 steps
    { "heading": string,           // at most 32 characters, in English
      "lines": [string],           // 1 to 4 board lines, each at most 34 characters
      "narration": string }        // 1 to 2 spoken sentences
  ],
  "final_answer": string,          // at most 40 characters
  "quiz": [                        // exactly 2 check questions on the same concept
    { "q": string, "options": [string, string, string, string], "answer": 0-3, "explain": string }
  ]
}
Rules:
- Board lines are what gets written on the board: maths and key facts only, in plain Unicode (× ÷ √ ² ³ λ π ≤ ≥ →). No LaTeX, no Markdown.
- Write "narration", quiz "q", "options" and "explain" in ${langName}, in its native script, the way a good teacher speaks. Keep symbols and numbers as they are.
- Show the actual working, one idea per step, and end with a quick sanity check when one exists.
- If the input is not a study question, set "title" to "Not a question" and explain in one step what to photograph instead.`;
}

function userContent(question, image) {
  const text = question
    ? `Question (read by on-device OCR, may contain small recognition errors${image ? '; the photo is attached, trust it over the OCR text' : ''}):\n${question}`
    : 'The question is in the attached photo.';
  const m = image && /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/s.exec(image);
  if (!m) return text;
  return [
    { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
    { type: 'text', text },
  ];
}

function parseJson(text) {
  const cleaned = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new HttpError(502, 'The model did not return JSON.');
  try { return JSON.parse(cleaned.slice(start, end + 1)); }
  catch { throw new HttpError(502, 'The model returned malformed JSON.'); }
}

const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);

/** Coerce whatever the model returned into a scene the player can always draw. */
export function normaliseScene(raw, fallbackQuestion = '') {
  const steps = (Array.isArray(raw?.steps) ? raw.steps : [])
    .slice(0, 6)
    .map((s) => ({
      heading: str(s?.heading, 60),
      lines: (Array.isArray(s?.lines) ? s.lines : [s?.lines]).map((l) => str(l, 80)).filter(Boolean).slice(0, 5),
      narration: str(s?.narration, 500),
    }))
    .filter((s) => s.lines.length || s.narration);
  if (!steps.length) throw new HttpError(502, 'The model returned no steps.');
  const quiz = (Array.isArray(raw?.quiz) ? raw.quiz : [])
    .slice(0, 3)
    .map((q) => {
      const options = (Array.isArray(q?.options) ? q.options : []).map((o) => str(o, 120)).filter(Boolean).slice(0, 4);
      const answer = Number.isInteger(q?.answer) && q.answer >= 0 && q.answer < options.length ? q.answer : 0;
      return { q: str(q?.q, 300), options, answer, explain: str(q?.explain, 400) };
    })
    .filter((q) => q.q && q.options.length >= 2);
  return {
    title: str(raw?.title, 80) || 'Explanation',
    question: str(raw?.question, 600) || fallbackQuestion,
    steps,
    final_answer: str(raw?.final_answer, 120),
    quiz,
  };
}

export async function explain(body = {}, env = process.env, fetchImpl = fetch) {
  const question = str(body.question, MAX_QUESTION + 1);
  const image = typeof body.image === 'string' && body.image.startsWith('data:image/') ? body.image : null;
  const language = LANGUAGES[body.language] ? body.language : 'en';

  if (question.length > MAX_QUESTION) throw new HttpError(413, 'The question is too long.');
  if (image && image.length > MAX_IMAGE) throw new HttpError(413, 'The photo is too large.');
  if (!question && !image) throw new HttpError(400, 'Photograph or write a question first.');

  if (!env.ANTHROPIC_API_KEY) {
    return { scene: sampleScene(), source: 'sample', language: 'en' };
  }

  // Claude Messages API: https://platform.claude.com/docs/en/api/messages/create
  const res = await fetchImpl(`${(env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '')}/v1/messages`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'anthropic-version': env.ANTHROPIC_VERSION || '2026-10-21',
      authorization: `Bearer ${env.ANTHROPIC_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      max_tokens: 2500,
      system: systemPrompt(LANGUAGES[language]),
      messages: [{ role: 'user', content: userContent(question, image) }],
    }),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new HttpError(502, `The model request failed (${res.status}). ${detail}`);
  }
  const data = await res.json();
  const content = (Array.isArray(data?.content) ? data.content : []).filter((b) => b?.type === 'text').map((b) => b.text).join('');
  if (!content) throw new HttpError(502, 'The model returned an empty answer.');
  if (data.stop_reason === 'max_tokens') throw new HttpError(502, 'The explanation was cut off. Try a shorter question.');
  return { scene: normaliseScene(parseJson(content), question), source: 'model', language };
}

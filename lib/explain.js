import { sampleScene } from './sample.js';

export const LANGUAGES = { en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil' };

const MAX_QUESTION = 2000;
const MAX_IMAGE = 3_000_000; // characters of a data URL, about 2 MB of JPEG

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function systemPrompt(langName) {
  const examples = {
    Telugu: 'చూడండి, ఇప్పుడు both sides నుంచి 3 subtract చేద్దాం, ఎందుకంటే left side లో only x కావాలి. అప్పుడు equation simple అవుతుంది, సరేనా?',
    Hindi: 'देखिए, अब both sides से 3 subtract करते हैं, क्योंकि left side में only x चाहिए। फिर equation simple हो जाती है, ठीक है?',
    Tamil: 'பாருங்க, இப்போ both sides-லிருந்து 3 subtract பண்ணலாம், ஏன்னா left side-ல only x வேணும். அப்புறம் equation simple ஆகும், சரியா?',
  };
  const mixed = langName === 'English' ? '' : `

Language: code-mixed ${langName}, the way teachers in Indian colleges and coaching classes really talk. English carries the content; ${langName} carries the sentence.
- Use ${langName} (in ${langName} script) ONLY for these five kinds of words:
  1. words that address the student ("look", "see", "you all", "tell me");
  2. interjections and tag words ("okay?", "right?", "that is", "so then");
  3. conjunctions ("because", "so", "but", "and", "if ... then");
  4. time and sequence words ("now", "first", "next", "after that", "finally");
  5. verbs: the everyday ${langName} verb that finishes the sentence ("let us do", "comes", "becomes", "is there", "we need", "we get"), including the helper verb attached to an English operation word ("subtract" + "let us do"), plus the small case markers and postpositions ${langName} grammar needs to join words.
- Everything else is English in Latin letters: all technical terms and operation words (subtract, substitute, expand, factor, simplify), all nouns and adjectives (both sides, left side, equation, value, answer, simple, only, same), and all maths spoken in words ("lambda squared minus four lambda").
- Never use formal, literary or textbook ${langName}, and never translate a technical term or a noun into ${langName}.
- Example of exactly the register wanted: "${examples[langName] || ''}"
- This applies to every "say", and to the quiz "explain". Quiz "q" and "options" are in English.`;
  return `You are an experienced, patient classroom teacher standing at the board, teaching ONE student who is stuck on this problem. Teach it; do not summarise it. The student should be able to redo the working alone in an exam afterwards.

Reply with ONLY a JSON object, no prose before or after and no code fences, in this exact shape:
{
  "title": string,                 // at most 40 characters, in English
  "question": string,              // the question restated cleanly, in English
  "intro_say": string,             // 2 to 3 spoken sentences before writing anything
  "steps": [                       // 4 to 7 steps
    { "heading": string,           // at most 32 characters, in English
      "say": string,               // 1 to 2 spoken sentences: WHY we do this step, before any working
      "lines": [                   // 1 to 4 board lines
        { "write": string,         // what goes on the board, at most 34 characters
          "say": string }          // 1 to 2 spoken sentences said WHILE writing this line
      ] }
  ],
  "final_answer": string,          // at most 40 characters
  "outro_say": string,             // 2 spoken sentences: the answer, then the method in one line
  "quiz": [                        // exactly 2 check questions on the same concept
    { "q": string, "options": [string, string, string, string], "answer": 0-3, "explain": string }
  ]
}

How to teach:
- "intro_say": read the problem in your own words, say what is given and what is asked, then name the idea you will use.
- One operation per board line. Never jump two algebra steps in one line; a student must see where every term came from.
- Each line's "say" explains what you are writing and the reason for it, the way a teacher talks while the chalk moves: "Now we subtract 3 from both sides, because we want x alone on the left."
- Give the reason before the working, and connect each step to the one before it ("We now have a quadratic, so...").
- Once, at the place students usually slip, warn them plainly about the common mistake.
- Where a check exists, make the last step a check (substitute back, compare with trace and determinant, check units).
- Use a calm, encouraging classroom voice. No filler, no praise, no "as an AI".

Board and speech are different:
- "write", "heading" and "final_answer" are board text: maths and key facts only, in plain Unicode (× ÷ √ ² ³ λ π ≤ ≥ →). No LaTeX, no Markdown.
- Every "say", and the quiz "q", "options" and "explain", are in ${langName}. In "say", never use symbols: speak the maths in words ("lambda squared minus seven lambda plus ten"), because it is read aloud by a speech engine.
- If the input is not a study question, set "title" to "Not a question" and use one step to say what to photograph instead.${mixed}`;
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
    .slice(0, 8)
    .map((s) => ({
      heading: str(s?.heading, 60),
      say: str(s?.say ?? s?.narration, 600),
      lines: (Array.isArray(s?.lines) ? s.lines : [s?.lines])
        .map((l) => (l && typeof l === 'object' ? { write: str(l.write, 80), say: str(l.say, 600) } : { write: str(l, 80), say: '' }))
        .filter((l) => l.write)
        .slice(0, 5),
    }))
    .filter((s) => s.lines.length || s.say);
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
    intro_say: str(raw?.intro_say, 700),
    steps,
    final_answer: str(raw?.final_answer, 120),
    outro_say: str(raw?.outro_say, 500),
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
      max_tokens: 5000,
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

# Vivaran Lens

Point your phone at a problem you are stuck on. Get a short narrated blackboard explanation in your language, then check yourself with two quick questions.

Entry for the **iQOO Builders Cup 2026, Smart Education track**. This repository is the early web demo of the flow; the native Android app with an on-device model is the Round 2 build.

## What works today

| Step | How it works now | Where it runs |
|---|---|---|
| Capture | Live viewfinder in the page, cropped to what was framed | Phone |
| Read | Text recognition with Tesseract.js (WebAssembly) | Phone |
| Script | Claude turns the photo and recognised text into steps, narration and a quiz as JSON | Cloud |
| Animate | Canvas player writes each step on a black board | Phone |
| Narrate | The phone's built-in speech engine (English, Telugu, Hindi, Tamil) | Phone |
| Check | Two multiple-choice questions with the reason shown after each answer | Phone |

Not built yet: on-device language model, handwriting and equation recognition, offline mode, weak-topic tracking, voice follow-up questions.

## Run it locally

Needs Node 20 or newer. There are no dependencies to install.

```bash
cp .env.example .env      # optional: without a key the app runs in sample mode
npm run dev               # http://localhost:3000
npm test                  # server logic checks, no network needed
```

**Sample mode:** with no `ANTHROPIC_API_KEY`, every question returns one built-in worked example (eigenvalues of a 2×2 matrix) and the board says so. Use it to try the interface, not to judge answers.

**Claude mode:** set these in `.env`.

| Variable | Meaning |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key |
| `ANTHROPIC_MODEL` | Optional, defaults to `claude-sonnet-5-5`; `claude-haiku-5-5` is faster and cheaper |

The server calls the [Messages API](https://platform.claude.com/docs/en/api/messages/create) directly, with the photo attached as an image so Claude can read equations the on-device OCR gets wrong.

**Testing on a real phone:** browsers only allow the live camera on HTTPS or `localhost`. Over plain `http://<laptop-ip>:3000` the page falls back to "choose a photo", which still opens the system camera. Deploy to get the full viewfinder.

## Deploy

The project is laid out for Vercel with no build step: `public/` is served as the site and `api/explain.js` becomes the `/api/explain` function.

1. Import the GitHub repository in Vercel (framework preset: Other).
2. Add `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`) in the project settings.
3. Deploy, then open the URL on a phone.

The endpoint is public and spends your Claude key on every request. Set a spend limit on the key before sharing the link.

## Interface

Two surfaces, one idea: the student's side is a ruled notebook page, the teacher's side is a blackboard.

- **Notebook:** the photo is stuck onto the page, the problem is written in blue ink on the rules, and the chosen language is circled in red pen.
- **Blackboard:** the explanation is written in chalk, step by step, with the controls on the chalk ledge.
- **Marked work:** quiz answers get a tick or cross in the margin and the score is circled at the top, the way a teacher marks a notebook.

Type is the Anek family (one design across Latin, Telugu, Devanagari and Tamil) with Kalam for handwriting.

## Project layout

```
public/index.html   the single page
public/app.js       viewfinder, OCR, request, marked quiz
public/player.js    blackboard animation and narration
public/style.css    the notebook page and the blackboard
lib/explain.js      prompt, model call, validation of the returned scene
lib/sample.js       built-in example for sample mode
api/explain.js      Vercel function wrapper
dev-server.js       local server, same API
test/               server logic checks
```

The scene format the model returns, and the player draws:

```json
{
  "title": "Eigenvalues of a 2×2 matrix",
  "question": "Find the eigenvalues of A = [[2, 1], [1, 2]].",
  "steps": [{ "heading": "Characteristic equation", "lines": ["det(A − λI) = 0"], "narration": "…" }],
  "final_answer": "λ = 1 and λ = 3",
  "quiz": [{ "q": "…", "options": ["…", "…", "…", "…"], "answer": 1, "explain": "…" }]
}
```

## Prior work and credits

- The team has earlier, separate experience building an educational animation renderer. None of that code is in this repository; everything here was written during the Cup.
- [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) for in-browser text recognition, loaded from a CDN.
- [Kalam](https://fonts.google.com/specimen/Kalam) and [Anek](https://fonts.google.com/?query=Anek) typefaces (SIL Open Font License), loaded from Google Fonts.

## Licence

MIT

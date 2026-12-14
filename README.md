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

Built to the "Paperlike & Math Notes" design specification and its HTML prototype: two layers on a vertical axis.

- **Ask, on the light matte canvas:** a dotted matte page under a thin note header. The scan card sits in a white frame with three states (idle, live with crop brackets and a cancel button, captured with a Retake chip); a graphite pencil stroke fills as the phone reads the photo; the problem is editable cobalt text. A frosted dock floats at the bottom with the segmented language pill, the read-aloud toggle and the "Explain on the board" button. Errors appear in a red-pencil callout above the dock.
- **Watch, on the dark slate:** slides up over the canvas. The problem is restated, then each step is appended below the last, written character by character with amber headings and white working; the final answer is boxed in four amber strokes. Narration is spoken and shown in a frosted caption with a mute button, above a transport pill with tappable progress ticks.
- **Check, back on the canvas:** two multiple-choice questions marked on the phone: the pick turns cobalt, a drawn tick or cross lands in the gutter, the right option is underlined, the reason expands, and a score pill appears once both are answered.

Where the two references disagree, the specification wins: language and score use the circle-free pill and badge, not the prototype's marker loops. The prototype's simulated parts (canned lessons, quick-scan chips, fake camera sheet, device frame and inspector) are not part of the app; lessons come from Claude.

Type: Kalam, Noto Sans Telugu, Noto Sans Devanagari and Kavivanar for content; Plus Jakarta Sans for controls. `prefers-reduced-motion` swaps the writing animation for instant reveals and keeps the narration.

## Project layout

```
public/index.html   the single page
public/app.js       viewfinder, OCR, request, marked quiz
public/player.js    slate writing animation and narration
public/style.css    design tokens, the light canvas and the dark slate
lib/explain.js      prompt, model call, validation of the returned scene
lib/sample.js       built-in example for sample mode
api/explain.js      Vercel function wrapper
dev-server.js       local server, same API
test/               server logic checks
```

The lesson format Claude returns, and the player draws. Every board line carries its own spoken sentence, so the player writes one line while that sentence is read, pauses, then moves on:

```json
{
  "title": "Eigenvalues of a 2×2 matrix",
  "question": "Find the eigenvalues of A = [[2, 1], [1, 2]].",
  "intro_say": "What is given, what is asked, and the idea we will use.",
  "steps": [
    {
      "heading": "Characteristic equation",
      "say": "Why we do this step, before any working.",
      "lines": [{ "write": "det(A − λI) = 0", "say": "What is being written and the reason for it." }]
    }
  ],
  "final_answer": "λ = 1 and λ = 3",
  "outro_say": "The answer, then the method in one line.",
  "quiz": [{ "q": "…", "options": ["…", "…", "…", "…"], "answer": 1, "explain": "…" }]
}
```

Pacing lives at the top of `public/player.js` (`SPEECH_RATE`, `BEAT_PAUSE`, `STEP_PAUSE`, `SLOW_CHAR_MS`); the teaching rules live in `systemPrompt` in `lib/explain.js`.

## Prior work and credits

- The team has earlier, separate experience building an educational animation renderer. None of that code is in this repository; everything here was written during the Cup.
- [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) for in-browser text recognition, loaded from a CDN.
- Kalam, Kavivanar, Noto Sans (Telugu, Devanagari, Tamil) and Plus Jakarta Sans typefaces (SIL Open Font License), loaded from Google Fonts.

## Licence

MIT

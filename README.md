# Vivaran Lens

Point your phone at a problem you are stuck on. Get a short narrated blackboard explanation in your language, then check yourself with two quick questions.

Entry for the **iQOO Builders Cup 2026, Smart Education track**. This repository is the early web demo of the flow; the native Android app with an on-device model is the Round 2 build.

## What works today

| Step | How it works now | Where it runs |
|---|---|---|
| Capture | Phone camera photo, downscaled in the browser | Phone |
| Read | Text recognition with Tesseract.js (WebAssembly) | Phone |
| Script | A language model turns the question into steps, narration and a quiz as JSON | Cloud |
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

**Sample mode:** with no `LLM_API_KEY`, every question returns one built-in worked example (eigenvalues of a 2×2 matrix) and the page says so. Use it to try the player, not to judge answers.

**Model mode:** set these in `.env`. Any OpenAI-compatible chat completions endpoint works.

| Variable | Meaning |
|---|---|
| `LLM_API_KEY` | Key for the provider |
| `LLM_BASE_URL` | Endpoint base, default `https://api.openai.com/v1` |
| `LLM_MODEL` | Model name at that provider (required) |
| `LLM_VISION` | `true` to also send the photo, only for models that accept images |

To test on a real phone, open the laptop's address on the same Wi-Fi (`http://<laptop-ip>:3000`). The camera button and speech work over plain HTTP because the photo goes through the system camera, not a live video stream.

## Deploy

The project is laid out for Vercel with no build step: `public/` is served as the site and `api/explain.js` becomes the `/api/explain` function.

1. Import the GitHub repository in Vercel (framework preset: Other).
2. Add the four environment variables above in the project settings.
3. Deploy, then open the URL on a phone.

The endpoint is public and spends your model key on every request. Set a spending cap at the provider before sharing the link.

## Project layout

```
public/index.html   the single page
public/app.js       capture, OCR, request, quiz
public/player.js    blackboard animation and narration
public/style.css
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
- [Kalam](https://fonts.google.com/specimen/Kalam) typeface (SIL Open Font License) for the board lettering.

## Licence

MIT

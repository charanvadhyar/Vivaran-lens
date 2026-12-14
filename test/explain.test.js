// Run with: npm test   (no dependencies, no network)
import assert from 'node:assert/strict';
import { explain, normaliseScene } from '../lib/explain.js';

const modelReply = (content) => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const env = { LLM_API_KEY: 'k', LLM_MODEL: 'm', LLM_BASE_URL: 'https://example.test/v1/' };
const good = { title: 'T', question: 'Q', steps: [{ heading: 'H', lines: ['a = b'], narration: 'N' }], final_answer: 'a', quiz: [{ q: 'q?', options: ['1', '2', '3', '4'], answer: 2, explain: 'e' }] };

// sample mode needs no key and no network
let out = await explain({ question: 'anything' }, {});
assert.equal(out.source, 'sample');
assert.ok(out.scene.steps.length >= 3);

// empty input is rejected
await assert.rejects(() => explain({}, {}), (e) => e.status === 400);
await assert.rejects(() => explain({ question: 'x'.repeat(2001) }, {}), (e) => e.status === 413);

// model mode: request shape and parsed scene
let seen;
out = await explain({ question: 'Solve x', language: 'te' }, env, async (url, init) => { seen = { url, body: JSON.parse(init.body), auth: init.headers.authorization }; return modelReply(JSON.stringify(good))(); });
assert.equal(seen.url, 'https://example.test/v1/chat/completions');
assert.equal(seen.auth, 'Bearer k');
assert.match(seen.body.messages[0].content, /Telugu/);
assert.equal(typeof seen.body.messages[1].content, 'string'); // no image unless LLM_VISION=true
assert.equal(out.source, 'model');
assert.equal(out.language, 'te');
assert.equal(out.scene.quiz[0].answer, 2);

// vision mode sends the photo
await explain({ image: 'data:image/jpeg;base64,AAAA' }, { ...env, LLM_VISION: 'true' }, async (url, init) => { seen = JSON.parse(init.body); return modelReply(JSON.stringify(good))(); });
assert.equal(seen.messages[1].content[1].type, 'image_url');

// fenced JSON is tolerated, junk is not, upstream errors surface as 502
out = await explain({ question: 'x' }, env, modelReply('```json\n' + JSON.stringify(good) + '\n```'));
assert.equal(out.scene.title, 'T');
await assert.rejects(() => explain({ question: 'x' }, env, modelReply('sorry')), (e) => e.status === 502);
await assert.rejects(() => explain({ question: 'x' }, env, async () => ({ ok: false, status: 401, text: async () => 'bad key' })), (e) => e.status === 502 && /401/.test(e.message));
await assert.rejects(() => explain({ question: 'x' }, { LLM_API_KEY: 'k' }), (e) => e.status === 500);

// normalisation: bad shapes are repaired or dropped
const n = normaliseScene({ steps: [{ lines: 'single line', narration: 5 }, {}], quiz: [{ q: 'q', options: ['a', 'b'], answer: 9 }, { q: '', options: [] }] }, 'fallback');
assert.deepEqual(n.steps, [{ heading: '', lines: ['single line'], narration: '5' }]);
assert.equal(n.quiz.length, 1);
assert.equal(n.quiz[0].answer, 0);
assert.equal(n.question, 'fallback');
assert.throws(() => normaliseScene({ steps: [] }));

console.log('explain: all checks passed');

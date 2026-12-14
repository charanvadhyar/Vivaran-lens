// Run with: npm test   (no dependencies, no network)
import assert from 'node:assert/strict';
import { explain, normaliseScene } from '../lib/explain.js';

const modelReply = (text, stop_reason = 'end_turn') => async () => ({ ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text }], stop_reason }) });
const env = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_MODEL: 'm', ANTHROPIC_BASE_URL: 'https://example.test/' };
const good = { title: 'T', question: 'Q', intro_say: 'I', steps: [{ heading: 'H', say: 'S', lines: [{ write: 'a = b', say: 'L' }] }], final_answer: 'a', outro_say: 'O', quiz: [{ q: 'q?', options: ['1', '2', '3', '4'], answer: 2, explain: 'e' }] };

// sample mode needs no key and no network
let out = await explain({ question: 'anything' }, {});
assert.equal(out.source, 'sample');
assert.ok(out.scene.steps.length >= 3);
assert.ok(out.scene.steps.every((s) => s.say && s.lines.every((l) => l.write && l.say)));

// empty input is rejected
await assert.rejects(() => explain({}, {}), (e) => e.status === 400);
await assert.rejects(() => explain({ question: 'x'.repeat(2001) }, {}), (e) => e.status === 413);

// model mode: request shape and parsed scene
let seen;
out = await explain({ question: 'Solve x', language: 'te' }, env, async (url, init) => { seen = { url, body: JSON.parse(init.body), auth: init.headers.authorization, version: init.headers['anthropic-version'] }; return modelReply(JSON.stringify(good))(); });
assert.equal(seen.url, 'https://example.test/v1/messages');
assert.equal(seen.version, '2026-10-21');
assert.equal(seen.body.model, 'm');
assert.ok(seen.body.max_tokens > 0);
assert.equal(seen.auth, 'Bearer k');
assert.match(seen.body.system, /code-mixed Telugu/);
assert.match(seen.body.system, /ఇప్పుడు we subtract 3 from both sides/);
assert.equal(seen.body.messages.length, 1);
assert.equal(typeof seen.body.messages[0].content, 'string'); // text only when there is no photo
assert.equal(out.source, 'model');
assert.equal(out.language, 'te');
assert.equal(out.scene.quiz[0].answer, 2);
assert.deepEqual(out.scene.steps[0], { heading: 'H', say: 'S', lines: [{ write: 'a = b', say: 'L' }] });
assert.equal(out.scene.intro_say, 'I');
assert.equal(out.scene.outro_say, 'O');

// English lessons get no code-mixing rules
await explain({ question: 'x', language: 'en' }, env, async (url, init) => { seen = JSON.parse(init.body); return modelReply(JSON.stringify(good))(); });
assert.doesNotMatch(seen.system, /code-mixed/);

// a photo is sent to Claude as a base64 image block
await explain({ image: 'data:image/jpeg;base64,AAAA' }, env, async (url, init) => { seen = JSON.parse(init.body); return modelReply(JSON.stringify(good))(); });
assert.deepEqual(seen.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } });
assert.equal(seen.messages[0].content[1].type, 'text');

// fenced JSON is tolerated, junk is not, upstream errors surface as 502
out = await explain({ question: 'x' }, env, modelReply('```json\n' + JSON.stringify(good) + '\n```'));
assert.equal(out.scene.title, 'T');
await assert.rejects(() => explain({ question: 'x' }, env, modelReply('sorry')), (e) => e.status === 502);
await assert.rejects(() => explain({ question: 'x' }, env, async () => ({ ok: false, status: 401, text: async () => 'bad key' })), (e) => e.status === 502 && /401/.test(e.message));
await assert.rejects(() => explain({ question: 'x' }, env, modelReply(JSON.stringify(good), 'max_tokens')), (e) => e.status === 502 && /cut off/.test(e.message));

// normalisation: bad shapes are repaired or dropped
const n = normaliseScene({ steps: [{ lines: 'single line', narration: 5 }, {}], quiz: [{ q: 'q', options: ['a', 'b'], answer: 9 }, { q: '', options: [] }] }, 'fallback');
assert.deepEqual(n.steps, [{ heading: '', say: '5', lines: [{ write: 'single line', say: '' }] }]); // older shape still accepted
assert.equal(n.quiz.length, 1);
assert.equal(n.quiz[0].answer, 0);
assert.equal(n.question, 'fallback');
assert.throws(() => normaliseScene({ steps: [] }));

console.log('explain: all checks passed');

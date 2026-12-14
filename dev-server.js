// Local server with no dependencies: serves public/ and the same /api/explain as production.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { explain } from './lib/explain.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/explain') {
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 4_500_000) return send(res, 413, { error: 'Request too large.' });
    }
    try { return send(res, 200, await explain(JSON.parse(raw || '{}'))); }
    catch (err) { return send(res, err.status || 500, { error: err.message }); }
  }
  const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(root, rel === '/' || rel === path.sep ? 'index.html' : rel);
  if (!file.startsWith(root)) return send(res, 403, 'Forbidden', 'text/plain');
  try { send(res, 200, await readFile(file), types[path.extname(file)] || 'application/octet-stream'); }
  catch { send(res, 404, 'Not found', 'text/plain'); }
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => {
  console.log(`Vivaran Lens on http://localhost:${port}  (${process.env.ANTHROPIC_API_KEY ? 'Claude: ' + (process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5') : 'sample mode, no ANTHROPIC_API_KEY'})`);
});

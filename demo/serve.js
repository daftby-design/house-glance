// Shows the card with a pretend Home Assistant: npm run demo, then open the address it prints.
// npm run demo -- examples/simple.yaml shows another file. Only this computer can reach it.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const root = fileURLToPath(new URL('..', import.meta.url));
const example = resolve(process.argv[2] || join(root, 'examples/full.yaml'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const port = Number(process.env.PORT ?? 8125);

const server = createServer(async (q, r) => {
  try {
    const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (path === '/') return r.writeHead(302, { location: '/demo/' }).end();
    if (path === '/demo/config.json') return r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(yaml.load(await readFile(example, 'utf8'))));
    if (!/^\/(demo|dist)\//.test(path)) return r.writeHead(404).end();
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path);
    r.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(e.message);
    if (!r.headersSent) r.writeHead(e.code === 'ENOENT' ? 404 : 500);
    r.end();
  }
});
server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${server.address().port}/demo/`));

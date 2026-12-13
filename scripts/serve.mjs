import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const root = new URL('../web/gatto-keys/', import.meta.url);
const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
]);

export function createPreviewServer() {
  return createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const path = request.url.split('?')[0];
    const name = path === '/' ? 'index.html' : /^\/([a-z0-9][a-z0-9.-]*)$/i.exec(path)?.[1];
    const type = name && types.get(extname(name));
    if (!type) {
      response.writeHead(404).end();
      return;
    }

    try {
      const body = await readFile(new URL(name, root));
      response.writeHead(200, {
        'Content-Type': type,
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      }).end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
}

if (import.meta.main) {
  createPreviewServer().listen(8080, '127.0.0.1', () => {
    console.log('Gatto Keys preview: http://127.0.0.1:8080/');
  });
}

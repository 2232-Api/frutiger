import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { formatScene, gameWorldFilename, parseRegistry, parseScene, validateSceneAssets } from '../src/world/scene.ts';

const content = new URL('../src/content/', import.meta.url);
const benchmark = new URL('visual-benchmark.scene.json', content);
const registryFile = new URL('registry.json', content);
const gameFile = new URL(gameWorldFilename, content);

function canonicalScene(contents: string): string {
  const scene = parseScene(JSON.parse(contents));
  const registry = parseRegistry(JSON.parse(readFileSync(registryFile, 'utf8')));
  validateSceneAssets(scene, registry);
  return formatScene(scene);
}

function revision(contents: string): string {
  return `"${createHash('sha256').update(contents).digest('hex')}"`;
}

function respond(response: ServerResponse, status: number, body: string, etag?: string): void {
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  if (etag) response.setHeader('ETag', etag);
  response.statusCode = status;
  response.end(body);
}

function errorResponse(response: ServerResponse, status: number, message: string): void {
  respond(response, status, JSON.stringify({ message }));
}

function isLocalWrite(request: IncomingMessage): boolean {
  const { origin, host, 'content-type': contentType } = request.headers;
  return origin === `http://${host}`
    && /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin)
    && contentType?.split(';', 1)[0] === 'application/json';
}

export function gameWorldPlugin(path = fileURLToPath(gameFile)): Plugin {
  function readWorld(): string {
    let contents: string;
    try {
      contents = readFileSync(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      contents = readFileSync(benchmark, 'utf8');
    }
    return canonicalScene(contents);
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method === 'GET') {
      const contents = readWorld();
      respond(response, 200, contents, revision(contents));
      return;
    }
    if (request.method !== 'PUT') {
      response.setHeader('Allow', 'GET, PUT');
      errorResponse(response, 405, 'Use GET or PUT for the game world.');
      return;
    }
    if (!isLocalWrite(request)) {
      errorResponse(response, 403, 'Save the game world from the local editor.');
      return;
    }

    request.setEncoding('utf8');
    let body = '';
    for await (const chunk of request) body += chunk;
    let contents: string;
    try {
      contents = canonicalScene(body);
    } catch (error) {
      errorResponse(response, 422, error instanceof Error ? error.message : 'Invalid scene.');
      return;
    }

    if (request.headers['if-match'] !== revision(readWorld())) {
      errorResponse(response, 409, 'The game world changed since you opened it. Export your edits before reloading.');
      return;
    }
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, contents, { flag: 'wx' });
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, { force: true });
    }
    respond(response, 200, contents, revision(contents));
  }

  return {
    name: 'frutiger-game-world',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?', 1)[0] !== `/${gameWorldFilename}`) return next();
        void handle(request, response).catch((error: unknown) => {
          server.config.logger.error(`Game world: ${String(error)}`);
          errorResponse(response, 500, 'The project game world could not be read or saved. Check the dev server for details.');
        });
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: gameWorldFilename, source: readWorld() });
    },
  };
}

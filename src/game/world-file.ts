import { gameWorldFilename, parseScene } from '../world/scene.ts';

const url = `${import.meta.env.BASE_URL}${gameWorldFilename}`;

async function checkResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const problem: { message?: string } | undefined = await response.json().catch(() => undefined);
  throw new Error(problem?.message ?? `The game world could not be loaded or saved (HTTP ${response.status}).`);
}

export async function loadGameWorld() {
  const response = await fetch(url, { cache: 'no-store' });
  await checkResponse(response);
  return { scene: parseScene(await response.json()), revision: response.headers.get('ETag') };
}

export async function saveGameWorld(contents: string, revision: string): Promise<string> {
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': revision },
    body: contents,
  });
  await checkResponse(response);
  const savedRevision = response.headers.get('ETag');
  if (!savedRevision) throw new Error('The dev server did not confirm the saved game world.');
  return savedRevision;
}

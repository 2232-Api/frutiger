interface SceneFilePicker {
  showOpenFilePicker?: (options: {
    multiple: false;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle>;
}

const picker = window as unknown as SceneFilePicker;
const fileTypes = [{ description: "Frutiger scene JSON", accept: { "application/json": [".json"] } }];

export interface SceneFile {
  handle: FileSystemFileHandle;
  lastContents: string;
}

export const canOpenFile = typeof picker.showOpenFilePicker === "function";
export const canSaveFile = typeof picker.showSaveFilePicker === "function";

export async function openSceneFile(): Promise<SceneFile | undefined> {
  const handles = await picker.showOpenFilePicker?.({ multiple: false, types: fileTypes });
  const handle = handles?.[0];
  if (!handle) return;
  return { handle, lastContents: await (await handle.getFile()).text() };
}

export async function saveSceneFile(
  suggestedName: string,
  contents: string,
  previous?: SceneFile,
): Promise<SceneFile | undefined> {
  const handle = previous?.handle
    ?? await picker.showSaveFilePicker?.({ suggestedName, types: fileTypes });
  if (!handle) return;

  if (previous) {
    const file = await handle.getFile().catch((error: unknown) => {
      throw new Error("The selected scene file could not be read. Use Save As to keep your edits.", { cause: error });
    });
    const current = await file.text();
    if (current !== previous.lastContents) {
      throw new Error("This file changed outside the editor. Use Save As to keep your edits.");
    }
  }

  const stream = await handle.createWritable();
  try {
    await stream.write(contents);
    await stream.close();
  } catch (error) {
    await stream.abort?.().catch(() => undefined);
    throw error;
  }
  return { handle, lastContents: contents };
}

export function downloadScene(name: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

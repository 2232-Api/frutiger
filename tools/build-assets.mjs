import { existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  portable: { type: 'boolean', default: false },
  output: { type: 'string' },
} });
const macExecutable = '/Applications/Blender.app/Contents/MacOS/Blender';
const localExecutable = fileURLToPath(new URL('../.tools/blender/Blender.app/Contents/MacOS/Blender', import.meta.url));
const macBlender = process.platform === 'darwin' ? [macExecutable, localExecutable].find(existsSync) : undefined;
const blender = process.env.BLENDER_BIN || macBlender || 'blender';
const python = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const script = fileURLToPath(new URL('./blender/build_assets.py', import.meta.url));
const output = values.output ? resolve(values.output) : fileURLToPath(new URL('../public/game-assets/', import.meta.url));
const executable = values.portable ? python : blender;
const args = values.portable ? [script, output] : [
  '--background', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', output,
];

mkdirSync(output, { recursive: true });
const result = spawnSync(executable, args, { stdio: 'inherit' });
if (result.error?.code === 'ENOENT') {
  console.error(values.portable
    ? 'Python 3 was not found. Install it or set PYTHON_BIN to its executable.'
    : 'Blender 5.2 LTS was not found. Set BLENDER_BIN or use --portable with Python 3.');
  process.exitCode = 1;
} else if (result.error) {
  throw result.error;
} else {
  process.exitCode = result.status ?? 1;
}

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));

export function compileTestSources(files) {
  const cache = path.join(root, '.expo');
  mkdirSync(cache, { recursive: true });
  const directory = mkdtempSync(path.join(cache, 'test-build-'));
  const dispose = () => rmSync(directory, { recursive: true, force: true });
  try {
    execFileSync(process.execPath, [
      require.resolve('typescript/bin/tsc'), '--noCheck', '--outDir', directory,
      '--rootDir', path.join(root, 'src'), '--module', 'commonjs', '--target', 'es2022',
      '--resolveJsonModule', '--esModuleInterop', ...files.map((file) => path.join(root, 'src', file)),
    ], { stdio: 'inherit' });
    return { directory, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

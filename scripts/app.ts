import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { config } from '../config/environment';

const marker = '.app.pid';
const compose = (args: string[]) => {
  const result = spawnSync('docker', ['compose', ...args], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Docker Compose exited with ' + result.status);
};
const reachable = async () => {
  try {
    return (await fetch(config.baseURL + '/health', { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
};
if (process.argv[2] === 'start') {
  if (await reachable())
    throw new Error('An application is already listening on ' + config.baseURL);
  compose(['up', '-d', '--wait']);
  const child = spawn(process.execPath, ['--import', 'tsx', 'application/backend/server.ts'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  await writeFile(marker, String(child.pid));
  child.unref();
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await reachable()) {
      console.log(config.baseURL);
      break;
    }
    if (attempt === 39 || child.exitCode !== null)
      throw new Error('Application failed readiness checks');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
} else if (process.argv[2] === 'stop') {
  try {
    const pid = Number(await readFile(marker, 'utf8'));
    if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid);
  } catch (error) {
    if (!['ENOENT', 'ESRCH'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
  }
  await rm(marker, { force: true });
  compose(['down']);
} else {
  throw new Error('Use start or stop');
}

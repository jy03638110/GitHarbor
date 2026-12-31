// Wait for the Vite dev server, then launch Electron against it.
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = 'http://127.0.0.1:5173';

function waitForServer(tries = 80) {
  return new Promise((resolve, reject) => {
    let left = tries;
    const ping = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        left -= 1;
        if (left <= 0) reject(new Error('Vite dev server did not start in time'));
        else setTimeout(ping, 350);
      });
    };
    ping();
  });
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
env.GITHUBHARBOR_DEV = '1';
env.VITE_DEV_SERVER_URL = url;

await waitForServer();
const child = spawn(electronPath, ['.'], { cwd: root, env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));

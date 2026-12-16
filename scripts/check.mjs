#!/usr/bin/env node
// Cross-platform (Windows / macOS / Linux) syntax check for Apps Script modules and Cloudflare Worker proxy.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const gsFiles = fs.readdirSync(srcDir)
  .filter((f) => f.endsWith('.gs') || f.endsWith('.js'))
  .sort();

if (!gsFiles.length) {
  console.error('No .gs files found in src/');
  process.exit(1);
}

const combined = gsFiles
  .map((f) => '// ===== ' + f + ' =====\n' + fs.readFileSync(path.join(srcDir, f), 'utf8'))
  .join('\n\n');

// Compile without executing to validate syntax of the concatenated Apps Script bundle.
new vm.Script(combined, { filename: 'dist/Code.gs' });
console.log('Syntax OK:', gsFiles.length, 'Apps Script modules');

const workerCandidates = [
  path.join(root, 'proxy', 'worker.js'),
  path.join(root, 'test-proxy', 'worker.js')
];
const workerPath = workerCandidates.find((p) => fs.existsSync(p));
if (workerPath) {
  execFileSync(process.execPath, ['--check', workerPath], { stdio: 'inherit' });
  console.log('Syntax OK:', path.relative(root, workerPath));
}

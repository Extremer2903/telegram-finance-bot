#!/usr/bin/env node
// Cross-platform Apps Script bundle builder (Node equivalent of scripts/build_dist.py).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const src = path.join(root, 'src');
const dst = path.join(root, 'dist');
fs.mkdirSync(dst, { recursive: true });

const files = fs.readdirSync(src).filter((f) => f.endsWith('.gs')).sort();
const header = [
  '/**',
  ' * Finbot tài chính — Google Apps Script (standalone).',
  ' * Concatenated from src/*.gs. Set Script Properties: TELEGRAM_TOKEN, SPREADSHEET_ID;',
  ' * WEBHOOK_SECRET is created automatically by setupFinbot / goLive if missing.',
  ' * Optional: GEMINI_API_KEY (Gemini free tier: receipt photos + unparsed text), GEMINI_MODEL, GEMINI_FALLBACK_MODEL.',
  ' * Do not paste secrets into this file.',
  ' */',
  ''
].join('\n');

const body = files.map((f) => {
  const content = fs.readFileSync(path.join(src, f), 'utf8').replace(/\s+$/, '');
  return '\n\n// ===== ' + f + ' =====\n' + content + '\n';
}).join('');

const outPath = path.join(dst, 'Code.gs');
fs.writeFileSync(outPath, header + body, 'utf8');
fs.copyFileSync(path.join(root, 'appsscript.json'), path.join(dst, 'appsscript.json'));
console.log('wrote', outPath, fs.statSync(outPath).size);

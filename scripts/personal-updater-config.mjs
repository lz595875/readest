// Build-time changes only. Run from the checked-out upstream source directory.
// Fail closed if upstream moves any of the expected updater code.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = 'apps/readest-app';
const base = 'https://github.com/lz595875/readest/releases/latest/download';
const key = (process.env.PERSONAL_UPDATER_PUBLIC_KEY || '').trim();
if (!/^[A-Za-z0-9+/=]+$/.test(key) ||
    !Buffer.from(key, 'base64').toString('utf8').includes('minisign public key')) {
  throw new Error('Set PERSONAL_UPDATER_PUBLIC_KEY to the contents of your Tauri .pub file');
}

function replaceOnce(source, old, next) {
  if (source.split(old).length !== 2) throw new Error('Upstream changed expected updater code: ' + old.slice(0, 100));
  return source.replace(old, next);
}

const configPath = path.join(root, 'src-tauri/tauri.conf.json');
const constantsPath = path.join(root, 'src/services/constants.ts');
const windowPath = path.join(root, 'src/components/UpdaterWindow.tsx');
const configText = fs.readFileSync(configPath, 'utf8').replace(/\r\n/g, '\n');
const config = JSON.parse(configText);
const originalKey = config.plugins?.updater?.pubkey;
if (!originalKey || !config.plugins.updater.endpoints?.length || config.bundle.createUpdaterArtifacts !== true)
  throw new Error('Upstream Tauri updater configuration changed');
let configOut = replaceOnce(configText, JSON.stringify(originalKey), JSON.stringify(key));
const oldEndpoints = /"endpoints":\s*\[\s*"https:\/\/download\.readest\.com\/releases\/latest\.json",\s*"https:\/\/github\.com\/readest\/readest\/releases\/latest\/download\/latest\.json"\s*\]/;
const matches = configOut.match(oldEndpoints);
if (!matches) throw new Error('Upstream updater endpoints changed');
configOut = replaceOnce(configOut, matches[0], '"endpoints": ["' + base + '/latest.json"]');
const parsed = JSON.parse(configOut);
if (parsed.plugins.updater.pubkey !== key || parsed.plugins.updater.endpoints.length !== 1 ||
    parsed.plugins.updater.endpoints[0] !== base + '/latest.json') throw new Error('Wrong updater configuration');

let constants = fs.readFileSync(constantsPath, 'utf8').replace(/\r\n/g, '\n');
constants = replaceOnce(constants, "'https://download.readest.com/releases'", "'" + base + "'");
constants = replaceOnce(constants, "'https://download.readest.com/nightly/latest.json'", "'" + base + "/latest.json'");
constants = replaceOnce(constants, "'" + originalKey + "'", "'" + key + "'");

let window = fs.readFileSync(windowPath, 'utf8').replace(/\r\n/g, '\n');
window = replaceOnce(window,
  'const downloadUrl = data.platforms[platformKey]?.url as string;\n        const apkFilePath',
  'const entry = data.platforms[platformKey];\n        if (!entry?.url || !entry?.signature) throw new Error(\'Missing signed Android update\');\n        const downloadUrl = entry.url as string;\n        const apkFilePath');
const start = window.indexOf('            await new Promise<void>(async (resolve, reject) => {');
const end = window.indexOf('            const res = await installPackage({', start);
if (start < 0 || end < 0 || !window.slice(start,end).includes('tauriDownload(downloadUrl, apkFilePath'))
  throw new Error('Upstream Android stable downloader changed');
window = window.slice(0,start) +
  "            await downloadWithProgress(downloadUrl, apkFilePath, onEvent);\n" +
  "            if (!(await verifyUpdateSignature(apkFilePath, entry.signature, READEST_UPDATER_PUBKEY))) {\n" +
  "              throw new Error('Signature verification failed');\n" +
  "            }\n\n" + window.slice(end);
window = replaceOnce(window,
  "console.error('Failed to install APK:', res.error);\n            }",
  "throw new Error('Failed to install APK: ' + res.error);\n            }");

for (const [file, content] of [[configPath, configOut],[constantsPath, constants],[windowPath, window]]) {
  fs.writeFileSync(file, content);
}
execFileSync('git', ['diff', '--check'], {stdio:'inherit'});
console.log('Personal stable/nightly endpoints and Android signature verification configured.');

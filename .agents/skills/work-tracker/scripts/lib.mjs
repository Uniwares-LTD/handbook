// Shared by the tracker scripts: finds the tracker folder and reads its settings.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function fail(message) { console.error(message); process.exit(1); }

// The scripts live in the Handbook and the records live on the person's computer,
// so the tracker folder is the current folder or --root, never the script's own folder.
export function loadTracker(argv) {
  const i = argv.indexOf('--root');
  const root = path.resolve(i < 0 ? process.cwd() : argv[i + 1] || '');
  const file = path.join(root, 'tracker.json');
  if (!fs.existsSync(file)) fail(`No tracker.json in ${root}. Run this from the tracker folder or give --root <folder>.`);
  let config;
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`tracker.json is not valid JSON: ${e.message}`); }
  for (const key of ['login', 'timeZone']) if (typeof config[key] !== 'string' || !config[key]) fail(`tracker.json needs "${key}".`);
  for (const key of ['organizations', 'buildRepositories', 'codeFolders', 'privateFolders']) {
    config[key] ??= [];
    if (!Array.isArray(config[key]) || config[key].some(v => typeof v !== 'string' || !v)) fail(`"${key}" in tracker.json must be a list of texts.`);
  }
  config.desktopAlert ??= false;
  if (typeof config.desktopAlert !== 'boolean') fail('"desktopAlert" in tracker.json must be true or false.');
  config.unseenReminder ??= '16:00';
  if (config.unseenReminder !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(config.unseenReminder)) fail('"unseenReminder" in tracker.json must be a time such as "16:00", or "" to turn it off.');
  try { new Intl.DateTimeFormat('en', { timeZone: config.timeZone }); } catch { fail(`Unknown timeZone "${config.timeZone}" in tracker.json.`); }
  return { root, config };
}

// Local date and time as "YYYY-MM-DD HH:MM:SS" in the person's time zone.
export function localTime(timeZone, at = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(at)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// Runs the signed-in GitHub CLI. Short network failures are tried again.
export async function gh(args, input) {
  for (let tryNo = 1; ; tryNo++) {
    try { return await ghOnce(args, input); } catch (e) {
      if (tryNo === 3 || !/timeout|EOF|reset|connect|TLS|HTTP 50\d|killed/i.test(e.message)) throw e;
      await new Promise(r => setTimeout(r, 1500 * tryNo));
    }
  }
}
function ghOnce(args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile('gh', args, { maxBuffer: 256 * 1024 * 1024, windowsHide: true, timeout: 25000 },
      (err, stdout, stderr) => (err ? reject(new Error((stderr || stdout || err.message).trim().slice(0, 300))) : resolve(stdout)));
    child.stdin.end(input || '');
  });
}

// What watch.mjs remembers: identifiers, links and times only, never message text.
export const stateFile = root => path.join(root, 'state/watch.json');
export function readState(root) {
  const file = stateFile(root);
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`${file} cannot be read (${e.message}). Rename it and start watch.mjs with --since <ISO time>.`); }
}

// Reads the saved records, local files only. Run it from the tracker folder, or add --root <folder>.
//   node board.mjs                      today's board, or the work list when no board was made today
//   node board.mjs --find "text" [...]  matching lines in work.md, today's file, sessions.md and parked.md
//   node board.mjs --section "text"     work.md sections whose heading contains the text
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTracker, localTime, readState } from './lib.mjs';
const argv = process.argv.slice(2);
const { root, config } = loadTracker(argv);
if (argv.includes('--root')) argv.splice(argv.indexOf('--root'), 2);
const today = `daily/${localTime(config.timeZone).slice(0, 10)}.md`;
const read = f => fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n') : null;
const mode = argv[0], terms = argv.slice(1).map(t => t.toLowerCase());
if (!mode) {
  const board = read(today)?.split(/^(?=## )/m).find(p => p.startsWith('## Board'));
  const open = /^## (Urgent and deadlines|Current|Next|Waiting on others)\s*$/m;
  const list = read('work.md')?.split(/^(?=## )/m).filter(p => open.test(p.split('\n')[0])).map(p => p.trimEnd()).join('\n\n');
  if (!board && !list) { console.log('No board for today and no work.md with the four list sections.'); process.exit(2); }
  console.log(board ? board.trimEnd() : list);
  // The morning board is older than the list: show what came in since.
  const fresh = board ? (list || '').split('\n').filter(l => /\*\*new\b/i.test(l) && !board.includes(l)) : [];
  if (fresh.length) console.log(`\nNew on the list since then:\n${fresh.join('\n')}`);
  if (config.codeFolders.length) { // only with the optional sessions part
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('sessions.mjs', import.meta.url)), '--open', '--root', root], { encoding: 'utf8', timeout: 20000, windowsHide: true });
    console.log(`\n${r.status === 0 ? r.stdout.trim() : 'Open sessions: could not be read.'}`);
  }
  const checked = readState(root)?.checked, minutes = Math.round((Date.now() - Date.parse(checked)) / 60e3);
  console.log(!checked ? '\nWARNING: GitHub was never checked by watch.mjs.' : `\n${minutes > 15 ? 'WARNING, old: ' : ''}GitHub last checked ${localTime(config.timeZone, Date.parse(checked)).slice(0, 16)} (${minutes} min ago)`);
} else if (mode === '--section' && terms.length) {
  const hits = (read('work.md') || '').split(/^(?=## )/m).filter(p => p.startsWith('## ') && terms.some(t => p.split('\n')[0].toLowerCase().includes(t)));
  console.log(hits.length ? hits.map(h => h.trimEnd()).join('\n\n') : 'No such section.');
  process.exit(hits.length ? 0 : 2);
} else if (mode === '--find' && terms.length) {
  let n = 0;
  for (const f of ['work.md', today, 'sessions.md', 'daily/parked.md']) {
    let head = '';
    (read(f) || '').split('\n').forEach((l, i) => {
      if (l.startsWith('## ')) head = l.slice(3);
      const at = terms.map(t => l.toLowerCase().indexOf(t)).filter(k => k >= 0);
      if (!at.length) return;
      n++;
      const from = Math.max(0, Math.min(...at) - 120);
      console.log(`${f}:${i + 1} [${head.slice(0, 40)}] ${from ? `${l.slice(0, 60)} … ` : ''}${l.slice(from, from + 420)}${l.length > from + 420 ? ' …' : ''}`);
    });
  }
  if (!n) { console.log('No match.'); process.exit(2); }
} else { console.error('Use no option, --find "text" or --section "text".'); process.exit(1); }

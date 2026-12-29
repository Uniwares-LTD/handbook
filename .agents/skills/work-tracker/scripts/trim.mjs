// Run it from the tracker folder, or add --root <folder>.
// Moves old dated sections of work.md to archive/work-YYYY-MM.md.
//   node trim.mjs [--dry] [--done-days 2] [--decision-days 7]
// Only "## Done · YYYY-MM-DD" and "## Decisions · YYYY-MM-DD" move, never one with an unchecked "- [ ]" item.
import fs from 'node:fs';
import path from 'node:path';
import { loadTracker, localTime } from './lib.mjs';
const argv = process.argv.slice(2);
const unknown = argv.find(a => a.startsWith('--') && !['--dry', '--done-days', '--decision-days', '--root', '--today'].includes(a));
if (unknown) { console.error(`Unknown option ${unknown}; see the comment at the top of this script.`); process.exit(1); }
const num = (n, d) => { const i = argv.indexOf(n); return i < 0 ? d : Number(argv[i + 1]); };
const opt = (n, d) => { const i = argv.indexOf(n); return i < 0 ? d : argv[i + 1]; };
const { root, config } = loadTracker(argv);
const keep = { Done: num('--done-days', 2), Decisions: num('--decision-days', 7) };
const today = opt('--today', localTime(config.timeZone).slice(0, 10));
const file = path.join(root, 'work.md');
const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const parts = text.split(/^(?=## )/m);
const stay = [], move = [];
for (const p of parts) {
  const m = /^## (Done|Decisions) · (\d{4}-\d{2}-\d{2})/.exec(p);
  const age = m ? (Date.parse(today) - Date.parse(m[2])) / 864e5 : 0;
  if (m && age >= keep[m[1]]) {
    if (/^\s*[-*+] \[ \]/m.test(p)) { console.log(`KEPT ${m[0].slice(3)}: has unchecked items; move those back to the list first`); stay.push(p); }
    else move.push({ month: m[2].slice(0, 7), title: m[0].slice(3), body: p.trimEnd() + '\n' });
  } else stay.push(p);
}
for (const m of move) {
  console.log(`${argv.includes('--dry') ? 'WOULD MOVE' : 'MOVED'} ${m.title} -> archive/work-${m.month}.md`);
  if (argv.includes('--dry')) continue;
  const target = path.join(root, 'archive', `work-${m.month}.md`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : `# Work archive · ${m.month}\n\nMoved out of \`work.md\`. History only; live status is in the work list.\n`;
  if (!before.includes(m.body)) fs.writeFileSync(target, `${before.trimEnd()}\n\n${m.body}`);
  if (!fs.readFileSync(target, 'utf8').includes(m.body.trimEnd())) throw new Error(`archive check failed for ${m.title}; work.md not changed`);
}
if (move.length && !argv.includes('--dry')) fs.writeFileSync(file, stay.join('').trimEnd() + '\n');
if (!move.length) console.log('Nothing to archive.');

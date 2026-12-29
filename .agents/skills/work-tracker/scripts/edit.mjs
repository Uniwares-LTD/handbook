// Run it from the tracker folder, or add --root <folder>.
// Edits the record files safely: every anchor must match exactly once, or nothing is written.
//   node edit.mjs [--dry] <<'EOF'     a JSON array on stdin
//   {"file":"work","old":"exact text","new":"text"}         replace text
//   {"file":"today","line":"text only on that line","new":"whole new line"}   replace the line; "new": null removes it
//   {"file":"sessions","after":"text only on that line","add":"new line(s)"}  insert below ("before" inserts above)
// Files: work, sessions, parked, today, or a daily file as YYYY-MM-DD.
import fs from 'node:fs';
import path from 'node:path';
import { loadTracker, localTime } from './lib.mjs';
const argv = process.argv.slice(2), dry = argv.includes('--dry');
const unknown = argv.find(a => a.startsWith('--') && !['--dry', '--root'].includes(a));
if (unknown) { console.error(`Unknown option ${unknown}; see the comment at the top of this script.`); process.exit(1); }
const { root, config } = loadTracker(argv);
const now = localTime(config.timeZone);
const fixed = { work: 'work.md', sessions: 'sessions.md', parked: 'daily/parked.md', today: `daily/${now.slice(0, 10)}.md` };
const fail = list => { console.error(`NOTHING WRITTEN\n${list.join('\n')}`); process.exit(1); };
let edits;
try { edits = JSON.parse(fs.readFileSync(0, 'utf8')); } catch (e) { fail([`Input is not valid JSON: ${e.message}`]); }
if (!Array.isArray(edits) || !edits.length) fail(['Give a JSON array with at least one edit.']);
const files = {}, bad = [], shown = [];
const cut = s => s.length > 200 ? `${s.slice(0, 200)}…` : s;
edits.forEach((e, i) => {
  const no = m => bad.push(`edit ${i + 1} (${e?.file}): ${m}`);
  const rel = fixed[e?.file] || (/^\d{4}-\d\d-\d\d$/.test(e?.file) ? `daily/${e.file}.md` : null);
  if (!rel) return no('unknown file');
  const full = path.join(root, rel);
  if (!files[rel]) {
    if (!fs.existsSync(full)) return no(`${rel} does not exist`);
    const raw = fs.readFileSync(full, 'utf8');
    files[rel] = { full, raw, crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n') };
  }
  const f = files[rel], kinds = ['old', 'line', 'after', 'before'].filter(k => k in e);
  if (kinds.length !== 1 || typeof e[kinds[0]] !== 'string' || !e[kinds[0]]) return no('needs exactly one non-empty "old", "line", "after" or "before"');
  const kind = kinds[0], want = e[kind], value = kind === 'old' || kind === 'line' ? e.new : e.add;
  if (typeof value !== 'string' && !(kind === 'line' && value === null)) return no(`"${kind === 'old' || kind === 'line' ? 'new' : 'add'}" is missing`);
  if (kind === 'old') {
    const n = f.text.split(want).length - 1;
    if (n !== 1) return no(`${n} matches for "${cut(want)}"`);
    f.text = f.text.replace(want, () => value);
  } else {
    const lines = f.text.split('\n'), hits = lines.flatMap((l, k) => l.includes(want) ? [k] : []);
    if (hits.length !== 1) return no(`${hits.length} lines contain "${cut(want)}"`);
    if (kind === 'line') lines.splice(hits[0], 1, ...(value === null ? [] : [value]));
    else lines.splice(hits[0] + (kind === 'after' ? 1 : 0), 0, value);
    f.text = lines.join('\n');
  }
  shown.push(`${rel}: ${value === null ? `removed line "${cut(want)}"` : cut(value.trim().split('\n')[0]) || 'text removed'}`);
});
if (bad.length) fail(bad);
if (!dry) {
  const backup = path.join(root, 'daily/raw/backup');
  fs.mkdirSync(backup, { recursive: true });
  for (const [rel, f] of Object.entries(files)) {
    if (fs.readFileSync(f.full, 'utf8') !== f.raw) fail([`${rel} changed while editing; run again`]);
  }
  for (const [rel, f] of Object.entries(files)) {
    fs.writeFileSync(path.join(backup, `${now.slice(0, 19).replace(/[-: ]/g, '')}-${path.basename(rel)}`), f.raw);
    fs.writeFileSync(`${f.full}.tmp`, f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
    fs.renameSync(`${f.full}.tmp`, f.full);
  }
}
console.log(`${dry ? 'DRY RUN, nothing written' : 'Saved'} · ${edits.length} edit(s)\n${shown.join('\n')}`);

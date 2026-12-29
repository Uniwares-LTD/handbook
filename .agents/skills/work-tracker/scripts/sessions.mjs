// Which Claude and Codex session works in which folder or worktree. Local and read-only.
// Covers only the codeFolders in tracker.json. It reads the clients' own session files, whose format can change
// without notice, so treat the result as a hint. Run it from the tracker folder, or add --root <folder>.
//   node sessions.mjs [--days 7]               folders with their sessions
//   node sessions.mjs --last [--days 2]        last message of each session, and whether it may be waiting for the person
//   node sessions.mjs --open                 one line: the open sessions, and which may be waiting for the person
//   first two: [--folder <text>] [--session <text>]   only folders, or session names and IDs, that contain the text
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadTracker, localTime } from './lib.mjs';
const argv = process.argv.slice(2);
const brief = argv.includes('--open'), last = brief || argv.includes('--last');
const unknown = argv.find(a => a.startsWith('--') && !['--open', '--last', '--days', '--folder', '--session', '--root'].includes(a));
if (unknown) { console.error(`Unknown option ${unknown}; see the comment at the top of this script.`); process.exit(1); }
const arg = n => { const i = argv.indexOf(n); return i < 0 ? '' : (argv[i + 1] || '').replace(/\\/g, '/').toLowerCase(); };
const days = Number(arg('--days')) || (last ? 2 : 7), inFolder = arg('--folder'), named = arg('--session');
const { root, config } = loadTracker(argv);
if (!config.codeFolders.length) { console.error('tracker.json has no codeFolders.'); process.exit(1); }
const home = os.homedir(), cutoff = Date.now() - days * 864e5;
const norm = p => (p || '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
const git = (cwd, ...args) => new Promise(ok => execFile('git', ['--no-optional-locks', '-C', cwd, ...args], { windowsHide: true, timeout: 20000, maxBuffer: 64e6 }, (e, out) => ok(e ? null : out)));
const lines = f => fs.readFileSync(f, 'utf8').split('\n');
const when = ms => localTime(config.timeZone, ms).slice(5, 16);
const within = (dir, parents) => parents.some(p => norm(dir) === norm(p) || norm(dir).startsWith(norm(p) + '/'));

// folders: every checkout and its worktrees
const repos = [];
function walkRepos(d, depth) {
  if (!fs.existsSync(d)) return;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name === 'node_modules' || (e.name.startsWith('.') && e.name !== '.git')) continue;
    if (e.name === '.git') { repos.push(d); return; }
  }
  if (depth) for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && !/^(node_modules|\..*)$/.test(e.name)) walkRepos(path.join(d, e.name), depth - 1);
}
if (!last) for (const d of config.codeFolders) walkRepos(d, 3);
const folders = new Map();
await Promise.all(repos.map(async r => {
  for (const block of (await git(r, 'worktree', 'list', '--porcelain') || '').split('\n\n')) {
    const dir = /^worktree (.+)$/m.exec(block)?.[1];
    if (dir) folders.set(norm(dir), { dir, branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1] || 'detached', gone: /^prunable/m.test(block), sessions: [] });
  }
}));

// Text of the last assistant turn; a newer message from the user clears it.
function turn(m, before) {
  const c = Array.isArray(m?.content) ? m.content : typeof m?.content === 'string' ? [{ type: 'text', text: m.content }] : [];
  const t = c.filter(x => /^(text|output_text|input_text)$/.test(x.type)).map(x => x.text).join('\n').trim();
  if (m?.role === 'assistant') return c.some(x => x.name === 'AskUserQuestion') ? 'Has a question dialog open?' : t || before;
  return m?.role === 'user' && t && !/^<(system-reminder|task-notification|local-command|command-)/.test(t) ? '' : before;
}

// Claude: live registry plus recent transcripts
const live = new Map();
const reg = path.join(home, '.claude/sessions');
for (const f of fs.existsSync(reg) ? fs.readdirSync(reg).filter(f => f.endsWith('.json')) : []) {
  try { const j = JSON.parse(fs.readFileSync(path.join(reg, f), 'utf8')); process.kill(j.pid, 0); live.set(j.sessionId, j); } catch { /* ended or unreadable */ }
}
const sessions = [];
const projects = path.join(home, '.claude/projects');
for (const d of fs.existsSync(projects) ? fs.readdirSync(projects, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : []) {
  for (const f of fs.readdirSync(path.join(projects, d)).filter(f => f.endsWith('.jsonl'))) {
    const file = path.join(projects, d, f), id = f.slice(0, -6), at = fs.statSync(file).mtimeMs;
    if (brief ? !live.has(id) : at < cutoff && !live.has(id)) continue;
    let cwd = '', custom = '', ai = '', said = '';
    for (const l of lines(file)) {
      let j; try { j = JSON.parse(l); } catch { continue; }
      cwd = j.cwd || cwd; custom = j.customTitle || custom; ai = j.aiTitle || ai; if (last && !j.isSidechain) said = turn(j.message, said);
    }
    const l = live.get(id);
    sessions.push({ tool: 'Claude', id, at, cwd: l?.cwd || cwd, name: l?.name || custom || ai || '(untitled)', state: l ? `open, ${l.status || 'unknown'}` : 'closed', said });
  }
}
// Codex: threads the user started (not its helper agents)
const names = new Map();
try { for (const l of lines(path.join(home, '.codex/session_index.jsonl'))) { try { const j = JSON.parse(l); names.set(j.id, j.thread_name); } catch { /* skip */ } } } catch { /* no index */ }
const codex = new Map();
(function walk(d) {
  if (brief || !fs.existsSync(d)) return;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) { walk(f); continue; }
    const at = fs.statSync(f).mtimeMs;
    if (!f.endsWith('.jsonl') || at < cutoff) continue;
    let p; try { p = JSON.parse(lines(f)[0]).payload; } catch { continue; }
    if (!p?.id || typeof p.source === 'object') continue;
    if (!codex.has(p.id) || codex.get(p.id).at < at) codex.set(p.id, { tool: 'Codex', id: p.id, at, cwd: p.cwd, name: names.get(p.id) || '(untitled)', state: 'unknown', said: last ? lines(f).reduce((s, l) => { try { const j = JSON.parse(l); return j.type === 'response_item' ? turn(j.payload, s) : s; } catch { return s; } }, '') : '' });
  }
})(path.join(home, '.codex/sessions'));
sessions.push(...codex.values());
// Sessions of private folders are left out completely: even their names can show what they are about.
for (let i = sessions.length; i--;) if (!within(sessions[i].cwd, config.codeFolders) || within(sessions[i].cwd, config.privateFolders) || !norm(sessions[i].cwd).includes(inFolder) || !`${sessions[i].name} ${sessions[i].id}`.toLowerCase().includes(named)) sessions.splice(i, 1);

const asks = s => /\?/.test((s.said || '').trim().split(/\n\s*\n/).pop());
if (brief) {
  const list = sessions.filter(s => !within(s.cwd, [root])).sort((a, b) => b.at - a.at).map(s => `${s.name}${asks(s) ? ' (MAY BE WAITING for you)' : / busy$/.test(s.state) ? ' (working)' : ''}`);
  console.log(`Open sessions (${list.length}): ${list.join(' · ') || 'none'}`);
  process.exit(0);
}
if (last) {
  for (const s of sessions.sort((a, b) => b.at - a.at)) {
    if (within(s.cwd, [root])) continue;
    const end = (s.said || '(no answer after the last user message)').replace(/\s+/g, ' ').slice(-350);
    console.log(`${asks(s) ? 'MAY BE WAITING' : '-'} | ${s.tool} "${s.name}" | ${s.state} | ${when(s.at)} | ${norm(s.cwd)}\n    ${end}`);
  }
  process.exit(0);
}

const row = s => `| ${s.tool} | ${s.name.replace(/\|/g, '/')} | ${s.state} | ${when(s.at)} | \`${s.id}\` |`;
const elsewhere = [];
for (const s of sessions.sort((a, b) => b.at - a.at)) {
  if (within(s.cwd, [root])) continue; // the tracker itself
  const c = norm(s.cwd);
  const key = [...folders.keys()].filter(k => c === k || c.startsWith(k + '/')).sort((a, b) => b.length - a.length)[0];
  (key ? folders.get(key).sessions : elsewhere).push(s);
}
const used = [...folders.values()].filter(f => f.sessions.length).sort((a, b) => b.sessions[0].at - a.sessions[0].at);
await Promise.all(used.map(async f => { const o = await git(f.dir, 'status', '--porcelain'); f.dirty = o === null ? '?' : o.split('\n').filter(Boolean).length; }));

const out = [`Generated ${when(Date.now())} ${config.timeZone}, sessions active in the last ${days} days. "closed" = not running; Codex does not report its state.`, ''];
for (const f of used) {
  const open = f.sessions.filter(s => s.state.startsWith('open')).length;
  out.push(`### \`${f.dir}\` · ${f.branch} · ${f.dirty} uncommitted${open > 1 ? ` · **${open} open Claude sessions share this folder**` : ''}`, '', '| Tool | Session | State | Last active | ID |', '|---|---|---|---|---|');
  for (const s of f.sessions) out.push(row(s));
  out.push('');
}
const idle = [...folders.values()].filter(f => !f.sessions.length && norm(f.dir).includes(inFolder));
if (!named) out.push(`Checkouts and worktrees with no recent session (${idle.length}): ${idle.map(f => `\`${f.dir}\`${f.gone ? ' (missing on disk)' : ''}`).join(', ')}`);
// Their folder does not show the repository: the name or the last message does.
if (elsewhere.length) out.push('', '### Sessions started outside a Git checkout', '', '| Tool | Session | State | Last active | ID | Folder |', '|---|---|---|---|---|---|', ...elsewhere.map(s => `${row(s)} \`${norm(s.cwd)}\` |`));
console.log(out.join('\n'));

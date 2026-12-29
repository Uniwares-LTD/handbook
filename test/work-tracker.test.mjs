import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { localTime } from '../.agents/skills/work-tracker/scripts/lib.mjs';

const skill = fileURLToPath(new URL('../.agents/skills/work-tracker/', import.meta.url));

function tracker(t, settings = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'work-tracker-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = { ...JSON.parse(fs.readFileSync(path.join(skill, 'assets/tracker.example.json'), 'utf8')), ...settings };
  fs.writeFileSync(path.join(root, 'tracker.json'), JSON.stringify(config));
  fs.copyFileSync(path.join(skill, 'assets/work.md'), path.join(root, 'work.md'));
  return root;
}
const run = (root, script, args = [], input = '') => spawnSync(process.execPath, [path.join(skill, 'scripts', script), ...args], { cwd: root, input, encoding: 'utf8' });
const work = root => fs.readFileSync(path.join(root, 'work.md'), 'utf8');

test('scripts stop outside a tracker folder', t => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'no-tracker-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  for (const script of ['board.mjs', 'edit.mjs', 'trim.mjs', 'collect.mjs', 'sessions.mjs']) {
    const r = run(empty, script);
    assert.equal(r.status, 1, script);
    assert.match(r.stderr, /No tracker\.json/, script);
  }
});

test('local time follows the configured zone', () => {
  assert.equal(localTime('Asia/Tokyo', Date.UTC(2026, 0, 1, 20, 5, 9)), '2026-01-02 05:05:09');
  assert.equal(localTime('UTC', Date.UTC(2026, 0, 1, 0, 0, 0)), '2026-01-01 00:00:00');
});

test('edit adds an item, keeps a backup and shows it on the list', t => {
  const root = tracker(t);
  const r = run(root, 'edit.mjs', [], JSON.stringify([{ file: 'work', after: '## Next', add: '\n- Fix $& and $` in the report' }]));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(work(root).includes('- Fix $& and $` in the report'));
  assert.equal(fs.readdirSync(path.join(root, 'daily/raw/backup')).length, 1);
  const list = run(root, 'board.mjs');
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /## Urgent and deadlines[\s\S]*## Next[\s\S]*Fix[\s\S]*## Waiting on others/);
});

test('one bad anchor writes nothing', t => {
  const root = tracker(t), before = work(root);
  const r = run(root, 'edit.mjs', [], JSON.stringify([{ file: 'work', after: '## Next', add: '- a' }, { file: 'work', old: 'not there', new: 'b' }]));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /NOTHING WRITTEN/);
  assert.equal(work(root), before);
});

test("today's board wins over the list, and --root works from elsewhere", t => {
  const root = tracker(t, { timeZone: 'UTC' });
  fs.mkdirSync(path.join(root, 'daily'));
  fs.writeFileSync(path.join(root, `daily/${localTime('UTC').slice(0, 10)}.md`), 'Run at: x\n\n## Board\n1. First\n\n## Notes\nhidden\n');
  const r = run(os.tmpdir(), 'board.mjs', ['--root', root]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1\. First/);
  assert.doesNotMatch(r.stdout, /hidden/);
});

test('trim archives old sections but keeps recent ones and unchecked items', t => {
  const root = tracker(t);
  fs.appendFileSync(path.join(root, 'work.md'), '\n## Done · 2026-01-01\n- old\n\n## Done · 2026-01-02\n- [ ] open\n\n## Done · 2026-01-10\n- recent\n\n## Decisions · 2026-01-05\n- kept\n');
  const r = run(root, 'trim.mjs', ['--today', '2026-01-10']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(work(root), /- old/);
  for (const kept of ['- [ ] open', '- recent', '- kept', '## Waiting on others']) assert.ok(work(root).includes(kept), kept);
  assert.match(fs.readFileSync(path.join(root, 'archive/work-2026-01.md'), 'utf8'), /- old/);
});

test('sessions outside a checkout show state and ID, and the list names the open ones', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tracker-home-')), code = path.join(home, 'code');
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  for (const d of ['code', 'code/private', '.claude/sessions', '.claude/projects/p']) fs.mkdirSync(path.join(home, d), { recursive: true });
  const say = (id, name, text) => fs.writeFileSync(path.join(home, `.claude/projects/p/${id}.jsonl`), [{ cwd: code, customTitle: name }, { message: { role: 'assistant', content: [{ type: 'text', text }] } }].map(x => JSON.stringify(x)).join('\n'));
  say('id-1', 'Issue 7', 'Done.\n\nShould I push it?'); say('id-2', 'Issue 8', 'Is it? Yes.\n\nFinished.'); say('id-3', 'Old', 'Shall I?'); say('id-4', 'SECRET plan', 'Shall I?');
  for (const id of ['id-1', 'id-2', 'id-4']) fs.writeFileSync(path.join(home, `.claude/sessions/${id}.json`), JSON.stringify({ pid: process.pid, sessionId: id, cwd: id === 'id-4' ? path.join(code, 'private') : code, status: 'idle' }));
  fs.writeFileSync(path.join(home, '.claude/projects/.DS_Store'), 'x');
  const root = tracker(t, { codeFolders: [code], privateFolders: [path.join(code, 'private')] });
  const go = (script, ...args) => spawnSync(process.execPath, [path.join(skill, 'scripts', script), ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  const all = go('sessions.mjs');
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /Issue 7 \| open, idle \|.*`id-1`/); assert.match(all.stdout, /Old \| closed \|.*`id-3`/);
  const list = go('board.mjs').stdout;
  for (const text of [all.stdout, list, go('sessions.mjs', '--last').stdout]) assert.doesNotMatch(text, /SECRET/);
  assert.match(list, /Open sessions \(2\): /); assert.match(list, /Issue 7 \(MAY BE WAITING for you\)/); assert.match(list, /Issue 8(?! \()/); assert.doesNotMatch(list, /Old/);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readState } from '../.agents/skills/work-tracker/scripts/lib.mjs';
import { check, identity, mentioned, newState, noteFailure, remind, sameLogin, save, update, wakes } from '../.agents/skills/work-tracker/scripts/watch.mjs';

const skill = fileURLToPath(new URL('../.agents/skills/work-tracker/', import.meta.url));
const T0 = Date.UTC(2026, 0, 5, 9, 0, 0), MIN = 60e3, HOUR = 60 * MIN;
const at = t => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
const config = { login: 'me', organizations: ['org'], timeZone: 'UTC', unseenReminder: '16:00' };
const URL1 = 'https://github.com/org/repo/issues/1';

// A small GitHub: issues with comments, notifications and search, answered from memory.
function github() {
  const g = { issues: {}, notes: [], reactions: {}, calls: [], fail: null };
  g.issue = (n, o = {}) => (g.issues[n] = { n, pr: false, assignees: [], reviewers: [], comments: [], reviews: [], lines: [], state: 'open', user: 'other', body: '', created: T0 - 90 * HOUR, assoc: 'MEMBER', ...o });
  g.note = (n, t, o = {}) => { g.notes = g.notes.filter(x => x.id !== `t${n}`); g.notes.push({ id: `t${n}`, reason: 'subscribed', unread: true, updated_at: at(t), repository: { full_name: 'org/repo', owner: { login: 'org' } }, subject: { type: g.issues[n]?.pr ? 'PullRequest' : 'Issue', url: `https://api.github.com/repos/org/repo/${g.issues[n]?.pr ? 'pulls' : 'issues'}/${n}` }, ...o }); };
  g.say = (n, id, user, body, t, o = {}) => { g.issues[n].comments.push({ id, user: { login: user, type: 'User' }, body, created_at: at(t), updated_at: at(t), author_association: 'MEMBER', html_url: `${link(g.issues[n])}#issuecomment-${id}`, ...o }); if (user !== 'me') g.note(n, t); };
  const link = i => `https://github.com/org/repo/${i.pr ? 'pull' : 'issues'}/${i.n}`;
  const shape = i => ({ html_url: link(i), state: i.state, user: { login: i.user, type: 'User' }, body: i.body, created_at: at(i.created), author_association: i.assoc, assignees: i.assignees.map(login => ({ login })), ...(i.pr && { pull_request: {} }) });
  g.api = async route => {
    g.calls.push(route);
    if (g.fail) throw new Error(g.fail);
    const u = new URL(route, 'https://x/'), p = u.pathname.slice(1), q = u.searchParams, page = Number(q.get('page') || 1), size = Number(q.get('per_page') || 100);
    const cut = list => list.slice((page - 1) * size, page * size), since = Date.parse(q.get('since') || 0);
    if (p === 'user') return { login: 'me' };
    if (p === 'user/teams') return cut([{ slug: 'devs', organization: { login: 'org' } }]);
    if (p === 'orgs/org/members') return cut([{ login: 'me' }, { login: 'sam' }]);
    if (p === 'notifications') return cut(g.notes.filter(n => Date.parse(n.updated_at) >= since && (q.get('all') === 'true' || n.unread)));
    if (p === 'search/issues') {
      const s = q.get('q'), all = Object.values(g.issues).filter(i => i.pr === s.includes('is:pr'));
      const hit = i => s.startsWith('assignee:') ? i.state === 'open' && i.assignees.includes('me') : s.startsWith('review-requested:') ? i.reviewers.includes('me') : s.startsWith('reviewed-by:') ? i.reviews.some(r => r.user.login === 'me') : s.startsWith('author:') ? i.user === 'me' && i.created >= T0 - HOUR : i.comments.some(c => c.user.login === 'me');
      return { incomplete_results: false, items: cut(all.filter(hit).map(shape)) };
    }
    if (p.endsWith('/reactions') && g.reactions[p] === 'gone') throw new Error('gh: Not Found (HTTP 404)');
    if (p.endsWith('/reactions')) return cut(g.reactions[p] || []);
    const m = /^repos\/org\/repo\/(issues|pulls)\/(\d+)(?:\/(\w+))?$/.exec(p), i = m && g.issues[m[2]];
    if (!i) throw new Error('gh: Not Found (HTTP 404)');
    if (m[3] === 'reviews') return cut(i.reviews);
    if (m[3] === 'comments') return cut((m[1] === 'issues' ? i.comments : i.lines).filter(c => Date.parse(c.updated_at) >= since));
    return m[1] === 'issues' ? shape(i.movedTo ? g.issues[i.movedTo] : i) : { requested_reviewers: i.reviewers.map(login => ({ login })), requested_teams: [] };
  };
  return g;
}
async function start(g, t = T0) {
  const state = newState(at(t)), who = await identity(g.api, config);
  const run = async now => { const before = state.pending.length; save(state, await check({ api: g.api, state, who, config, now }), now); return state.pending.slice(before); };
  await run(t);
  state.pending = [];
  return { state, run };
}
const kinds = list => list.map(e => e.kind);

test('mentions: whole names only, and not in code', () => {
  assert.deepEqual(mentioned('Hi @Me, see @org/devs. mail a@me.com `@types/node`\n```\n@sam\n``` @me-too'), ['me', 'org/devs', 'me-too']);
});

test('a mention is reported once, with the place for the mark, also when it was already read', async () => {
  const g = github(); g.issue(1);
  const { run } = await start(g);
  g.say(1, 11, 'sam', 'Please look, @me', T0 + MIN); g.notes[0].unread = false;
  const [e, ...rest] = await run(T0 + 2 * MIN);
  assert.equal(rest.length, 0);
  assert.equal(e.kind, 'mention'); assert.equal(e.by, 'sam'); assert.equal(e.url, `${URL1}#issuecomment-11`);
  assert.equal(e.react, 'repos/org/repo/issues/comments/11/reactions');
  assert.deepEqual(await run(T0 + 3 * MIN), []);
  g.note(1, T0 + 4 * MIN);
  assert.deepEqual(await run(T0 + 5 * MIN), []);
});

test('several messages between two checks are each reported, whatever the notification reason says', async () => {
  const g = github(); g.issue(1, { assignees: ['me'] });
  const { run } = await start(g);
  g.say(1, 11, 'sam', '@me first', T0 + MIN); g.say(1, 12, 'sam', 'no name', T0 + MIN); g.say(1, 13, 'sam', '@org/devs third', T0 + MIN);
  g.note(1, T0 + MIN, { reason: 'assign' });
  assert.deepEqual(kinds(await run(T0 + 2 * MIN)), ['mention', 'comment', 'mention']);
});

test('a comment without a mention counts only on an assigned item, and bots do not count', async () => {
  const g = github(); g.issue(1); g.issue(2, { assignees: ['me'] });
  const { run } = await start(g);
  g.say(1, 11, 'sam', 'chat', T0 + MIN); g.say(2, 21, 'sam', 'news', T0 + MIN); g.say(2, 22, 'ci', 'build', T0 + MIN, { user: { login: 'ci', type: 'Bot' } });
  assert.deepEqual((await run(T0 + 2 * MIN)).map(e => e.url), ['https://github.com/org/repo/issues/2#issuecomment-21']);
});

test('a mention added by an edit is found, and an edit without a new mention is not', async () => {
  const g = github(); g.issue(1);
  const { run } = await start(g);
  g.say(1, 11, 'sam', 'text', T0 + MIN); g.say(1, 12, 'sam', '@me x', T0 + MIN);
  assert.equal((await run(T0 + 2 * MIN)).length, 1);
  Object.assign(g.issues[1].comments[0], { body: 'text @me', updated_at: at(T0 + 200 * MIN) }); g.issues[1].comments[1].updated_at = at(T0 + 200 * MIN);
  g.note(1, T0 + 200 * MIN);
  assert.deepEqual((await run(T0 + 201 * MIN)).map(e => e.url), [`${URL1}#issuecomment-11`]);
});

test('messages from outside the team wait quietly and get no mark', async () => {
  const g = github(); g.issue(1);
  const { state, run } = await start(g);
  g.say(1, 11, 'stranger', '@me hello', T0 + MIN, { author_association: 'NONE' });
  const [e] = await run(T0 + 2 * MIN);
  assert.equal(e.outside, true); assert.equal(e.react, undefined); assert.equal(wakes(state), false);
  g.say(1, 12, 'sam', '@me hello', T0 + 3 * MIN);
  await run(T0 + 4 * MIN);
  assert.equal(wakes(state), true);
});

test('assignments and review requests are found by notification and by the hourly comparison, once', async () => {
  const g = github(); g.issue(1); g.issue(2, { pr: true }); g.issue(3);
  const { run } = await start(g);
  g.issues[1].assignees = ['me']; g.note(1, T0 + MIN); g.issues[2].reviewers = ['me']; g.note(2, T0 + MIN);
  assert.deepEqual(kinds(await run(T0 + 2 * MIN)).sort(), ['assigned', 'review']);
  g.issues[3].assignees = ['me']; // no notification
  assert.deepEqual(await run(T0 + 30 * MIN), []);
  assert.deepEqual((await run(T0 + 61 * MIN)).map(e => e.url), ['https://github.com/org/repo/issues/3']);
  g.issues[2].reviewers = []; g.note(2, T0 + 70 * MIN); await run(T0 + 71 * MIN);
  g.issues[2].reviewers = ['me']; g.note(2, T0 + 72 * MIN);
  assert.deepEqual(kinds(await run(T0 + 73 * MIN)), ['review']);
});

test('a review on my own pull request is an answer', async () => {
  const g = github(); g.issue(2, { pr: true, user: 'me' });
  const { run } = await start(g);
  g.issues[2].reviews.push({ id: 5, user: { login: 'sam', type: 'User' }, body: '', submitted_at: at(T0 + MIN), author_association: 'MEMBER', html_url: 'https://github.com/org/repo/pull/2#pullrequestreview-5' }); g.note(2, T0 + MIN);
  assert.deepEqual(kinds(await run(T0 + 2 * MIN)), ['reply']);
});

test('a failed check changes nothing, and the next one catches up on everything', async () => {
  const g = github(); g.issue(1);
  const { state, run } = await start(g), before = JSON.stringify(state);
  g.say(1, 11, 'sam', '@me during the outage', T0 + 5 * MIN);
  g.fail = 'dial tcp: timeout';
  await assert.rejects(run(T0 + 6 * MIN));
  assert.equal(JSON.stringify(state), before);
  g.fail = null;
  assert.equal((await run(T0 + 48 * HOUR)).filter(e => e.kind === 'mention').length, 1);
});

test('a long failure and a login problem are reported once', () => {
  const s = newState(at(T0)), net = new Error('timeout');
  noteFailure(s, net, T0, T0 + 10 * MIN); assert.equal(s.pending.length, 0);
  noteFailure(s, net, T0, T0 + 16 * MIN); noteFailure(s, net, T0, T0 + 30 * MIN); assert.equal(s.pending.length, 1);
  const l = newState(at(T0)); noteFailure(l, new Error('HTTP 401: Bad credentials'), T0, T0); assert.equal(l.pending[0].what, 'login');
});

test('my own posts that ask a teammate are found, others are not', async () => {
  const g = github(); g.issue(1);
  const { run } = await start(g);
  g.say(1, 11, 'me', '@sam please check', T0 + MIN); g.say(1, 12, 'me', 'use `@sam/pkg` and @nobody', T0 + MIN);
  const found = await run(T0 + 61 * MIN);
  assert.deepEqual(kinds(found), ['asked']); assert.deepEqual(found[0].who, ['sam']);
});

const request = (o = {}) => ({ id: `${URL1}#issuecomment-11 sam`, url: `${URL1}#issuecomment-11`, item: URL1, react: 'repos/org/repo/issues/comments/11/reactions', who: 'sam', at: at(T0), ...o });
test('a request without a mark or an answer is due after 3 hours, or 1 when urgent, once', async () => {
  for (const [o, hours, kind] of [[{}, 3, 'follow-up'], [{ urgent: true }, 1, 'follow-up'], [{ again: true }, 3, 'contact']]) {
    const g = github(); g.issue(1);
    const { state, run } = await start(g); state.waiting.push(request(o));
    assert.deepEqual(await run(T0 + hours * HOUR - MIN), []);
    assert.deepEqual(kinds(await run(T0 + hours * HOUR)), [kind]);
    assert.deepEqual(await run(T0 + 9 * HOUR), []);
  }
});

test('the mark or an answer of the right person stops the follow-up', async () => {
  for (const [user, expected] of [['sam', []], ['else', ['follow-up']]]) {
    const g = github(); g.issue(1);
    const { state, run } = await start(g); state.waiting.push(request());
    g.reactions['repos/org/repo/issues/comments/11/reactions'] = [{ content: 'eyes', user: { login: user }, created_at: at(T0 + MIN) }];
    assert.deepEqual(kinds(await run(T0 + 3 * HOUR)), expected);
  }
  const g = github(); g.issue(1);
  const { state, run } = await start(g); state.waiting.push(request());
  g.say(1, 12, 'sam', 'done', T0 + 5 * MIN);
  assert.deepEqual(kinds(await run(T0 + 6 * MIN)), ['reply']);
  assert.equal(state.waiting[0].answered, true);
  assert.deepEqual(await run(T0 + 4 * HOUR), []);
});

test('unseen quiet updates are shown once in the afternoon, and can be turned off', () => {
  const s = newState(at(T0)); s.unseen.push({ no: 'u1', url: URL1 });
  remind(s, config, T0); assert.equal(s.pending.length, 0);
  remind(s, { ...config, unseenReminder: '' }, T0 + 8 * HOUR); assert.equal(s.pending.length, 0);
  remind(s, config, T0 + 8 * HOUR); remind(s, config, T0 + 9 * HOUR); assert.deepEqual(kinds(s.pending), ['unseen']);
  const o = newState(at(T0)); o.pending.push({ no: 'u1', outside: true }); remind(o, config, T0 + 8 * HOUR); assert.equal(wakes(o), true);
});

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'work-watch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'tracker.json'), JSON.stringify(config)); fs.copyFileSync(path.join(skill, 'assets/work.md'), path.join(root, 'work.md'));
  return root;
}
const run = (root, script, ...args) => spawnSync(process.execPath, [path.join(skill, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });

test('updates stay pending until they are confirmed, and one wrong number confirms nothing', async t => {
  const root = folder(t);
  await update(root, s => { s.pending.push({ no: 'u1', id: 'a', kind: 'mention', url: URL1 }, { no: 'u2', id: 'b', kind: 'comment', url: URL1 }); });
  assert.equal(run(root, 'watch.mjs', '--confirm', 'u1', 'u9').status, 1);
  assert.equal(readState(root).pending.length, 2);
  assert.equal(run(root, 'watch.mjs', '--confirm', 'u1', '--quiet', 'u2').status, 0);
  assert.equal(readState(root).pending.length, 0);
  assert.deepEqual(readState(root).unseen, [{ no: 'u2', url: URL1 }]);
  assert.match(run(root, 'watch.mjs', '--status').stdout, /^NOT RUNNING.*not seen 1/);
  run(root, 'watch.mjs', '--seen'); assert.equal(readState(root).unseen.length, 0);
});

test('changes at the same moment are all kept', async t => {
  const root = folder(t);
  await Promise.all(Array.from({ length: 20 }, (_, i) => update(root, s => { s.unseen.push({ no: `u${i}` }); })));
  assert.equal(readState(root).unseen.length, 20);
});

test('no message text is stored', async () => {
  const g = github(); g.issue(1, { assignees: ['me'], body: 'SECRET' });
  const { state, run } = await start(g);
  g.say(1, 11, 'sam', '@me SECRET', T0 + MIN); await run(T0 + 2 * MIN);
  assert.equal(state.pending.length, 1); assert.doesNotMatch(JSON.stringify(state), /SECRET/);
});

test('the list says when GitHub was last checked, and warns when that is old', async t => {
  const root = folder(t);
  assert.match(run(root, 'board.mjs').stdout, /never checked/);
  await update(root, s => { s.checked = at(Date.now()); }); assert.match(run(root, 'board.mjs').stdout, /\nGitHub last checked/);
  await update(root, s => { s.checked = at(Date.now() - HOUR); }); assert.match(run(root, 'board.mjs').stdout, /WARNING, old/);
});

test('desktop alerts are off by default', t => {
  const r = spawnSync(process.execPath, [path.join(skill, 'scripts/alert.mjs')], { cwd: folder(t), encoding: 'utf8', input: '{"title":"a","text":"b"}' });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /off/);
});

test('a deleted request does not stop later updates', async () => {
  const g = github(); g.issue(1);
  const { state, run } = await start(g); state.waiting.push(request());
  g.reactions['repos/org/repo/issues/comments/11/reactions'] = 'gone';
  assert.deepEqual(kinds(await run(T0 + 3 * HOUR)), ['follow-up']);
  g.say(1, 12, 'sam', '@me hello', T0 + 3 * HOUR + MIN);
  assert.equal((await run(T0 + 3 * HOUR + 2 * MIN)).length, 1);
});

const review = (id, user, body, t) => ({ id, user: { login: user, type: 'User' }, body, submitted_at: at(t), author_association: 'MEMBER', html_url: `https://github.com/org/repo/pull/2#pullrequestreview-${id}` });
test('a review requested again after my review is a new request', async () => {
  const g = github(); g.issue(2, { pr: true });
  const { run } = await start(g);
  g.issues[2].reviewers = ['me']; g.note(2, T0 + MIN);
  assert.deepEqual(kinds(await run(T0 + 2 * MIN)), ['review']);
  g.issues[2].reviews.push(review(5, 'me', '', T0 + 10 * MIN)); g.note(2, T0 + 20 * MIN);
  assert.deepEqual(kinds(await run(T0 + 21 * MIN)), ['review']);
  g.note(2, T0 + 22 * MIN);
  assert.deepEqual(await run(T0 + 23 * MIN), []);
});

test('a request in my own review is found', async () => {
  const g = github(); g.issue(2, { pr: true });
  const { run } = await start(g);
  g.issues[2].reviews.push(review(6, 'me', '@sam please decide', T0 + MIN));
  assert.deepEqual(kinds(await run(T0 + 61 * MIN)), ['asked']);
});

test('another gh account is refused', async () => {
  await assert.rejects(sameLogin(async () => ({ login: 'work-account' }), config), e => e.login === true);
});

test('done for one teammate keeps the request to the other', async t => {
  const root = folder(t);
  await update(root, s => { s.waiting.push(request(), request({ id: 'x', who: 'kim' })); });
  assert.equal(run(root, 'watch.mjs', '--done', request().url, '--who', 'sam').status, 0);
  assert.deepEqual(readState(root).waiting.map(w => w.who), ['kim']);
});

test("the morning board also shows what is new on the list", t => {
  const root = folder(t), day = new Date().toISOString().slice(0, 10);
  fs.mkdirSync(path.join(root, 'daily')); fs.writeFileSync(path.join(root, `daily/${day}.md`), '## Board\n1. Old\n');
  fs.appendFileSync(path.join(root, 'work.md'), '- Fresh item · **new**\n');
  assert.match(run(root, 'board.mjs').stdout, /1\. Old[\s\S]*Fresh item/);
});

test('an item that is closed or taken away is reported once, also without a notification', async () => {
  const g = github(); g.issue(1, { assignees: ['me'] }); g.issue(2, { pr: true, assignees: ['me'], reviewers: ['me'] }); g.issue(3, { assignees: ['me'] });
  const { run } = await start(g);
  g.issues[1].state = 'closed'; // by me: no notification
  g.issues[2].state = 'closed'; g.note(2, T0 + MIN);
  assert.deepEqual((await run(T0 + 2 * MIN)).map(e => [e.kind, e.url]), [['closed', 'https://github.com/org/repo/pull/2']]);
  assert.deepEqual((await run(T0 + 61 * MIN)).map(e => [e.kind, e.url]), [['closed', URL1]]);
  g.issues[3].assignees = []; g.note(3, T0 + 62 * MIN);
  assert.deepEqual(kinds(await run(T0 + 63 * MIN)), ['withdrawn']);
  assert.deepEqual(await run(T0 + 130 * MIN), []);
  g.issues[1].state = 'open'; g.note(1, T0 + 131 * MIN);
  assert.deepEqual(kinds(await run(T0 + 132 * MIN)), ['assigned']);
});

test('a review that I gave ends the request', async () => {
  const g = github(); g.issue(2, { pr: true, reviewers: ['me'] });
  const { run } = await start(g);
  g.issues[2].reviewers = []; g.issues[2].reviews.push(review(5, 'me', '', T0 + MIN));
  assert.deepEqual(kinds(await run(T0 + 61 * MIN)), ['withdrawn']);
});

test('a search that lags behind causes no false update', async () => {
  const g = github(); g.issue(1, { assignees: ['me'] }); g.issue(3);
  const { state } = await start(g), who = await identity(g.api, config);
  const old = { incomplete_results: false, items: [{ html_url: 'https://github.com/org/repo/issues/3' }] };
  const api = async route => route.startsWith('search/issues') && route.includes('assignee') && route.includes('issue') ? old : g.api(route);
  const r = await check({ api, state, who, config, now: T0 + 61 * MIN });
  assert.deepEqual(r.events, []); assert.ok(r.open[`assigned:${URL1}`]);
});

test('a deleted assigned item ends as closed', async () => {
  const g = github(); g.issue(1, { assignees: ['me'] });
  const { run } = await start(g); delete g.issues[1];
  assert.deepEqual(kinds(await run(T0 + 61 * MIN)), ['closed']);
});

test('an item that moved is not reported again and the old link is dropped', async () => {
  const g = github(); g.issue(1, { assignees: ['me'] });
  const { state, run } = await start(g);
  g.issue(9, { assignees: ['me'] }); g.issues[1].movedTo = 9; g.issues[1].assignees = [];
  assert.deepEqual(await run(T0 + 61 * MIN), []);
  assert.deepEqual(Object.keys(state.open), ['assigned:https://github.com/org/repo/issues/9']);
});

test('a wrong organization is reported at once as a settings problem', () => {
  const s = newState(at(T0)); noteFailure(s, new Error('gh: Validation Failed (HTTP 422)'), T0, T0);
  assert.match(s.pending[0].what, /organizations/);
});

test('a script that died is not shown as running', async t => {
  const root = folder(t), dead = spawnSync(process.execPath, ['-e', '']).pid;
  await update(root, s => { s.run = { token: 'x', pid: dead, beat: at(Date.now()) }; });
  assert.match(run(root, 'watch.mjs', '--status').stdout, /^NOT RUNNING/);
  await update(root, s => { s.run.pid = process.pid; });
  assert.match(run(root, 'watch.mjs', '--status').stdout, /^Running/);
});

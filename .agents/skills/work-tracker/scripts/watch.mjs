// Watches the person's GitHub notifications and stops when there is something to report. Run it in the background
// from the tracker folder (or add --root <folder>): its end wakes the tracker session. It only reads GitHub.
//   node watch.mjs [--since <ISO>]              wait for updates, print them, stop. The newest one replaces an older one
//   node watch.mjs --once                       one check now, print what is pending, stop
//   node watch.mjs --status                     running or not, last check, and what is open
//   node watch.mjs --confirm u1 u2 [--quiet u3] recorded on the list; --quiet also counts as not yet seen by the person
//   node watch.mjs --seen                       the person has now seen the quiet updates
//   node watch.mjs --wait <link> [--who <login or org/team>] [--urgent] [--again]   the person waits for an answer
//   node watch.mjs --done <link> [--who <login>]   that request is answered or dropped
// An update stays pending until --confirm. state/watch.json holds identifiers, links and times, no message text.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, gh, loadTracker, localTime, readState, stateFile } from './lib.mjs';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const ms = at => Date.parse(at);
const same = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
const TEAM = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
// Four at a time: fast enough after a long break, and gentle on GitHub.
async function each(items, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await work(queue.shift()); }));
}
const gone = e => /HTTP (404|410|451)/.test(e.message);

export const newState = since => ({ version: 1, checked: since, hourly: null, next: 1, pending: [], seen: {}, open: {}, threads: {}, waiting: [], unseen: [], reminded: null, problem: null, run: null });

// Names in code are not mentions.
export function mentioned(text) {
  const plain = (text || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  return [...plain.matchAll(/(?<![\w/.@-])@([a-z\d](?:[a-z\d-]*[a-z\d])?(?:\/[\w.-]*\w)?)/gi)].map(m => m[1].toLowerCase());
}

async function all(api, route, size = 100) {
  const out = [];
  for (let page = 1; ; page++) {
    const part = await api(`${route}${route.includes('?') ? '&' : '?'}per_page=${size}&page=${page}`);
    out.push(...part);
    if (part.length < size) return out;
  }
}
async function search(api, orgs, words) {
  const out = new Map();
  const scope = orgs.map(o => `user:${o}`).join(' '); // "user:" also matches organizations; several mean any of them
  for (const type of ['issue', 'pr']) {
    if (words.startsWith('review') && type === 'issue') continue;
    for (let page = 1; ; page++) {
      const r = await api(`search/issues?q=${encodeURIComponent(`${words} is:${type} archived:false ${scope}`)}&per_page=100&page=${page}`);
      if (r.incomplete_results) throw new Error('GitHub returned an incomplete search');
      for (const i of r.items) out.set(i.html_url, i);
      if (r.items.length < 100 || page === 10) break;
    }
  }
  return [...out.values()];
}
const placeOf = item => { const m = /github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/.exec(item); return { repo: m[1], number: Number(m[2]), url: item }; };

export async function sameLogin(api, config) {
  const { login } = await api('user');
  if (!same(login, config.login)) throw Object.assign(new Error(`gh uses ${login}, but tracker.json names ${config.login}`), { login: true });
  return login;
}
export async function identity(api, config) {
  const login = await sameLogin(api, config);
  const teams = (await all(api, 'user/teams')).map(t => `${t.organization.login}/${t.slug}`.toLowerCase());
  const members = {};
  for (const org of config.organizations) {
    try { members[org.toLowerCase()] = (await all(api, `orgs/${org}/members`)).map(m => m.login.toLowerCase()); }
    catch (e) { if (!gone(e)) throw e; members[org.toLowerCase()] = null; } // a personal account has no member list
  }
  return { login: login.toLowerCase(), teams, members };
}

// One complete check. It changes nothing by itself: the caller saves the result only when everything was read.
export async function check({ api, state, who, config, now }) {
  const { login, teams, members } = who, orgs = config.organizations;
  const events = [], open = { ...state.open }, threads = {}, waiting = structuredClone(state.waiting);
  const forMe = names => names.some(n => n === login || teams.includes(n));
  const answers = (w, by) => !same(by, login) && (!w.who || w.who.includes('/') || same(w.who, by));
  const put = e => { if (!state.seen[e.id] && !events.some(x => x.id === e.id)) events.push(e); };
  // What ends is reported too, whoever ended it, so that a finished item does not stay on the list.
  const setOpen = (key, url, on, live) => {
    if (!on) {
      if (!open[key]) return;
      delete open[key];
      put({ id: live ? `${key}:ended@${iso(now)}` : `closed:${url}@${iso(now)}`, kind: live ? 'withdrawn' : 'closed', at: iso(now), url });
    } else if (!open[key]) { open[key] = iso(now); put({ id: `${key}@${iso(now)}`, kind: key.split(':')[0], at: iso(now), url }); }
  };

  async function scan({ repo, number, url: known }, since) {
    const base = `repos/${repo}/issues/${number}`;
    let issue;
    try { issue = await api(base); } catch (e) { if (gone(e)) return false; throw e; }
    const url = issue.html_url;
    if (known && known !== url) { // moved to another repository, or the repository has a new name
      for (const kind of ['assigned', 'review']) if (open[`${kind}:${known}`]) { open[`${kind}:${url}`] ??= open[`${kind}:${known}`]; delete open[`${kind}:${known}`]; }
      for (const w of waiting) if (w.item === known) w.item = url;
    }
    const live = issue.state === 'open', assigned = issue.assignees.some(a => same(a.login, login));
    const mine = same(issue.user?.login, login), from = iso(since);
    setOpen(`assigned:${url}`, url, live && assigned, live);
    const take = ({ id, user, body, link, at, assoc, react, review }) => {
      if (!user || same(user.login, login)) return;
      const isMention = forMe(mentioned(body)), fresh = ms(at) >= since;
      if (user.type === 'Bot' && !isMention) return;
      const asked = waiting.filter(w => w.item === url && ms(at) > ms(w.at) && answers(w, user.login));
      for (const w of asked) w.answered = true;
      // A review is the answer to the review that the person asked for on their own pull request.
      const kind = isMention ? 'mention' : !fresh ? null : asked.length || (review && mine) ? 'reply' : assigned ? 'comment' : null;
      if (!kind) return;
      const team = TEAM.has(assoc);
      put({ id, kind, at, by: user.login, url: link, ...(team ? isMention && react ? { react } : {} : { outside: true }) });
    };
    if (ms(issue.created_at) >= since) take({ id: `body:${url}`, user: issue.user, body: issue.body, link: url, at: issue.created_at, assoc: issue.author_association, react: `${base}/reactions` });
    for (const c of await all(api, `${base}/comments?since=${from}`)) take({ id: `c${c.id}`, user: c.user, body: c.body, link: c.html_url, at: c.created_at, assoc: c.author_association, react: `repos/${repo}/issues/comments/${c.id}/reactions` });
    if (!issue.pull_request) return;
    const pulls = `repos/${repo}/pulls/${number}`, pull = await api(pulls);
    const reviews = await all(api, `${pulls}/reviews`), key = `review:${url}`;
    const requested = live && (pull.requested_reviewers.some(r => same(r.login, login)) || (pull.requested_teams || []).some(t => teams.includes(`${repo.split('/')[0]}/${t.slug}`.toLowerCase())));
    // Requested again after the person's own review: that is a new request.
    if (requested && open[key] && reviews.some(r => same(r.user?.login, login) && r.submitted_at && ms(r.submitted_at) > ms(open[key]))) delete open[key];
    setOpen(key, url, requested, live);
    for (const r of reviews) if (r.submitted_at && ms(r.submitted_at) >= since) take({ id: `r${r.id}`, user: r.user, body: r.body, link: r.html_url, at: r.submitted_at, assoc: r.author_association, review: true });
    // Line comments belong to a review that is reported already; alone they count only with a mention.
    for (const c of await all(api, `${pulls}/comments?since=${from}`)) if (forMe(mentioned(c.body))) take({ id: `l${c.id}`, user: c.user, body: c.body, link: c.html_url, at: c.created_at, assoc: c.author_association, react: `repos/${repo}/pulls/comments/${c.id}/reactions` });
  }

  // Notifications, also those already read. The reason is not used: it names one cause per thread.
  const last = ms(state.checked), back = last - HOUR;
  await each(await all(api, `notifications?all=true&since=${iso(last - 10 * MIN)}`, 50), async n => {
    if (!orgs.some(o => same(o, n.repository.owner.login))) return;
    threads[n.id] = n.updated_at;
    if (state.threads[n.id] === n.updated_at) return;
    const m = /\/(?:issues|pulls)\/(\d+)$/.exec(n.subject.url || '');
    if (m && ['Issue', 'PullRequest'].includes(n.subject.type)) await scan({ repo: n.repository.full_name, number: Number(m[1]) }, back);
  });

  // At start and every hour: assigned items, review requests, the person's own requests, and answers to them.
  const hourly = !state.hourly || now - ms(state.hourly) >= HOUR;
  if (hourly) {
    const since = Math.min(state.hourly ? ms(state.hourly) : last, last) - 10 * MIN;
    for (const [kind, words] of [['assigned', `assignee:${login} is:open`], ['review', `review-requested:${login} is:open`]]) {
      const found = new Set((await search(api, orgs, words)).map(i => i.html_url));
      // The search can lag behind, so each difference is checked on the item itself.
      const known = new Set(Object.keys(open).filter(k => k.startsWith(`${kind}:`)).map(k => k.slice(kind.length + 1)));
      await each([...known].filter(url => !found.has(url)), async url => { if (await scan(placeOf(url), now) === false) setOpen(`${kind}:${url}`, url, false, false); });
      await each([...found].filter(url => !open[`${kind}:${url}`]), url => scan(placeOf(url), now));
    }
    const teammate = n => n !== login && (n.includes('/') ? orgs.some(o => n.startsWith(`${o.toLowerCase()}/`)) : Object.values(members).some(list => !list || list.includes(n)));
    const ask = (id, text, at, url) => {
      const names = [...new Set(mentioned(text).filter(teammate))];
      if (names.length && !waiting.some(w => w.url === url)) put({ id: `asked:${id}`, kind: 'asked', at, who: names, url });
    };
    const day = iso(since);
    for (const i of await search(api, orgs, `author:${login} created:>=${day}`)) ask(i.html_url, i.body, i.created_at, i.html_url);
    await each(await search(api, orgs, `commenter:${login} updated:>=${day}`), async i => {
      const { repo, number } = placeOf(i.html_url);
      for (const c of await all(api, `repos/${repo}/issues/${number}/comments?since=${day}`)) if (same(c.user?.login, login) && ms(c.created_at) >= since) ask(`c${c.id}`, c.body, c.created_at, c.html_url);
    });
    await each(await search(api, orgs, `reviewed-by:${login} updated:>=${day}`), async i => {
      const { repo, number } = placeOf(i.html_url), pulls = `repos/${repo}/pulls/${number}`;
      for (const r of await all(api, `${pulls}/reviews`)) if (same(r.user?.login, login) && r.submitted_at && ms(r.submitted_at) >= since) ask(`r${r.id}`, r.body, r.submitted_at, r.html_url);
      for (const c of await all(api, `${pulls}/comments?since=${day}`)) if (same(c.user?.login, login) && ms(c.created_at) >= since) ask(`l${c.id}`, c.body, c.created_at, c.html_url);
    });
    for (const item of new Set(waiting.filter(w => !w.answered).map(w => w.item))) await scan(placeOf(item), since);
  }

  // A request without a mark or an answer is reported when it is due, once.
  for (const w of waiting) {
    if (w.answered || w.recorded || w.overdue || now - ms(w.at) < (w.urgent ? 1 : 3) * HOUR) continue;
    await scan(placeOf(w.item), ms(w.at));
    if (w.answered) continue;
    const marks = w.react ? await all(api, w.react).catch(e => { if (gone(e)) return []; throw e; }) : []; // the message can be deleted
    const eyes = marks.filter(r => r.content === 'eyes' && answers(w, r.user?.login));
    if (eyes.length) { w.recorded = eyes[0].created_at; continue; }
    w.overdue = true;
    put({ id: `overdue:${w.id}:${w.at}`, kind: w.again ? 'contact' : 'follow-up', at: iso(now), who: w.who ? [w.who] : undefined, url: w.url });
  }
  events.sort((a, b) => ms(a.at) - ms(b.at));
  return { events, open, threads, waiting, hourly: hourly ? iso(now) : state.hourly, checked: iso(now) };
}

export function add(state, event, now) {
  if (state.seen[event.id]) return;
  state.seen[event.id] = iso(now);
  state.pending.push({ no: `u${state.next++}`, ...event });
}
export function save(state, result, now) {
  for (const e of result.events) add(state, e, now);
  // Commands can change the requests while a check runs: keep their list and take over only what the check found.
  for (const w of state.waiting) {
    const r = result.waiting.find(x => x.id === w.id && x.at === w.at);
    if (r) for (const k of ['item', 'answered', 'recorded', 'overdue']) if (r[k]) w[k] = r[k];
  }
  Object.assign(state, { open: result.open, threads: result.threads, hourly: result.hourly, checked: result.checked, problem: null });
  for (const [id, at] of Object.entries(state.seen)) if (now - ms(at) > 90 * DAY && !state.pending.some(p => p.id === id)) delete state.seen[id];
}
// Once a day after the chosen time: quiet updates that the person has not seen, and messages from outside the team.
export function remind(state, config, now) {
  const [day, time] = localTime(config.timeZone, now).split(' ');
  if (!config.unseenReminder || time.slice(0, 5) < config.unseenReminder || state.reminded === day) return;
  if (!state.unseen.length && !state.pending.some(p => p.outside)) return;
  state.reminded = day;
  add(state, { id: `unseen:${day}`, kind: 'unseen', at: iso(now) }, now);
}
export function noteFailure(state, error, since, now) {
  const login = error.login || /HTTP 401|Bad credentials|gh auth login|not logged in/i.test(error.message);
  const settings = /HTTP 422/.test(error.message); // GitHub does not know an organization, or the login cannot see it
  if (state.problem || (!login && !settings && now - since < 15 * MIN)) return;
  state.problem = iso(now);
  add(state, { id: `problem:${iso(now)}`, kind: 'problem', at: iso(now), what: login ? 'login' : settings ? 'settings: check "organizations" in tracker.json' : 'GitHub not reachable' }, now);
}
export const wakes = state => state.pending.some(p => !p.outside);

// ---------- saved state: one writer at a time, and a file that is never half written ----------
const sleep = t => new Promise(r => setTimeout(r, t));
export async function update(root, change) {
  const file = stateFile(root), lock = `${file}.lock`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let i = 0; ; i++) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; } catch (e) {
      if (!['EEXIST', 'EPERM', 'EBUSY'].includes(e.code) || i > 300) throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10e3) fs.rmSync(lock, { force: true }); } catch { /* the other one just finished */ }
      await sleep(50);
    }
  }
  try {
    const state = readState(root) || newState(iso(Date.now() - DAY));
    const out = change(state);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 1));
    for (let i = 0; ; i++) {
      try { fs.renameSync(`${file}.tmp`, file); break; } catch (e) { if (i > 40) throw e; await sleep(50); } // Windows: a reader can hold the file for a moment
    }
    return out;
  } finally { fs.rmSync(lock, { force: true }); }
}

function print(state) {
  if (!state.pending.length) return console.log('Nothing pending.');
  console.log(`${state.pending.length} update(s). Put them on the list, then run --confirm with their numbers, then start watch.mjs again.`);
  for (const { id, ...e } of state.pending) console.log(JSON.stringify(e));
}

async function main(argv) {
  const { root, config } = loadTracker(argv);
  const options = ['--root', '--since', '--once', '--status', '--confirm', '--quiet', '--seen', '--wait', '--who', '--urgent', '--again', '--done'];
  const unknown = argv.find(a => a.startsWith('--') && !options.includes(a));
  if (unknown) fail(`Unknown option ${unknown}; see the comment at the top of this script.`);
  const has = o => argv.includes(o), opt = o => { const v = argv[argv.indexOf(o) + 1]; return has(o) && v && !v.startsWith('--') ? v : ''; };
  const list = o => { if (!has(o)) return []; const rest = argv.slice(argv.indexOf(o) + 1), end = rest.findIndex(a => a.startsWith('--')); return end < 0 ? rest : rest.slice(0, end); };
  const api = async route => JSON.parse(await gh(['api', '--method', 'GET', route]));

  if (has('--status')) {
    const s = readState(root);
    if (!s) return console.log('Not running: it has never been started.');
    const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
    const on = s.run && Date.now() - ms(s.run.beat) < 3 * MIN && alive(s.run.pid);
    console.log(`${on ? 'Running' : 'NOT RUNNING'} · GitHub last checked ${localTime(config.timeZone, ms(s.checked)).slice(0, 16)} · pending ${s.pending.length} · quiet and not seen ${s.unseen.length}${s.problem ? ` · PROBLEM since ${s.problem}` : ''}`);
    for (const w of s.waiting) console.log(`waiting: ${w.who || 'anyone'} · asked ${w.at} · ${w.answered ? 'answered' : w.recorded ? `recorded ${w.recorded}, no answer yet` : w.overdue ? 'not recorded, overdue' : 'not checked yet, not due'} · ${w.url}`);
    return;
  }
  if (has('--confirm') || has('--quiet')) {
    const quiet = list('--quiet'), nos = [...list('--confirm'), ...quiet];
    if (!nos.length) fail('Give the numbers of the updates, such as u1 u2.');
    const missing = await update(root, s => {
      const bad = nos.filter(n => !s.pending.some(p => p.no === n));
      if (bad.length) return bad;
      for (const p of s.pending) if (quiet.includes(p.no)) s.unseen.push({ no: p.no, url: p.url });
      s.pending = s.pending.filter(p => !nos.includes(p.no));
      return [];
    });
    if (missing.length) fail(`NOTHING CONFIRMED: not pending: ${missing.join(', ')}`);
    return console.log(`Confirmed ${nos.length}.`);
  }
  if (has('--seen')) { await update(root, s => { s.unseen = []; }); return console.log('Quiet updates marked as seen.'); }
  if (has('--done')) {
    const by = opt('--who').replace(/^@/, '').toLowerCase();
    const n = await update(root, s => { const before = s.waiting.length; s.waiting = s.waiting.filter(w => w.url !== opt('--done') || (by && w.who !== by)); return before - s.waiting.length; });
    return n ? console.log(`Removed ${n}.`) : fail('No such request.');
  }
  if (has('--wait')) {
    const url = opt('--wait'), m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(issues|pull)\/(\d+)(?:#(issuecomment-|discussion_r|pullrequestreview-)(\d+))?$/.exec(url);
    if (!m) fail('Give the full link of an issue, a pull request or a comment on one.');
    const [, repo, , number, type, id] = m;
    const [source, mark] = { 'issuecomment-': [`repos/${repo}/issues/comments/${id}`, `c${id}`], discussion_r: [`repos/${repo}/pulls/comments/${id}`, `l${id}`], 'pullrequestreview-': [`repos/${repo}/pulls/${number}/reviews/${id}`, `r${id}`] }[type] || [`repos/${repo}/issues/${number}`, url];
    const post = await api(source), asked = opt('--who').replace(/^@/, '').toLowerCase() || null;
    if (!same(post.user?.login, config.login)) fail(`That message is from ${post.user?.login}, not from ${config.login}.`);
    const at = post.created_at || post.submitted_at;
    const entry = { id: `${url} ${asked || ''}`, url, item: post.html_url.split('#')[0], react: type === 'pullrequestreview-' ? null : `${source}/reactions`, who: asked, at, ...(has('--urgent') && { urgent: true }), ...(has('--again') && { again: true }) };
    await update(root, s => { s.waiting = [...s.waiting.filter(w => w.id !== entry.id), entry]; s.seen[`asked:${mark}`] ||= iso(Date.now()); });
    return console.log(`Waiting for ${asked || 'an answer'} since ${at}; checked after ${has('--urgent') ? 1 : 3} hour(s).`);
  }

  if (!config.organizations.length) fail('tracker.json has no organizations.');
  const since = opt('--since');
  if (has('--since') && Number.isNaN(ms(since))) fail('--since needs an ISO time.');
  const token = crypto.randomUUID(), once = has('--once');
  await update(root, s => {
    if (since) { s.checked = iso(ms(since)); s.threads = {}; }
    if (!once) s.run = { token, pid: process.pid, beat: iso(Date.now()) };
  });
  const mine = () => once || readState(root)?.run?.token === token;
  // The sign of life goes on during a long check, and stops when the script does.
  const beat = async () => { if (mine() && !once) await update(root, s => { if (s.run?.token === token) s.run.beat = iso(Date.now()); }); };
  setInterval(() => beat().catch(e => console.error(e.message)), MIN).unref();
  let who = null, failing = 0, wait = MIN;
  for (;;) {
    try {
      who ??= await identity(api, config);
      // Another gh account would show other notifications, so nothing is saved unless it stayed the same.
      await sameLogin(api, config);
      const now = Date.now(), result = await check({ api, state: readState(root), who, config, now });
      await sameLogin(api, config);
      if (!mine()) break;
      await update(root, s => { save(s, result, now); remind(s, config, now); });
      failing = 0; wait = MIN;
    } catch (e) {
      if (once) fail(`Check failed, nothing was lost: ${e.message}`);
      failing ||= Date.now();
      console.error(`${iso(Date.now())} ${e.message}`);
      await update(root, s => { noteFailure(s, e, failing, Date.now()); remind(s, config, Date.now()); });
      wait = Math.min(wait * 2, 5 * MIN);
    }
    const state = readState(root);
    if (once || (wakes(state) && mine())) {
      if (!once) await update(root, s => { if (s.run?.token === token) s.run = null; });
      return print(state);
    }
    for (const end = Date.now() + wait; Date.now() < end;) {
      await sleep(5e3);
      if (!mine()) break;
    }
    if (!mine()) break;
  }
  console.log('Replaced by a newer watch.mjs. Do not start this one again.');
  process.exitCode = 3;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) await main(process.argv.slice(2));

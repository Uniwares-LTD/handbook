// Read-only GitHub collector for the morning summary. Only GET requests and GraphQL queries.
// Run it from the tracker folder, or add --root <folder>. It covers the organizations in tracker.json.
//   node collect.mjs [--since <ISO>]              collect lists -> daily/raw/<UTC>.json + digest on stdout
//   node collect.mjs --show <ref> [...]           issues/PRs: body, recent comments, linked PRs; <ref> is owner/repo#1 or a full link
//        [--brief]          state, status, CI, merge date and the last comment only
//        [--since <ISO>]    only comments after this time   [--comments N] [--chars N]
//        a link that ends in #issuecomment-<id> also prints that comment in full
import fs from 'node:fs';
import path from 'node:path';
import { gh, loadTracker } from './lib.mjs';

const argv = process.argv.slice(2);
const { root, config } = loadTracker(argv);
const unknown = argv.find(a => a.startsWith('--') && !['--since', '--show', '--brief', '--comments', '--chars', '--root'].includes(a));
if (unknown) { console.error(`Unknown option ${unknown}; see the comment at the top of this script.`); process.exit(1); }
const opt = (name, fallback) => {
  const i = argv.indexOf(name);
  return i < 0 ? fallback : argv[i + 1];
};
const errors = [];

async function graphql(query, variables, label = 'GraphQL') {
  const res = JSON.parse(await gh(['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables })));
  if (res.errors) errors.push(`${label}: ${res.errors.map(e => e.message).join('; ').slice(0, 300)}`);
  return res.data;
}
async function attempt(label, fn, fallback) {
  try { return await fn(); } catch (e) { errors.push(`${label}: ${e.message}`); return fallback; }
}
async function pool(items, size, fn) {
  const out = []; let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}
const count = (list, label) => {
  const n = errors.filter(e => e.startsWith(label)).length;
  return n ? `${list.length}, INCOMPLETE: ${n} lookup(s) failed` : list.length;
};
const day = s => (s || '').slice(0, 10);
const flat = (s, n) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);

const login = (await gh(['api', 'user', '--jq', '.login'])).trim();
if (login.toLowerCase() !== config.login.toLowerCase()) {
  console.error(`Active gh login is ${login}, expected ${config.login}. Not switching accounts; stopping.`);
  process.exit(1);
}

const COMMON = `number title url createdAt updatedAt author{login} repository{nameWithOwner}
  comments(last:20){totalCount nodes{author{login} createdAt url body}}`;
const PROJECT = `projectItems(first:5){nodes{project{title} fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}}}}`;
const PR = `isDraft state mergeable merged mergedAt baseRefName headRefOid additions deletions reviewDecision
  commits(last:1){nodes{commit{statusCheckRollup{state}}}}
  reviews(last:10,author:"${login}"){nodes{state submittedAt commit{oid}}}`;

// ---------- --show ----------
if (argv.includes('--show')) {
  const brief = argv.includes('--brief'), after = opt('--since', '');
  if (after && Number.isNaN(Date.parse(after))) { console.error('--since needs an ISO time.'); process.exit(1); }
  const nComments = Number(opt('--comments', after ? 20 : brief ? 1 : 4)), chars = Number(opt('--chars', brief ? 300 : 1500));
  const wanted = [], single = [];
  for (const a of argv) {
    const m = /^(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)(?:#|\/(?:issues|pull)\/)(\d+)(?:[/?#].*)?$/.exec(a);
    if (m) wanted.push(`${m[1]}#${m[2]}`);
    else if (/[/#]/.test(a) && a !== after && a !== opt('--root')) { console.error(`Not an issue or PR reference: ${a}`); process.exit(1); }
    const id = m && /#issuecomment-(\d+)$/.exec(a)?.[1];
    if (id) single.push([m[1], id]);
  }
  const refs = [...new Set(wanted)];
  if (!refs.length) { console.error('Give at least one owner/repo#number.'); process.exit(1); }
  const shown = await pool(refs, 4, ref => attempt(ref, async () => {
    const [, owner, name, number] = /^(.+)\/(.+)#(\d+)$/.exec(ref);
    const refsQ = `timelineItems(last:30,itemTypes:[CROSS_REFERENCED_EVENT]){nodes{... on CrossReferencedEvent{source{... on PullRequest{url title state isDraft baseRefName mergedAt}}}}}`;
    const d = await graphql(`query($o:String!,$n:String!,$i:Int!,$c:Int!){repository(owner:$o,name:$n){issueOrPullRequest(number:$i){__typename
      ... on Issue{title url state stateReason body assignees(first:10){nodes{login}} ${PROJECT} ${refsQ} comments(last:$c){totalCount nodes{author{login} createdAt url body}}}
      ... on PullRequest{title url body ${PR} ${PROJECT} ${refsQ} comments(last:$c){totalCount nodes{author{login} createdAt url body}}}}}}`,
      { o: owner, n: name, i: Number(number), c: nComments }, ref);
    const x = d?.repository?.issueOrPullRequest;
    if (!x) throw new Error('not found');
    const cut = s => (s || '').length > chars ? `${s.slice(0, chars)}\n[cut, ${s.length} characters in total]` : s || '';
    const out = [`===== ${ref} ${x.__typename} ${x.state}${x.stateReason ? '/' + x.stateReason : ''} · ${x.title}`, x.url];
    const status = x.projectItems.nodes.map(p => p.fieldValueByName?.name).filter(Boolean).join(', ');
    if (status) out.push(`Project status: ${status}`);
    if (x.assignees) out.push(`Assignees: ${x.assignees.nodes.map(a => a.login).join(', ') || 'none'}`);
    if (x.__typename === 'PullRequest') out.push(prFacts(x) + (x.mergedAt ? ` · merged ${x.mergedAt}` : ''));
    const comments = x.comments.nodes.filter(c => !after || Date.parse(c.createdAt) > Date.parse(after));
    if (after && comments.length === nComments && x.comments.totalCount > nComments) out.push(`There may be more new comments than the ${nComments} read; raise --comments.`);
    if (!brief) out.push('--- body', cut(x.body));
    out.push(`--- ${comments.length} of ${x.comments.totalCount} comments${after ? ` (after ${after})` : ', newest'}`);
    for (const c of comments) out.push(`[${c.author?.login} ${c.createdAt}] ${c.url}\n${cut(c.body)}`);
    const prs = x.timelineItems.nodes.map(n => n.source).filter(s => s?.url);
    if (prs.length && !brief) out.push('--- PRs that reference it', ...prs.map(p => `${p.state}${p.isDraft ? ' draft' : ''} -> ${p.baseRefName} ${day(p.mergedAt)} ${p.url} ${flat(p.title, 90)}`));
    return out.join('\n');
  }, `===== ${ref} FAILED`));
  shown.push(...await pool(single, 4, ([repo, id]) => attempt(`${repo} comment ${id}`, async () => {
    const c = JSON.parse(await gh(['api', `repos/${repo}/issues/comments/${id}`]));
    return `===== comment ${c.html_url}\n[${c.user?.login} ${c.created_at}]\n${c.body}`;
  }, `===== comment ${id} FAILED`)));
  console.log(shown.join('\n\n'));
  if (errors.length) console.log(`\nERRORS\n${errors.join('\n')}`);
  process.exit(errors.length ? 1 : 0);
}

// ---------- collect ----------
function prFacts(p) {
  const mine = p.reviews.nodes.at(-1);
  const ci = p.commits.nodes[0]?.commit.statusCheckRollup?.state || 'none';
  const review = mine ? `${mine.state}${mine.commit?.oid === p.headRefOid ? ' on current head' : ', newer commits since'}` : 'none';
  return `${p.isDraft ? 'draft' : 'ready'} · ${p.mergeable} · CI ${ci} · +${p.additions}/-${p.deletions} · base ${p.baseRefName} · my review: ${review}`;
}
async function search(label, q, fields, max = 1000) {
  return attempt(label, async () => {
    const nodes = []; let after = null, total = 0;
    do {
      const d = await graphql(`query($q:String!,$a:String){search(type:ISSUE,query:$q,first:40,after:$a){issueCount pageInfo{hasNextPage endCursor} nodes{__typename ... on Issue{${COMMON} ${fields.issue || ''}} ... on PullRequest{${COMMON} ${fields.pr || ''}}}}}`, { q, a: after }, label);
      if (!d?.search) throw new Error('no search result');
      total = d.search.issueCount;
      nodes.push(...d.search.nodes.filter(n => n?.url));
      after = d.search.pageInfo.hasNextPage ? d.search.pageInfo.endCursor : null;
    } while (after && nodes.length < max);
    if (nodes.length < total) errors.push(`${label}: got ${nodes.length} of ${total}`);
    return nodes;
  }, []);
}

const started = new Date();
const since = new Date(opt('--since', new Date(started - 7 * 864e5).toISOString())).toISOString();
const sinceQ = since.slice(0, 19) + 'Z';
if (!config.organizations.length) { console.error('tracker.json has no organizations.'); process.exit(1); }
const scope = config.organizations.map(o => `user:${o}`).join(' '); // "user:" also matches organizations
const inScope = new Set(config.organizations.map(o => o.toLowerCase()));

const slim = n => {
  const mine = n.comments.nodes.filter(c => c.author?.login === login).at(-1);
  const last = n.comments.nodes.at(-1);
  return {
    ref: `${n.repository.nameWithOwner}#${n.number}`, type: n.__typename, title: n.title, url: n.url, author: n.author?.login,
    created: n.createdAt, updated: n.updatedAt, status: n.projectItems?.nodes.map(p => p.fieldValueByName?.name).filter(Boolean).join(', ') || undefined,
    myLastComment: mine?.createdAt || (n.comments.totalCount > 20 ? 'older than last 20 comments' : null),
    lastComment: last ? { by: last.author?.login, at: last.createdAt, url: last.url, text: flat(last.body, 300) } : null,
    pr: n.headRefOid ? prFacts(n) : undefined, closedAt: n.closedAt,
  };
};

async function builds() {
  const main = /^(main|master|dev|_[\w-]+)$/; // the integration branch and the _<environment> branches
  const repos = config.buildRepositories;
  const found = await pool(repos, 4, repo => attempt(`builds ${repo}`, async () => {
    const runs = JSON.parse(await gh(['api', '--method', 'GET', `repos/${repo}/actions/runs?per_page=50&created=>=${sinceQ}`])).workflow_runs
      .filter(r => r.status === 'completed' && r.conclusion !== 'skipped' && r.conclusion !== 'cancelled');
    const seen = new Set(), out = [];
    for (const r of runs) {
      const key = `${r.name}|${r.head_branch}`;
      if (!main.test(r.head_branch) || seen.has(key)) continue;
      seen.add(key);
      if (r.conclusion === 'failure' || r.conclusion === 'startup_failure' || r.conclusion === 'timed_out') out.push({ repo, workflow: r.name, branch: r.head_branch, at: r.created_at, url: r.html_url });
    }
    const lastFive = runs.slice(0, 5);
    if (lastFive.length === 5 && lastFive.every(r => /failure|timed_out/.test(r.conclusion))) out.unshift({ repo, workflow: 'ALL recent runs failing', branch: '*', at: lastFive[0].created_at, url: lastFive[0].html_url });
    return out;
  }, []));
  return found.flat();
}

const [assigned, myPRs, requested, assignedPRs, unassigned, closed, mentions, notifications, failing] = await Promise.all([
  search('assigned issues', `is:issue is:open archived:false assignee:${login} ${scope}`, { issue: PROJECT }),
  search('my PRs', `is:pr is:open archived:false author:${login} ${scope}`, { pr: PR }),
  search('review requests', `is:pr is:open archived:false review-requested:${login} ${scope}`, { pr: PR }),
  search('assigned PRs', `is:pr is:open archived:false assignee:${login} -author:${login} ${scope}`, { pr: PR }),
  search('new unassigned', `is:issue is:open archived:false no:assignee created:>=${sinceQ} ${scope}`, { issue: PROJECT }),
  search('closed', `is:issue is:closed assignee:${login} closed:>=${sinceQ} ${scope}`, { issue: 'closedAt' }),
  search('mentions', `is:open archived:false mentions:${login} updated:>=${sinceQ} ${scope}`, { pr: PR }),
  attempt('notifications', async () => JSON.parse(await gh(['api', '--method', 'GET', '--paginate', '--slurp', `notifications?all=true&per_page=50&since=${sinceQ}`])).flat().filter(n => inScope.has(n.repository.owner.login.toLowerCase())), []),
  builds(),
]);

// A PR waits on me when my review is requested or I am its assignee; list each one once.
const reviews = [...new Map([...requested, ...assignedPRs].map(n => [n.url, n])).values()];
const reviewUrls = new Set(reviews.map(n => n.url));
const asks = [];
for (const n of mentions) {
  for (const c of n.comments.nodes) {
    if (c.author?.login === login || c.createdAt < since || !new RegExp(`@${login}\\b`, 'i').test(c.body)) continue;
    const answered = n.comments.nodes.some(m => m.author?.login === login && m.createdAt > c.createdAt);
    asks.push({ ref: `${n.repository.nameWithOwner}#${n.number}`, title: n.title, draft: n.isDraft || undefined, by: c.author?.login, at: c.createdAt, url: c.url, commentedSince: answered, text: flat(c.body, 400) });
  }
}
asks.sort((a, b) => b.at.localeCompare(a.at));

const result = {
  runAt: started.toISOString(), since, login,
  urgentBuilds: failing, assigned: assigned.map(slim), myPRs: myPRs.map(slim),
  reviews: reviews.map(slim), asks, newUnassigned: unassigned.map(slim), closed: closed.map(slim),
  mentionsWithoutAsk: mentions.filter(n => !reviewUrls.has(n.url)).map(n => n.url).filter(u => !asks.some(a => a.url.startsWith(u + '#'))),
  notifications: notifications.filter(n => ['mention', 'team_mention', 'review_requested', 'assign', 'security_alert'].includes(n.reason))
    .map(n => ({ reason: n.reason, repo: n.repository.full_name, title: n.subject.title, updated: n.updated_at, url: n.subject.url })),
  gaps: ['Org Priority field not read', 'Comment scan covers the last 20 comments per item', ...errors],
};
const dir = path.join(root, 'daily/raw');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${started.toISOString().replace(/[-:]|\.\d+/g, '')}.json`);
fs.writeFileSync(file, JSON.stringify(result, null, 1));

const p = console.log;
p(`runAt ${result.runAt} · since ${since} · ${((Date.now() - started) / 1000).toFixed(0)}s · ${file}`);
p(`\n# Failing builds (${count(failing, 'builds')})`);
for (const b of failing) p(`${b.repo} ${b.workflow} [${b.branch}] ${b.at} ${b.url}`);
p(`\n# Assigned (${count(assigned, 'assigned issues')}): ref | status | created | my last comment | last comment by | title`);
for (const i of result.assigned) p(`${i.ref} | ${i.status || '-'} | ${day(i.created)} | ${/^\d/.test(i.myLastComment || '') ? day(i.myLastComment) : i.myLastComment || 'never'} | ${i.lastComment ? `${i.lastComment.by} ${day(i.lastComment.at)}` : '-'} | ${i.title.slice(0, 90)}`);
p(`\n# My PRs (${count(myPRs, 'my PRs')})`);
for (const i of result.myPRs) p(`${i.ref} ${i.pr} | updated ${day(i.updated)} | ${i.title.slice(0, 80)}`);
p(`\n# PRs waiting on me, review requested or assigned (${reviews.length}; requests ${count(requested, 'review requests')}, assigned ${count(assignedPRs, 'assigned PRs')})`);
for (const i of result.reviews) p(`${i.ref} by ${i.author} ${i.pr} | ${i.title.slice(0, 80)}`);
const byRef = Map.groupBy(asks, a => a.ref);
p(`\n# Comments that mention me (${count(asks, 'mentions')} on ${byRef.size} items), newest 2 per item; "later comment" = I commented afterwards, which may or may not answer it`);
for (const [ref, list] of byRef) {
  p(`${ref}${list[0].draft ? ' draft' : ''} | ${list[0].title.slice(0, 70)}${list.length > 2 ? ` | +${list.length - 2} earlier` : ''}`);
  for (const a of list.slice(0, 2)) p(`   ${a.by} ${a.at.slice(0, 16)}${a.commentedSince ? ' [later comment]' : ''} ${a.url} ${a.text.slice(0, 200)}`);
}
p(`\n# New, unassigned (${count(unassigned, 'new unassigned')})`);
for (const i of result.newUnassigned) p(`${i.ref} ${day(i.created)} by ${i.author} | ${i.title.slice(0, 100)}`);
p(`\n# Closed since (${count(closed, 'closed')})`);
p(result.closed.map(i => i.ref).join(', '));
p(`\n# Gaps\n${result.gaps.join('\n')}`);

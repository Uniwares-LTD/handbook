// Carries copied text to every adopting repository. Not copied to consumers; identical in both
// handbooks, which differ only in adopters.json.
//   detect  compares what sync writes at two revisions; a difference needs a rollout issue.
//   report  finds every adopter on GitHub and compares its default branch with the Handbook.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const home = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Consumers copy these by hand before they sync.
export const copiedScripts = ['scripts/handbook.mjs', 'scripts/handbook-integration.mjs'];
const lf = text => text.replace(/\r\n/g, '\n');
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const temporary = () => mkdtempSync(path.join(tmpdir(), 'handbook-carry-'));
const remove = directory => rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
const files = (root, at = '') => readdirSync(path.join(root, at), { withFileTypes: true })
  .flatMap(item => item.isDirectory() ? files(root, path.posix.join(at, item.name)) : [path.posix.join(at, item.name)]);

// One committed revision as plain files, with the line endings Git stores.
export function extract(repository, revision, target = temporary()) {
  const archive = execFileSync('git', ['-C', repository, '-c', 'core.autocrlf=false', 'archive', '--format=tar', revision], { windowsHide: true, timeout: 60000, maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-'], { cwd: target, input: archive, windowsHide: true, timeout: 60000 });
  return target;
}
const integration = source => import(pathToFileURL(path.join(source, 'scripts/handbook-integration.mjs')).href);

// Everything a consumer would receive: a sync with every shared skill and option, and the copied scripts.
export async function render(source) {
  const { syncEntrypoints } = await integration(source);
  const { skills } = JSON.parse(readFileSync(path.join(source, 'handbook-contract.json'), 'utf8'));
  const output = {};
  for (const options of [{}, { agentTierPilot: true }]) {
    const root = temporary();
    try {
      const put = (file, text) => { mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); writeFileSync(path.join(root, file), text); };
      put('handbook.json', JSON.stringify({ version: 1, kind: 'consumer', technologySkills: skills, preferences: '.agents/repository.md', ...options }));
      put('.agents/repository.md', '## Branches\n\n- Integration branch: main\n- Deployment branches: none\n');
      put('.agents/agents/local-role.md', '---\nname: local-role\ndescription: A role the consumer owns\n---\n\nRole.\n');
      put('AGENTS.md', '# Consumer\n');
      syncEntrypoints(root, { source, write: true, claudeVersion: '99.0.0' });
      for (const file of files(root)) output[`${JSON.stringify(options)} ${file}`] = lf(readFileSync(path.join(root, file), 'utf8'));
    } finally { remove(root); }
  }
  for (const file of copiedScripts) output[file] = lf(readFileSync(path.join(source, file), 'utf8'));
  return output;
}
export function differences(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(file => before[file] !== after[file]).map(file => file.replace(/^\{.*?\} /, '')).filter((file, i, all) => all.indexOf(file) === i).sort();
}

const issue = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/;
// The rollout link stands on the "Guidance scope: hybrid" line or on a line of its own.
export function rolloutLink(body) {
  const plain = lf(String(body ?? '')).replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/^(`{3,}|~{3,})[\s\S]*?^\1.*$/gm, '');
  const line = plain.split('\n').find(text => /^\s*(?:[-*]\s+)?\**Guidance (?:rollout\**:|scope\**:\**\s*[`*]*hybrid\b)/i.test(text) && issue.test(text));
  return line?.match(issue)[0];
}
export async function detect(repository, { base, head = 'HEAD', body } = {}) {
  // Compare with the common ancestor, so changes merged to the base meanwhile do not count.
  const from = git(repository, 'merge-base', base, head), folders = [];
  try {
    for (const revision of [from, head]) folders.push(extract(repository, revision));
    const changed = differences(await render(folders[0]), await render(folders[1]));
    const link = rolloutLink(body);
    const errors = changed.length && !link
      ? ['This change alters text that project repositories hold as a copy. Create the rollout issue, then add "Guidance rollout: <issue URL>" to the PR text (docs/onboarding.md, "Carry copied text to every repository").'] : [];
    return { ok: !errors.length, errors, changed, rollout: link ?? null };
  } finally { folders.forEach(remove); }
}

const once = (command, args) => new Promise((resolve, reject) => execFile(command, args, { encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 64 * 1024 * 1024 },
  (error, stdout, stderr) => error ? reject(new Error(String(stderr || error.message).trim().split('\n').at(-1))) : resolve(stdout)));
// A dropped connection is common enough to retry; any other error is final.
async function run(command, args) {
  for (let attempt = 1; ; attempt++) {
    try { return await once(command, args); }
    catch (error) { if (attempt === 3 || !/timeout|timed out|connection|reset|EOF|SSL|TLS|50[0-4]/i.test(error.message)) throw error; }
  }
}
const query = `query($owner:String!,$endCursor:String){repositoryOwner(login:$owner){repositories(first:100,after:$endCursor,ownerAffiliations:OWNER){pageInfo{hasNextPage endCursor} nodes{nameWithOwner isArchived defaultBranchRef{name} object(expression:"HEAD:handbook.json"){... on Blob{text}}}}}}`;
export async function findAdopters(owner) {
  const pages = JSON.parse(await run('gh', ['api', 'graphql', '--paginate', '--slurp', '-f', `owner=${owner}`, '-f', `query=${query}`]));
  if (pages.some(page => !page.data?.repositoryOwner)) throw new Error(`Owner ${owner} could not be read.`);
  return pages.flatMap(page => page.data.repositoryOwner.repositories.nodes).filter(node => !node.isArchived && node.object?.text).flatMap(node => {
    let kind = 'consumer';
    try { ({ kind } = JSON.parse(node.object.text)); } catch { /* a broken file still marks an adopter; its sync reports the error */ }
    return kind === 'consumer' ? [{ repository: node.nameWithOwner, branch: node.defaultBranchRef.name }] : [];
  });
}
const parts = ['/AGENTS.md', '/CLAUDE.md', '/handbook.json', '/.agents/', '/.claude/', '/.codex/', '/scripts/'];
async function checkout(repository, branch, target) {
  const login = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true'];
  await run('git', [...login, 'clone', '--quiet', '--depth', '1', '--filter=blob:none', '--no-checkout', '--branch', branch, `https://github.com/${repository}.git`, target]);
  await run('git', ['-C', target, 'config', 'core.autocrlf', 'false']);
  await run('git', ['-C', target, 'sparse-checkout', 'set', '--no-cone', ...parts]);
  await run('git', ['-C', target, ...login, 'checkout', '--quiet']);
}
// Compares a checkout with the Handbook by syncing it; the caller owns the temporary checkout.
export async function compare(root, source, { known = () => false } = {}) {
  const { syncEntrypoints } = await integration(source);
  const config = JSON.parse(readFileSync(path.join(root, 'handbook.json'), 'utf8')), stale = [], custom = [];
  for (const file of copiedScripts) {
    const target = path.join(root, file), text = existsSync(target) ? lf(readFileSync(target, 'utf8')) : null;
    if (text === lf(readFileSync(path.join(source, file), 'utf8'))) continue;
    (text === null || known(file, text) ? stale : custom).push(file);
  }
  // Sync refuses the startup hook beside an old launcher; give it the current one to see the full difference.
  for (const file of copiedScripts) { mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); writeFileSync(path.join(root, file), readFileSync(path.join(source, file))); }
  const { warnings, changed } = syncEntrypoints(root, { source, write: true, claudeVersion: '99.0.0' });
  if (!changed.length && warnings.some(text => /handbook\.json/.test(text) && /invalid/i.test(text))) throw new Error(warnings[0]);
  stale.push(...changed);
  custom.push(...warnings.filter(text => /preserved customized|customized\/unmanaged|unmanaged or customized|a changed copy|not the Handbook hook|must be (?:a list|lists|an object)/i.test(text)));
  const optedOut = [['claudeSessionStartRouting', false], ['agentsSessionContract', false], ['gates', 'none'], ['codexRules', false]].filter(([key, value]) => config[key] === value).map(([key]) => key);
  return { state: custom.length ? 'customized' : stale.length ? 'outdated' : 'current', ...(stale.length ? { outdated: [...new Set(stale)] } : {}), ...(custom.length ? { customized: custom } : {}), ...(optedOut.length ? { optedOut } : {}) };
}
// The local copy of main may be older than GitHub's; comparing with it would call old repositories current.
// One small request asks for its revision; a fetch follows only when that is new.
export async function updateMain(repository) {
  const latest = (await run('git', ['-C', repository, 'ls-remote', 'origin', 'refs/heads/main'])).split(/\s/)[0];
  if (!latest) throw new Error('The Handbook main could not be read from GitHub.');
  if (latest === git(repository, 'rev-parse', 'refs/remotes/origin/main')) return false;
  await run('git', ['-C', repository, 'fetch', '--quiet', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main']);
  return true;
}
export async function report(repository, { revision = 'refs/remotes/origin/main', adopters = JSON.parse(readFileSync(path.join(repository, 'adopters.json'), 'utf8')), find = findAdopters, fetch = checkout } = {}) {
  const results = [], add = (name, value) => results.push({ repository: name, ...value });
  const found = (await Promise.all(adopters.owners.map(async owner => { try { const own = await find(owner); if (!own.length) add(owner, { state: 'unreadable', reason: 'no adopter is visible to this GitHub login' }); return own; } catch (error) { add(owner, { state: 'unreadable', reason: error.message }); return []; } }))).flat();
  const source = extract(repository, revision);
  const known = (file, text) => { try { return git(repository, 'log', '--format=%H', revision, '--', file).split('\n').some(commit => { try { return lf(execFileSync('git', ['-C', repository, 'show', `${commit}:${file}`], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })) === text; } catch { return false; } }); } catch { return false; } };
  try {
    const queue = [...found];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let next; (next = queue.shift());) {
        const reason = adopters.excluded?.[next.repository];
        if (reason) { add(next.repository, { state: 'excluded', reason }); continue; }
        const root = temporary();
        try { await fetch(next.repository, next.branch, root); add(next.repository, { branch: next.branch, ...await compare(root, source, { known }) }); }
        catch (error) { add(next.repository, { branch: next.branch, state: 'unreadable', reason: error.message }); }
        finally { remove(root); }
      }
    }));
  } finally { remove(source); }
  results.sort((a, b) => a.repository.localeCompare(b.repository));
  return { ok: results.length > 0 && results.every(({ state }) => ['current', 'excluded'].includes(state)), handbook: git(repository, 'rev-parse', revision), repositories: results };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, ...args] = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i += 2) {
      const key = { '--base': 'base', '--head': 'head', '--body-file': 'bodyFile', '--revision': 'revision' }[args[i]];
      if (!key || !args[i + 1] || args[i + 1].startsWith('-')) throw new Error('Use detect --base REF [--head REF] [--body-file FILE], or report [--revision REF].');
      options[key] = args[i + 1];
    }
    let result;
    if (command === 'detect') {
      // In a workflow the text and commits come from the event file, so nothing reaches a shell.
      const pull = !options.base && process.env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request : undefined;
      if (!options.base && !pull) throw new Error('Give --base REF, or run in a pull_request workflow.');
      result = await detect(home, pull ? { base: pull.base.sha, head: pull.head.sha, body: pull.body } : { base: options.base, head: options.head, body: options.bodyFile && readFileSync(options.bodyFile, 'utf8') });
    } else if (command === 'report') { if (!options.revision) await updateMain(home); result = await report(home, options.revision ? { revision: options.revision } : {}); }
    else throw new Error('Use detect or report.');
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

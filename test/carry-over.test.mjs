import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, copiedScripts, detect, differences, render, report, rolloutLink, updateMain } from '../scripts/carry-over.mjs';

const home = fileURLToPath(new URL('..', import.meta.url));
const temporary = t => { const directory = mkdtempSync(path.join(tmpdir(), 'carry-over-')); t.after(() => rmSync(directory, { recursive: true, force: true, maxRetries: 3 })); return directory; };
// The Handbook files a sync reads, in a disposable folder that a test may change.
function handbook(t) {
  const root = temporary(t);
  for (const item of ['.agents', 'docs', 'scripts', 'handbook-contract.json', 'handbook.json', 'adopters.json']) cpSync(path.join(home, item), path.join(root, item), { recursive: true });
  return root;
}
const change = (root, file, edit) => { const target = path.join(root, file); writeFileSync(target, edit(readFileSync(target, 'utf8').replace(/\r\n/g, '\n'))); };
const optional = JSON.parse(readFileSync(path.join(home, 'handbook-contract.json'), 'utf8')).skills.find(name => name === 'playwright');

// Every test works in its own folders, so they can run side by side.
describe('carry-over', { concurrency: 3 }, () => {
test('a render sees changes to copied text and ignores text that is read live', async t => {
  const root = handbook(t), before = await render(root);
  assert(before['{} AGENTS.md'].includes('## Shared Handbook rules'));
  const after = async (file, edit) => { const old = readFileSync(path.join(root, file)); change(root, file, edit); const found = differences(before, await render(root)); writeFileSync(path.join(root, file), old); return found; };
  assert.deepEqual(await after('docs/guidance/communication.md', text => text.replace('lead with the result', 'start with the result')), []);
  assert.deepEqual(await after(`.agents/skills/${optional}/SKILL.md`, text => text + '\nMore detail.\n'), []);
  assert.deepEqual(await after('docs/guidance/communication.md', text => text.replace(/\n/g, '\r\n')), []);
  assert((await after(`.agents/skills/${optional}/SKILL.md`, text => text.replace(/^description: .*$/m, 'description: Changed.'))).includes(`.agents/skills/${optional}/SKILL.md`));
  assert.deepEqual(await after('docs/consumer-bootstrap.md', text => text + '\nNew step.\n'), ['.agents/handbook.md']);
  assert.deepEqual(await after('scripts/handbook.mjs', text => text + '\n// edited\n'), ['scripts/handbook.mjs']);
  assert((await after('docs/guidance/communication.md', text => text.replace(/(\*\*In a subagent\*\*\n\n)/, '$1- A new subagent rule.\n'))).some(file => file.startsWith('.claude/agents/')));
});

test('a change to copied text needs a rollout link in the PR text', async t => {
  const root = handbook(t), git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  change(root, 'docs/guidance/communication.md', text => text + '\nRead live.\n'); git('commit', '-qam', 'live');
  assert.deepEqual(await detect(root, { base, body: '' }), { ok: true, errors: [], changed: [], rollout: null });
  change(root, 'docs/consumer-bootstrap.md', text => text + '\nCopied.\n'); git('commit', '-qam', 'copied');
  const missing = await detect(root, { base, body: 'No link' });
  assert.equal(missing.ok, false); assert.deepEqual(missing.changed, ['.agents/handbook.md']);
  const url = 'https://github.com/example-org/handbook/issues/7';
  const linked = await detect(root, { base, body: `Guidance rollout: ${url}` });
  assert.equal(linked.ok, true); assert.equal(linked.rollout, url);
});

test('the rollout link counts only on its own line, outside comments and code blocks', () => {
  const url = 'https://github.com/example-org/handbook/issues/7';
  assert.equal(rolloutLink(`Text\r\n- **Guidance rollout:** ${url}\r\n`), url);
  assert.equal(rolloutLink(`Guidance scope: hybrid - copied hook, ${url}`), url);
  for (const body of [undefined, url, `See ${url}`, `<!-- Guidance rollout: ${url} -->`, '```\nGuidance rollout: ' + url + '\n```', 'Guidance rollout: pending', `Guidance scope: shared - ${url}`]) assert.equal(rolloutLink(body), undefined, String(body));
});

test('the report tells current, outdated, customized, excluded and unreadable repositories apart', async t => {
  const source = handbook(t);
  const git = (...args) => execFileSync('git', ['-C', source, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main'); const current = readFileSync(path.join(source, 'scripts/handbook.mjs'), 'utf8');
  change(source, 'scripts/handbook.mjs', text => text + '\n// earlier\n'); git('add', '-A'); git('commit', '-qm', 'earlier');
  const earlier = readFileSync(path.join(source, 'scripts/handbook.mjs'), 'utf8');
  writeFileSync(path.join(source, 'scripts/handbook.mjs'), current); git('commit', '-qam', 'now');
  const { syncEntrypoints } = await import('../scripts/handbook-integration.mjs');
  const consumer = (root, extra = {}) => {
    mkdirSync(path.join(root, '.agents'), { recursive: true }); mkdirSync(path.join(root, 'scripts'), { recursive: true });
    writeFileSync(path.join(root, 'handbook.json'), JSON.stringify({ version: 1, kind: 'consumer', technologySkills: [], preferences: '.agents/repository.md', ...extra }));
    writeFileSync(path.join(root, '.agents/repository.md'), '## Branches\n\n- Integration branch: main\n- Deployment branches: none\n');
    writeFileSync(path.join(root, 'AGENTS.md'), '# Product\n');
    for (const file of copiedScripts) cpSync(path.join(source, file), path.join(root, file));
    syncEntrypoints(root, { source, write: true, claudeVersion: '99.0.0' });
  };
  const edit = (root, file, text) => writeFileSync(path.join(root, file), text(readFileSync(path.join(root, file), 'utf8')));
  const states = {
    'o/current': root => consumer(root),
    'o/old-script': root => { consumer(root); edit(root, 'scripts/handbook.mjs', () => earlier); },
    'o/own-script': root => { consumer(root); edit(root, 'scripts/handbook.mjs', text => text + '\n// local\n'); },
    'o/no-block': root => { consumer(root); writeFileSync(path.join(root, 'AGENTS.md'), '# Product\n'); },
    'o/own-block': root => { consumer(root); edit(root, 'AGENTS.md', text => text.replace('before the first action', 'whenever')); },
    'o/opted-out': root => consumer(root, { claudeSessionStartRouting: false }),
    'o/bad-settings': root => { consumer(root); writeFileSync(path.join(root, '.claude/settings.json'), '{"hooks":{"SessionStart":{}}}'); },
    'o/broken': () => { throw new Error('TLS handshake timeout'); }
  };
  const result = await report(source, { revision: 'HEAD', adopters: { owners: ['o', 'gone', 'hidden'], excluded: { 'o/archived': 'archived' } },
    find: async owner => { if (owner === 'gone') throw new Error('not found'); if (owner === 'hidden') return []; return [...Object.keys(states), 'o/archived'].map(repository => ({ repository, branch: 'main' })); },
    fetch: async (repository, branch, root) => states[repository](root) });
  const state = Object.fromEntries(result.repositories.map(item => [item.repository, item.state]));
  assert.deepEqual(state, { gone: 'unreadable', hidden: 'unreadable', 'o/bad-settings': 'customized', 'o/archived': 'excluded', 'o/broken': 'unreadable', 'o/current': 'current', 'o/no-block': 'outdated', 'o/old-script': 'outdated', 'o/opted-out': 'current', 'o/own-block': 'customized', 'o/own-script': 'customized' });
  assert.deepEqual(result.repositories.find(item => item.repository === 'o/opted-out').optedOut, ['claudeSessionStartRouting']);
  assert.equal(result.ok, false);
  const good = await report(source, { revision: 'HEAD', adopters: { owners: ['o'] }, find: async () => [{ repository: 'o/current', branch: 'main' }], fetch: async (repository, branch, root) => states[repository](root) });
  assert.equal(good.ok, true);
  assert.equal((await report(source, { revision: 'HEAD', adopters: { owners: ['o'] }, find: async () => [] })).ok, false, 'finding no adopter is not success');
});

test('a report fetches the Handbook main only when GitHub has a newer one', async t => {
  const root = temporary(t), git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const remote = path.join(root, 'remote'), clone = path.join(root, 'clone');
  mkdirSync(remote); git(remote, 'init', '-q', '-b', 'main'); git(remote, 'commit', '-q', '--allow-empty', '-m', 'first');
  git(root, 'clone', '-q', remote, clone);
  assert.equal(await updateMain(clone), false);
  git(remote, 'commit', '-q', '--allow-empty', '-m', 'second');
  assert.equal(await updateMain(clone), true);
  assert.equal(git(clone, 'rev-parse', 'refs/remotes/origin/main'), git(remote, 'rev-parse', 'HEAD'));
  assert.equal(await updateMain(clone), false);
});

test('the Session contract fits its limit and is plain text that link checkers accept', () => {
  const guide = readFileSync(path.join(home, 'docs/guidance/communication.md'), 'utf8').replace(/\r\n/g, '\n');
  const contract = guide.split(/^(?=## )/m).find(part => part.startsWith('## Session contract\n')).trim();
  assert(contract.length <= 1500, `the contract has ${contract.length} characters`);
  assert.doesNotMatch(contract, /\]\(/);
});

test('the startup command prints the live contract, finds the Handbook from a worktree and never fails', t => {
  const root = temporary(t), git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const launcher = readFileSync(path.join(home, 'scripts/handbook.mjs'), 'utf8'), origin = launcher.match(/handbookOrigin = '([^']+)'/)[1];
  const shared = path.join(root, 'handbook'), product = path.join(root, 'product'), tree = path.join(root, 'elsewhere/deep/tree');
  for (const folder of [path.join(shared, 'docs/guidance'), path.join(product, 'scripts')]) mkdirSync(folder, { recursive: true });
  for (const folder of [shared, product]) git(folder, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(product, 'scripts/handbook.mjs'), launcher);
  git(product, 'add', '-A'); git(product, 'commit', '-qm', 'product'); git(product, 'worktree', 'add', '-q', tree);
  const env = { ...process.env }; delete env.VOXR_HANDBOOK_PATH; delete env.UNIWARES_HANDBOOK_PATH;
  const start = cwd => execFileSync(process.execPath, [path.join(cwd, 'scripts/handbook.mjs'), 'contract'], { encoding: 'utf8', env });
  assert.match(start(product), /could not be loaded .*Read "Session contract" in the Handbook's docs\/guidance\/communication\.md/);
  git(shared, 'remote', 'add', 'origin', origin);
  const publish = text => { writeFileSync(path.join(shared, 'docs/guidance/communication.md'), `# Guide\n\n## Session contract\n\n${text}\n\n## Next\n\nOther.\n`); git(shared, 'add', '-A'); git(shared, 'commit', '-qm', 'guide'); git(shared, 'update-ref', 'refs/remotes/origin/main', 'HEAD'); };
  publish('First rule.');
  for (const cwd of [product, tree]) { assert.match(start(cwd), /## Session contract\n\nFirst rule\.\n$/); assert(!start(cwd).includes('Other.')); }
  publish('Second rule.');
  assert.match(start(product), /Second rule\./);
  assert(existsSync(tree));
});
});

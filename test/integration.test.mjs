import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { checkReadiness, syncEntrypoints, syncTemplates, mapSections, permissionEntries, gatesFile, branchWarnings, subagentRules } from '../scripts/handbook-integration.mjs';

const source = fileURLToPath(new URL('..', import.meta.url));
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value));
const branches = '## Branches\n\n- Integration branch: dev\n- Deployment branches: _staging (from dev), _production (from _staging)\n';
const recommended = { env: { CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet' }, autoCompactWindow: 400000 };
function fixture(t, { settings = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'handbook-integration-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const config = { version: 1, kind: 'consumer', guidance: 'docs/local.md', sourceMap: 'docs/architecture.md#source-map', technologySkills: ['playwright'], tracking: 'tracking.json', preferences: '.agents/repository.md' };
  mkdirSync(path.join(root, '.agents'));
  writeFileSync(path.join(root, '.agents/repository.md'), `# Repository preferences\n\n## Work tracking\n\n- Issue language: Persian\n\n${branches}`);
  mkdirSync(path.join(root, 'docs'));
  writeFileSync(path.join(root, 'handbook.json'), JSON.stringify(config));
  writeFileSync(path.join(root, 'tracking.json'), JSON.stringify({ version: 1, provider: 'github', organization: 'example-org', title: 'Delivery', scope: 'organization', number: 3, url: 'https://github.com/orgs/example-org/projects/3', repositories: ['example-org/product'] }));
  writeFileSync(path.join(root, 'AGENTS.md'), `Run handbook:check. Read ${config.guidance} and ${config.sourceMap}.`);
  writeFileSync(path.join(root, 'docs/local.md'), '# Local\nRead [architecture](architecture.md#source-map).\n');
  writeFileSync(path.join(root, 'docs/architecture.md'), '# Architecture\n\n## Source map\n' + mapSections.map(name => `\n### ${name}\nUnknown; resolve from project evidence.\n`).join(''));
  if (settings) {
    mkdirSync(path.join(root, '.claude'), { recursive: true });
    writeJson(path.join(root, '.claude/settings.local.json'), recommended);
  }
  return root;
}

test('consumer sync is idempotent and offline readiness needs no clone or credentials', t => {
  const root = fixture(t);
  const first = syncEntrypoints(root, { source, write: true });
  assert(first.changed.includes('.agents/skills/maintain-project/SKILL.md'));
  assert(first.changed.includes('.claude/skills/playwright/SKILL.md'));
  assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
  assert.deepEqual(syncEntrypoints(root, { source }).warnings, []);
  assert.deepEqual(checkReadiness(root), { ready: true, warnings: [] });
  const wrapper = readFileSync(path.join(root, '.agents/skills/playwright/SKILL.md'), 'utf8');
  assert.match(wrapper, /Handbook bootstrap.*handbook.md/);
  assert.match(wrapper, /retained Handbook path and full revision/);
  assert.doesNotMatch(wrapper, /HANDBOOK_SETUP_REQUIRED/);
  // These instructions must be available before the private checkout exists.
  for (const text of [readFileSync(path.join(root, '.agents/handbook.md'), 'utf8')]) {
    assert.match(text, /HANDBOOK_SETUP_REQUIRED/);
    assert.match(text, /ask once for this task/);
    assert.match(text, /explicit setup request already grants approval/);
    assert.match(text, /-- --path set to that destination/);
    assert.match(text, /resume the original task/);
    assert.match(text, /If declined, do not ask again during this task/);
    assert.match(text, /do not repeatedly retry/);
    assert.match(text, /Client permission prompts may still be required/);
  }
});

test('readiness reports broken references, absent map sections and invalid metadata', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  writeFileSync(path.join(root, 'docs/local.md'), '[missing](missing.md)');
  writeFileSync(path.join(root, 'docs/architecture.md'), '## Source map\n### Components\n');
  const result = checkReadiness(root);
  assert(!result.ready);
  assert(result.warnings.some(w => w.includes('Broken reference')));
  assert(result.warnings.some(w => w.includes('Components')));
  assert(result.warnings.some(w => w.includes('Ownership')));
  writeFileSync(path.join(root, 'handbook.json'), '{broken');
  assert.match(checkReadiness(root).warnings[0], /handbook.json/);
});

test('shared reviewer is pinned and its pilot preserves both startup defaults', t => {
  const root = fixture(t, { settings: false });
  const entry = path.join(root, '.claude/agents/reviewer.md');
  const configPath = path.join(root, 'handbook.json');
  const config = readJson(configPath);
  syncEntrypoints(root, { source, write: true });
  const plain = readFileSync(entry, 'utf8');
  assert.match(plain, /REVISION:\.agents\/agents\/reviewer\.md/);
  assert.match(plain, /tools: Read, Grep, Glob, Bash/);
  assert.doesNotMatch(plain, /^model:/m);
  assert(!existsSync(path.join(root, '.agents/agents')));
  for (const enabled of [true, false]) {
    const selected = { ...config, agentsSessionContract: enabled, claudeSessionStartRouting: enabled };
    writeJson(configPath, selected);
    syncEntrypoints(root, { source, write: true });
    const agents = readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
    const settingsPath = path.join(root, '.claude/settings.json');
    const settings = readFileSync(settingsPath, 'utf8');
    writeJson(configPath, { ...selected, agentTierPilot: true });
    const dryRun = syncEntrypoints(root, { source });
    assert(dryRun.warnings.some(warning => warning.includes('.claude/agents/reviewer.md')));
    assert.equal(readFileSync(entry, 'utf8'), plain);
    assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, ['.claude/agents/reviewer.md']);
    assert.match(readFileSync(entry, 'utf8'), /^model: sonnet$/m);
    assert.equal(readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), agents);
    assert.equal(readFileSync(settingsPath, 'utf8'), settings);
    assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
    writeJson(configPath, selected);
    assert(syncEntrypoints(root, { write: true }).warnings.some(warning => warning.includes('pilot drift')));
    assert.match(readFileSync(entry, 'utf8'), /^model: sonnet$/m);
    syncEntrypoints(root, { source, write: true });
    assert.equal(readFileSync(entry, 'utf8'), plain);
  }
  writeJson(configPath, { ...config, agentTierPilot: 'yes' });
  const invalid = syncEntrypoints(root, { source, write: true });
  assert.deepEqual(invalid.changed, []);
  assert.match(invalid.warnings[0], /agentTierPilot must be a boolean/);
});

test('reviewer sync preserves an unmanaged wrapper and a consumer-owned role', t => {
  const root = fixture(t);
  const entry = path.join(root, '.claude/agents/reviewer.md');
  mkdirSync(path.dirname(entry), { recursive: true });
  const custom = '---\nname: reviewer\ndescription: custom\nmodel: opus\n---\nProject contract.\n';
  writeFileSync(entry, custom);
  const collision = syncEntrypoints(root, { source, write: true });
  assert(collision.warnings.some(warning => warning.includes('Preserved customized/unmanaged')));
  assert.equal(readFileSync(entry, 'utf8'), custom);
  const role = path.join(root, '.agents/agents/reviewer.md');
  mkdirSync(path.dirname(role), { recursive: true });
  writeFileSync(role, custom);
  assert(syncEntrypoints(root, { source, write: true }).warnings.some(warning => warning.includes('Consumer owns reviewer')));
  assert.equal(readFileSync(role, 'utf8'), custom);
  assert.equal(readFileSync(entry, 'utf8'), custom);
});

test('reviewer sync waits for bootstrap reconciliation and keeps a managed suffix', t => {
  const root = fixture(t, { settings: false });
  const bootstrap = path.join(root, '.agents/handbook.md');
  const wrapper = path.join(root, '.claude/agents/reviewer.md');
  writeFileSync(bootstrap, 'Consumer customization');
  assert(syncEntrypoints(root, { source, write: true }).warnings.some(warning => warning.includes('migration deferred')));
  assert(!existsSync(wrapper));
  writeFileSync(bootstrap, '');
  syncEntrypoints(root, { source, write: true });
  const initial = readFileSync(wrapper, 'utf8');
  writeFileSync(wrapper, initial + '\nLocal reviewer note.\n');
  const config = path.join(root, 'handbook.json');
  writeJson(config, { ...readJson(config), agentTierPilot: true });
  syncEntrypoints(root, { source, write: true });
  assert.match(readFileSync(wrapper, 'utf8'), /^model: sonnet$/m);
  assert.match(readFileSync(wrapper, 'utf8'), /Local reviewer note\.\n$/);
});

test('reviewer sync respects native names declared in nested files', t => {
  const root = fixture(t);
  const nested = path.join(root, '.claude/agents/team/inspection.md');
  mkdirSync(path.dirname(nested), { recursive: true });
  const custom = "---\nname: 'reviewer' # consumer role\ndescription: Project review\n---\n";
  writeFileSync(nested, custom);
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.warnings.some(warning => warning.includes('owns the reviewer name') && warning.includes('inspection.md')));
  assert.equal(readFileSync(nested, 'utf8'), custom);
  assert(!existsSync(path.join(root, '.claude/agents/reviewer.md')));
  const roles = path.join(root, '.agents/agents');
  mkdirSync(roles);
  writeFileSync(path.join(roles, 'reviewer.md'), '---\nname: reviewer\ndescription: Repository role\n---\n');
  syncEntrypoints(root, { source, write: true });
  assert(!existsSync(path.join(root, '.claude/agents/reviewer.md')));
});

test('reviewer sync leaves symlinked native directories untouched', t => {
  const root = fixture(t);
  const external = path.join(root, 'custom-agents');
  mkdirSync(external);
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  symlinkSync(external, path.join(root, '.claude/agents'), 'junction');
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.warnings.some(warning => warning.includes('Shared reviewer: Symlink')));
  assert(existsSync(path.join(root, '.claude/skills/review-change/SKILL.md')));
  assert(!existsSync(path.join(external, 'reviewer.md')));
});

test('reviewer sync never creates the target of a dangling native link', t => {
  const root = fixture(t);
  const target = path.join(root, 'missing-custom-reviewer.md');
  const entry = path.join(root, '.claude/agents/reviewer.md');
  mkdirSync(path.dirname(entry), { recursive: true });
  try {
    symlinkSync(target, entry, 'file');
  } catch (error) {
    if (process.platform === 'win32' && (error.code === 'EPERM' || error.code === 'EACCES')) {
      return t.skip('Windows file symlinks require local developer privileges.');
    }
    throw error;
  }
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.warnings.some(warning => warning.includes('Shared reviewer: Symlink')));
  assert(!existsSync(target));
  assert(existsSync(path.join(root, '.claude/skills/review-change/SKILL.md')));
});

test('reviewer pilot defers to an existing project model choice', t => {
  const root = fixture(t);
  const config = path.join(root, 'handbook.json');
  writeJson(config, { ...readJson(config), agentTierPilot: true });
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  const settings = path.join(root, '.claude/settings.json');
  const env = { CLAUDE_CODE_SUBAGENT_MODEL: 'opus' };
  writeJson(settings, { env });
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.warnings.some(warning => warning.includes('deferred to the configured')));
  assert.doesNotMatch(readFileSync(path.join(root, '.claude/agents/reviewer.md'), 'utf8'), /^model:/m);
  assert.deepEqual(readJson(settings).env, env);
  writeJson(settings, { ...readJson(settings), env: {} });
  writeJson(path.join(root, '.claude/settings.local.json'), { env });
  assert(syncEntrypoints(root, { source, write: true }).warnings.some(warning => warning.includes('settings.local.json')));
  assert.doesNotMatch(readFileSync(path.join(root, '.claude/agents/reviewer.md'), 'utf8'), /^model:/m);
});

test('source sync limits the model field to its managed reviewer', t => {
  const root = fixture(t, { settings: false });
  const config = path.join(root, 'handbook.json');
  writeJson(config, { ...readJson(config), kind: 'source', agentTierPilot: true });
  const roles = path.join(root, '.agents/agents');
  mkdirSync(roles, { recursive: true });
  cpSync(path.join(source, '.agents/agents/reviewer.md'), path.join(roles, 'reviewer.md'));
  writeFileSync(path.join(roles, 'local-review.md'), '---\nname: local-review\ndescription: Local reviewer\n---\n');
  mkdirSync(path.join(root, '.agents/skills'));
  cpSync(path.join(source, '.agents/skills/review-change'), path.join(root, '.agents/skills/review-change'), { recursive: true });
  syncEntrypoints(root, { write: true });
  const directory = path.join(root, '.claude/agents');
  assert.match(readFileSync(path.join(directory, 'reviewer.md'), 'utf8'), /^model: sonnet$/m);
  assert.doesNotMatch(readFileSync(path.join(directory, 'local-review.md'), 'utf8'), /^model:/m);
});

test('consumer upgrade preserves settings; Claude routing is on unless set to false', t => {
  const baselineSource = mkdtempSync(path.join(tmpdir(), 'handbook-routing-baseline-'));
  t.after(() => rmSync(baselineSource, { recursive: true, force: true }));
  for (const file of ['.agents/skills', 'handbook-contract.json', 'docs/consumer-bootstrap.md']) {
    const destination = path.join(baselineSource, file);
    mkdirSync(path.dirname(destination), { recursive: true });
    cpSync(path.join(source, file), destination, { recursive: true });
  }
  const bootstrap = path.join(baselineSource, 'docs/consumer-bootstrap.md');
  writeFileSync(bootstrap, readFileSync(bootstrap, 'utf8') + '\nOlder bootstrap fixture.\n');
  for (const enabled of [false, true, undefined]) {
    const root = fixture(t);
    syncEntrypoints(root, { source: baselineSource, write: true });
    const config = path.join(root, 'handbook.json');
    const settings = path.join(root, '.claude/settings.json');
    const consumerHook = { hooks: [{ type: 'command', command: 'local-hook' }] };
    const preferences = existsSync(settings) ? readJson(settings) : {};
    writeJson(settings, { ...preferences, permissions: { allow: ['Bash(local-check)'] }, hooks: { SessionStart: [consumerHook] } });
    writeFileSync(path.join(root, 'docs/local.md'), '[known warning](missing.md)');
    const baseline = checkReadiness(root).warnings;
    assert(baseline.length > 0);
    if (enabled !== undefined) writeJson(config, { ...readJson(config), claudeSessionStartRouting: enabled });
    assert(syncEntrypoints(root, { source, write: true }).changed.includes('.agents/handbook.md'));
    assert.deepEqual(checkReadiness(root).warnings.filter(warning => !baseline.includes(warning)), []);
    assert.deepEqual(syncEntrypoints(root, { source }).warnings, []);
    assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
    const after = readJson(settings);
    assert.deepEqual(after.permissions.allow, ['Bash(local-check)']);
    assert.deepEqual(after.hooks.SessionStart[0], consumerHook);
    assert.equal(after.hooks.SessionStart.length, enabled === false ? 1 : 2);
    if (enabled === false) continue;
    const command = after.hooks.SessionStart[1].hooks[0];
    const injected = execFileSync(process.execPath, command.args, { encoding: 'utf8' });
    assert(injected.startsWith('Startup excerpt of docs/guidance/communication.md; read the full guide at the retained Handbook revision.\n\n## Session contract\n'));
    for (const heading of ['## Session contract', '## Workflow adherence', '## Session and token economy']) {
      assert(injected.includes(heading + '\n'), heading);
    }
    for (const heading of ['# Communication guidance', '## Output for its audience']) assert(!injected.includes(heading + '\n'), heading);

    const badSource = mkdtempSync(path.join(tmpdir(), 'handbook-routing-source-'));
    t.after(() => rmSync(badSource, { recursive: true, force: true }));
    cpSync(baselineSource, badSource, { recursive: true });
    cpSync(path.join(source, 'docs/consumer-bootstrap.md'), path.join(badSource, 'docs/consumer-bootstrap.md'));
    mkdirSync(path.join(badSource, 'docs/guidance'));
    for (const text of ['', '# Wrong heading\n', '## Workflow adherence\n\n## Next section\nUnrelated text.\n', '## Workflow adherence\n' + 'a'.repeat(10000)]) {
      if (text) writeFileSync(path.join(badSource, 'docs/guidance/communication.md'), text);
      assert(syncEntrypoints(root, { source: badSource, write: true }).warnings.some(warning => warning.includes('under 10000 characters')));
      assert.deepEqual(readJson(settings).hooks, after.hooks);
    }
    writeJson(config, { ...readJson(config), claudeSessionStartRouting: false });
    const edited = structuredClone(after);
    edited.hooks.SessionStart[1].matcher = 'resume';
    writeJson(settings, edited);
    assert(syncEntrypoints(root, { write: true }).warnings.some(warning => warning.includes('preserved customized')));
    assert.deepEqual(readJson(settings), edited);
    writeJson(settings, after);
    syncEntrypoints(root, { write: true });
    assert.deepEqual(readJson(settings).hooks.SessionStart, [consumerHook]);
    assert.deepEqual(readJson(settings).permissions, after.permissions);
  }
});

const guideText = () => readFileSync(path.join(source, 'docs/guidance/communication.md'), 'utf8').replace(/\r\n/g, '\n');

test('the startup excerpt of the real guide stays within its limits', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const hook = readJson(path.join(root, '.claude/settings.json')).hooks.SessionStart[0].hooks[0];
  const injected = execFileSync(process.execPath, hook.args, { encoding: 'utf8' });
  assert(injected.length < 10000, `startup excerpt has ${injected.length} characters`);
  const contract = guideText().split(/^(?=#{1,2} )/m).find(part => part.startsWith('## Session contract\n')).trim();
  assert(contract.length <= 1500, `session contract has ${contract.length} characters`);
  assert(injected.includes(contract));
});

test('an intact full-guide routing hook is replaced by the startup excerpt on sync', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const settings = path.join(root, '.claude/settings.json');
  const current = readJson(settings);
  const guide = guideText().trim();
  const old = structuredClone(current);
  const args = old.hooks.SessionStart[0].hooks[0].args;
  args[2] = 'Handbook workflow routing:' + createHash('sha256').update(guide).digest('hex');
  args[3] = Buffer.from(guide).toString('base64');
  writeJson(settings, old);
  assert.deepEqual(checkReadiness(root), { ready: true, warnings: [] });
  const upgrade = syncEntrypoints(root, { source, write: true });
  assert(upgrade.changed.includes('.claude/settings.json'));
  assert(!upgrade.warnings.some(warning => warning.includes('customized')));
  assert.deepEqual(readJson(settings), current);
});

test('managed reviewer wrappers carry each subagent rule verbatim', t => {
  const rules = subagentRules(source);
  assert(rules.length > 0);
  for (const rule of rules) assert(guideText().includes('\n' + rule + '\n'), rule);
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  for (const file of [path.join(root, '.claude/agents/reviewer.md'), path.join(source, '.claude/agents/reviewer.md')]) {
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    for (const rule of rules) assert(text.includes('\n' + rule + '\n'), `${file}: ${rule}`);
    // A blank line separates the list from the managed marker, as Markdown formatters require.
    assert.match(text, /\n- [^\n]+\n\n<!-- handbook-managed:[a-f0-9]{64} -->\n$/, file);
  }
  // Without a source, the managed wrapper hash remains the offline check.
  assert.deepEqual(syncEntrypoints(root).warnings, []);
  assert.deepEqual(subagentRules(path.join(root, 'missing')), []);
});

test('subagent rule extraction joins wrapped bullets and stops at the list end', t => {
  const base = mkdtempSync(path.join(tmpdir(), 'handbook-rules-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const write = text => {
    mkdirSync(path.join(base, 'docs/guidance'), { recursive: true });
    writeFileSync(path.join(base, 'docs/guidance/communication.md'), text);
  };
  write('# Guide\r\n\r\n## Session and token economy\r\n\r\n**In the main thread**\r\n\r\n- Parent rule.\r\n\r\n' +
    '**In a subagent**\r\n\r\n- First rule\r\n  continues here.\r\n- Second rule.\r\n\r\nClosing prose.\r\n- Not a rule.\r\n\r\n## Next\r\n\r\n- Outside.\r\n');
  assert.deepEqual(subagentRules(base), ['- First rule continues here.', '- Second rule.']);
  write('# Guide\n\n## Session and token economy\n\n- No marker.\n\n## Other\n\n**In a subagent**\n\n- Wrong section.\n');
  assert.deepEqual(subagentRules(base), []);
});

test('readiness reports missing recommended Claude settings and sync never writes them', t => {
  const root = fixture(t, { settings: false });
  syncEntrypoints(root, { source, write: true });
  const settings = path.join(root, '.claude/settings.json');
  const localSettings = path.join(root, '.claude/settings.local.json');
  const warnings = checkReadiness(root).warnings;
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /env\.CLAUDE_CODE_SUBAGENT_MODEL to "sonnet" \(shared default\); a different value needs owner approval recorded in the repository adapter/);
  assert.match(warnings[1], /autoCompactWindow to 400000 \(shared default\)/);
  const synced = readJson(settings);
  assert.equal(synced.env, undefined);
  assert.equal(synced.autoCompactWindow, undefined);
  // Any recorded value, in either file, is an override rather than a gap.
  writeJson(settings, { ...synced, env: { CLAUDE_CODE_SUBAGENT_MODEL: 'opus' } });
  writeJson(localSettings, { autoCompactWindow: 200000 });
  assert.deepEqual(checkReadiness(root), { ready: true, warnings: [] });
  writeFileSync(localSettings, '{broken');
  const broken = checkReadiness(root).warnings;
  assert(broken.some(warning => warning.startsWith('.claude/settings.local.json:')));
  assert(broken.some(warning => warning.includes('autoCompactWindow')));
});

test('session contract is inlined into AGENTS.md, preserved when customized and removable', t => {
  const root = fixture(t);
  const agents = path.join(root, 'AGENTS.md');
  const config = path.join(root, 'handbook.json');
  const original = readFileSync(agents, 'utf8');
  writeFileSync(agents, '# Product agents\n\n' + original + '\n');
  syncEntrypoints(root, { source, write: true });
  const synced = readFileSync(agents, 'utf8');
  // Blank lines inside the markers keep Markdown formatters from rewriting the block.
  assert.match(synced, /^# Product agents\n\n<!-- handbook-session-contract:start -->\n\n## Session contract\n/);
  assert.match(synced, /\n\n<!-- handbook-session-contract:end [a-f0-9]{64} -->\n\n/);
  assert(synced.includes('Where to look') && synced.includes('maintain-docs'));
  assert(synced.endsWith(original + '\n'));
  assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
  assert.deepEqual(syncEntrypoints(root, { source }).warnings, []);
  assert.deepEqual(checkReadiness(root), { ready: true, warnings: [] });

  // A block written by the first release, without the blank lines, is intact and upgraded.
  const compact = synced.replace('start -->\n\n', 'start -->\n').replace('\n\n<!-- handbook-session-contract:end', '\n<!-- handbook-session-contract:end');
  writeFileSync(agents, compact);
  assert.deepEqual(checkReadiness(root), { ready: true, warnings: [] });
  const upgrade = syncEntrypoints(root, { source, write: true });
  assert(upgrade.changed.includes('AGENTS.md') && !upgrade.warnings.some(w => w.includes('customized')));
  assert.equal(readFileSync(agents, 'utf8'), synced);

  writeFileSync(agents, synced.replace('Where to look', 'Local closing list'));
  assert(syncEntrypoints(root, { source, write: true }).warnings.some(w => w.includes('preserved customized Handbook session contract')));
  assert.match(readFileSync(agents, 'utf8'), /Local closing list/);

  writeFileSync(agents, synced);
  writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), agentsSessionContract: false }));
  assert(syncEntrypoints(root, { source, write: true }).changed.includes('AGENTS.md'));
  assert.equal(readFileSync(agents, 'utf8'), '# Product agents\n\n' + original + '\n');

  // Front matter, a byte-order mark and CRLF endings survive insertion and removal.
  const crlf = '﻿---\r\nkind: agents\r\n---\r\n# Product agents\r\n\r\n' + original + '\r\n';
  writeFileSync(agents, crlf);
  writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), agentsSessionContract: true }));
  syncEntrypoints(root, { source, write: true });
  const framed = readFileSync(agents, 'utf8');
  assert.match(framed, /^﻿---\r\nkind: agents\r\n---\r\n# Product agents\r\n\r\n<!-- handbook-session-contract:start -->\r\n\r\n## Session contract\r\n/);
  assert.doesNotMatch(framed.replace(/\r\n/g, ''), /\n/);
  assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
  // Extra blank lines a formatter adds beside the markers are drift, not customization.
  writeFileSync(agents, framed.replace('start -->\r\n\r\n', 'start -->\r\n\r\n\r\n'));
  const spaced = syncEntrypoints(root, { source, write: true });
  assert(spaced.changed.includes('AGENTS.md') && !spaced.warnings.some(w => w.includes('customized')));
  assert.equal(readFileSync(agents, 'utf8'), framed);
  writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), agentsSessionContract: false }));
  syncEntrypoints(root, { source, write: true });
  assert.equal(readFileSync(agents, 'utf8'), crlf);

  const plain = fixture(t);
  syncEntrypoints(plain, { source, write: true });
  assert.match(readFileSync(path.join(plain, 'AGENTS.md'), 'utf8'), /^<!-- handbook-session-contract:start -->\n\n## Session contract\n[\s\S]*\n\n<!-- handbook-session-contract:end [a-f0-9]{64} -->\n\nRun handbook:check\./);
});

test('sync preserves custom instruction content and reports manually modified wrappers', t => {
  const root = fixture(t);
  writeFileSync(path.join(root, 'CLAUDE.md'), '# Local Claude\nKeep this.\n');
  syncEntrypoints(root, { source, write: true });
  assert.equal(readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n\n# Local Claude\nKeep this.\n');
  const file = path.join(root, '.claude/skills/playwright/SKILL.md');
  const original = readFileSync(file, 'utf8');
  writeFileSync(file, original.replace('Read and follow', 'Local override: read'));
  const result = syncEntrypoints(root, { write: true });
  assert(result.warnings.some(w => w.includes('Preserved customized')));
  assert.match(readFileSync(file, 'utf8'), /Local override/);
  assert(!result.changed.includes('.claude/skills/playwright/SKILL.md'));
});

test('metadata changes refresh managed references while preserving custom suffixes', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const canonical = path.join(root, '.agents/skills/playwright/SKILL.md');
  const claude = path.join(root, '.claude/skills/playwright/SKILL.md');
  writeFileSync(claude, readFileSync(claude, 'utf8') + '\nCustom suffix.\n');
  writeFileSync(canonical, readFileSync(canonical, 'utf8').replace(/^description: .+$/m, 'description: "Changed discovery text"'));
  const before = readFileSync(claude, 'utf8');
  assert(syncEntrypoints(root).warnings.some(w => w.includes('playwright')));
  assert.equal(readFileSync(claude, 'utf8'), before);
  syncEntrypoints(root, { write: true });
  assert.match(readFileSync(claude, 'utf8'), /Changed discovery text/);
  assert(readFileSync(claude, 'utf8').endsWith('Custom suffix.\n'));
});

test('unmanaged consumer skills survive adoption and removed skills are reported', t => {
  const root = fixture(t);
  mkdirSync(path.join(root, '.agents/skills/playwright'), { recursive: true });
  const file = path.join(root, '.agents/skills/playwright/SKILL.md');
  const own = '---\nname: playwright\ndescription: Local browser procedure\n---\nKeep local behavior.\n';
  writeFileSync(file, own);
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.warnings.some(w => w.includes('Preserved customized/unmanaged')));
  assert.equal(readFileSync(file, 'utf8'), own);
  rmSync(file);
  assert(syncEntrypoints(root).warnings.some(w => w.includes('Orphan Claude')));
});

test('gated commands merge add-only into the local list and Claude settings', t => {
  const root = fixture(t);
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  writeFileSync(path.join(root, '.claude/settings.json'), JSON.stringify({ model: 'keep', permissions: { ask: ['Bash(make deploy *)'], allow: ['Bash(npm test)'] } }));
  writeFileSync(path.join(root, gatesFile), JSON.stringify({ ask: [['make', 'deploy'], ['gh', 'repo', 'delete']], denyRead: [] }));
  const first = syncEntrypoints(root, { source, write: true });
  assert(first.changed.includes(gatesFile) && first.changed.includes('.claude/settings.json'));
  const gates = JSON.parse(readFileSync(path.join(root, gatesFile), 'utf8'));
  assert.deepEqual(gates.ask.slice(0, 2), [['make', 'deploy'], ['gh', 'repo', 'delete']]);
  assert.equal(gates.ask.filter(c => c.join(' ') === 'gh repo delete').length, 1);
  const settings = JSON.parse(readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
  assert.equal(settings.model, 'keep');
  assert.deepEqual(settings.permissions.allow, ['Bash(npm test)']);
  const wanted = permissionEntries(gates);
  assert.equal(settings.permissions.ask[0], 'Bash(make deploy *)');
  assert(wanted.ask.every(e => settings.permissions.ask.includes(e)) && wanted.deny.every(e => settings.permissions.deny.includes(e)));
  assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
  assert.deepEqual(syncEntrypoints(root, { source }).warnings, []);
  settings.permissions.ask = settings.permissions.ask.filter(e => e !== 'Bash(gh repo delete *)');
  writeFileSync(path.join(root, '.claude/settings.json'), JSON.stringify(settings));
  assert.deepEqual(syncEntrypoints(root).warnings, ['.claude/settings.json: 1 gated permission entries missing.']);
  writeFileSync(path.join(root, '.claude/settings.json'), JSON.stringify({ permissions: { ask: 'all' } }));
  assert(syncEntrypoints(root, { write: true }).warnings.some(warning => /must be lists; reconcile manually/.test(warning)));
  assert.equal(JSON.parse(readFileSync(path.join(root, '.claude/settings.json'), 'utf8')).permissions.ask, 'all');
});

test('retired shared gates leave consumer lists and Claude settings', t => {
  const root = fixture(t);
  mkdirSync(path.join(root, '.claude'), { recursive: true });
  const custom = ['Bash(make deploy *)', 'Bash(git commit --amend *)'];
  writeFileSync(path.join(root, '.claude/settings.json'), JSON.stringify({ permissions: { ask: [...custom, 'Bash(git commit *)', 'PowerShell(git commit)'] } }));
  writeFileSync(path.join(root, gatesFile), JSON.stringify({ ask: [['make', 'deploy'], ['git', 'commit']], denyRead: [] }));
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.changed.includes(gatesFile) && result.changed.includes('.claude/settings.json'));
  const gates = JSON.parse(readFileSync(path.join(root, gatesFile), 'utf8'));
  assert(!gates.ask.some(c => c.join(' ') === 'git commit') && gates.ask.some(c => c.join(' ') === 'make deploy'));
  assert(gates.retired.some(c => c.join(' ') === 'git commit'));
  const ask = JSON.parse(readFileSync(path.join(root, '.claude/settings.json'), 'utf8')).permissions.ask;
  assert(custom.every(e => ask.includes(e)) && !ask.some(e => /\(git commit( \*)?\)$/.test(e)));
  assert(ask.includes('Bash(gh repo delete *)'));
  assert.deepEqual(syncEntrypoints(root, { source }).warnings, []);
});

test('sync refuses an empty skill tree instead of reporting every wrapper as orphaned', t => {
  const root = fixture(t);
  assert.throws(() => syncEntrypoints(root), /No skills found under \.agents\/skills/);
  const empty = mkdtempSync(path.join(tmpdir(), 'handbook-empty-source-'));
  t.after(() => rmSync(empty, { recursive: true, force: true }));
  assert.throws(() => syncEntrypoints(root, { source: empty, write: true }), /check --root and --source/);
});

test('issue language preference is required for consumers and limited to English or Persian', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const prefs = path.join(root, '.agents/repository.md');
  writeFileSync(prefs, `# Repository preferences\n\n- Issue language: French\n\n${branches}`);
  assert.deepEqual(checkReadiness(root).warnings, ['preferences: Set "- Issue language:" to one of English, Persian.']);
  writeFileSync(prefs, `# Repository preferences\n\n${branches}`);
  assert.deepEqual(checkReadiness(root).warnings, ['preferences: Set "- Issue language:" to one of English, Persian.']);
  const config = JSON.parse(readFileSync(path.join(root, 'handbook.json'), 'utf8'));
  delete config.preferences;
  writeFileSync(path.join(root, 'handbook.json'), JSON.stringify(config));
  assert.match(checkReadiness(root).warnings[0], /record repository preferences, including the issue language/);
});

test('durable branches need main or dev for integration and a promotion chain for deployments', () => {
  const prefs = (integration, deployment) => `- Integration branch: ${integration}\n` + (deployment === undefined ? '' : `- Deployment branches: ${deployment}\n`);
  assert.deepEqual(branchWarnings(prefs('main', 'none')), []);
  assert.deepEqual(branchWarnings(prefs('dev', '_staging (from dev), _production (from _staging)')), []);
  assert.match(branchWarnings(prefs('master', 'none'))[0], /main or dev/);
  assert.match(branchWarnings('')[0], /Integration branch/);
  assert.match(branchWarnings(prefs('main'))[0], /Add "- Deployment branches:"/);
  assert.match(branchWarnings(prefs('main', 'staging (from main)'))[0], /_<environment> \(from <source>\)/);
  assert.match(branchWarnings(prefs('main', '_production (from _staging), _staging (from main)'))[0], /_production must come from main or an earlier/);
  assert.match(branchWarnings(prefs('main', '_staging (from main), _staging (from main)'))[0], /listed twice/);
});

test('consumer without a recorded tracking project is reported, not blocked', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const config = JSON.parse(readFileSync(path.join(root, 'handbook.json'), 'utf8'));
  delete config.tracking;
  writeFileSync(path.join(root, 'handbook.json'), JSON.stringify(config));
  const result = checkReadiness(root);
  assert.equal(result.ready, false);
  assert.deepEqual(result.warnings, ['handbook.json: record a tracking project selection (organization-wide by default); see docs/project.md.']);
});

test('copied offline tool works independently of its original source tree', async t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  mkdirSync(path.join(root, 'scripts'));
  cpSync(path.join(source, 'scripts/handbook-integration.mjs'), path.join(root, 'scripts/handbook-integration.mjs'));
  const { pathToFileURL } = await import('node:url');
  const independent = await import(pathToFileURL(path.join(root, 'scripts/handbook-integration.mjs')).href);
  assert(independent.checkReadiness(root).ready);
});

test('starter templates are copied once, never overwritten unless named, and follow handbook.json paths', t => {
  const root = fixture(t);
  const preview = syncTemplates(root, { source });
  assert.deepEqual(preview.changed, []);
  const status = Object.fromEntries(preview.templates.map(item => [item.path, item.status]));
  assert.equal(status['.github/ISSUE_TEMPLATE/bug.yml'], 'missing');
  assert.equal(status['docs/templates/feature-spec.md'], 'missing');
  assert.equal(status['docs/local.md'], 'differs');
  assert.equal(status['.agents/repository.md'], 'differs');
  // An anchored source map is part of a larger document, so it is never copied over.
  assert.deepEqual(preview.skipped.map(item => item.template), ['.agents/templates/docs/source-map.md']);
  mkdirSync(path.join(root, '.github'));
  writeFileSync(path.join(root, '.github/PULL_REQUEST_TEMPLATE.md'), '# Ours\n');
  const first = syncTemplates(root, { source, write: true });
  assert(first.changed.includes('.github/ISSUE_TEMPLATE/bug.yml') && first.changed.includes('docs/templates/how-to.md'));
  assert(!first.changed.includes('docs/local.md') && !first.changed.includes('.github/PULL_REQUEST_TEMPLATE.md'));
  assert.equal(readFileSync(path.join(root, '.github/PULL_REQUEST_TEMPLATE.md'), 'utf8'), '# Ours\n');
  assert.deepEqual(syncTemplates(root, { source, write: true }).changed, []);
  const updated = syncTemplates(root, { source, update: ['./.github/PULL_REQUEST_TEMPLATE.md', 'docs/typo.md'] });
  assert.deepEqual(updated.changed, ['.github/PULL_REQUEST_TEMPLATE.md']);
  assert.deepEqual(updated.warnings, ['--update docs/typo.md: no template targets this path.']);
  assert.match(readFileSync(path.join(root, '.github/PULL_REQUEST_TEMPLATE.md'), 'utf8'), /## Verification/);
  assert.match(readFileSync(path.join(root, 'docs/local.md'), 'utf8'), /^# Local/);
  syncEntrypoints(root, { source, write: true });
  assert.deepEqual(checkReadiness(root), { ready: true, warnings: [] });
  // Entrypoints and escaping paths are skipped with a reason; the other templates still run.
  const config = JSON.parse(readFileSync(path.join(root, 'handbook.json'), 'utf8'));
  writeFileSync(path.join(root, 'handbook.json'), JSON.stringify({ ...config, guidance: 'AGENTS.md', preferences: '../outside.md' }));
  const guarded = syncTemplates(root, { source, write: true, update: ['AGENTS.md'] });
  assert.deepEqual(guarded.skipped.map(item => item.template).sort(), ['.agents/templates/docs/repository-adapter.md', '.agents/templates/docs/repository.md', '.agents/templates/docs/source-map.md']);
  assert(guarded.templates.some(item => item.path === '.github/ISSUE_TEMPLATE/bug.yml'));
  assert.doesNotMatch(readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /Repository guidance/);
});

function sourceFixture(t) {
  const copy = mkdtempSync(path.join(tmpdir(), 'handbook-source-copy-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  for (const name of ['handbook-contract.json', '.agents/skills', '.agents/agents', 'docs/consumer-bootstrap.md']) {
    mkdirSync(path.dirname(path.join(copy, name)), { recursive: true });
    cpSync(path.join(source, name), path.join(copy, name), { recursive: true });
  }
  return copy;
}

test('bootstrap-only edits change one guide, preserve suffixes and leave wrappers stable', t => {
  const root = fixture(t), copy = sourceFixture(t);
  syncEntrypoints(root, { source: copy, write: true });
  const guide = path.join(root, '.agents/handbook.md');
  writeFileSync(guide, readFileSync(guide, 'utf8') + '\nLocal suffix.\n');
  const shared = path.join(copy, 'docs/consumer-bootstrap.md');
  writeFileSync(shared, readFileSync(shared, 'utf8') + '\nClarified shared bootstrap.\n');
  assert.deepEqual(syncEntrypoints(root, { source: copy, write: true }).changed, ['.agents/handbook.md']);
  assert(readFileSync(guide, 'utf8').endsWith('\nLocal suffix.\n'));
  assert.deepEqual(syncEntrypoints(root, { source: copy, write: true }).changed, []);
});

test('procedure changes do not churn consumers; metadata edits affect only matching wrappers', t => {
  const root = fixture(t), copy = sourceFixture(t);
  syncEntrypoints(root, { source: copy, write: true });
  const skill = path.join(copy, '.agents/skills/playwright/SKILL.md');
  writeFileSync(skill, readFileSync(skill, 'utf8') + '\nChanged shared procedure.\n');
  assert.deepEqual(syncEntrypoints(root, { source: copy, write: true }).changed, []);
  writeFileSync(skill, readFileSync(skill, 'utf8').replace(/^description: .+$/m, 'description: "Use when testing new discovery metadata."'));
  assert.deepEqual(syncEntrypoints(root, { source: copy, write: true }).changed,
    ['.agents/skills/playwright/SKILL.md', '.claude/skills/playwright/SKILL.md']);
});

test('missing or customized bootstrap is diagnosed without overwriting user content', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const guide = path.join(root, '.agents/handbook.md');
  rmSync(guide);
  assert(checkReadiness(root).warnings.some(w => w.includes('Missing .agents/handbook.md')));
  assert(syncEntrypoints(root).warnings.some(w => w.includes('Missing .agents/handbook.md')));
  syncEntrypoints(root, { source, write: true });
  writeFileSync(guide, '# Custom bootstrap\nKeep it.\n');
  const before = readFileSync(guide, 'utf8');
  const result = syncEntrypoints(root, { source, write: true });
  assert(result.warnings.some(w => w.includes('migration deferred')));
  assert(checkReadiness(root).warnings.some(w => w.includes('Customized/unmanaged')));
  assert.equal(readFileSync(guide, 'utf8'), before);
  assert.deepEqual(result.changed, []);
});

test('legacy consumers stay usable and migrate only after an intact bootstrap is available', t => {
  const root = fixture(t);
  syncEntrypoints(root, { source, write: true });
  const skills = path.join(root, '.agents/skills');
  for (const name of ['capture-project-learnings', 'compile-feature-spec', 'manage-issues', 'maintain-docs', 'maintain-project', 'review-change', 'sync-docs-issues', 'work-on-task', 'playwright']) {
    const file = path.join(skills, name, 'SKILL.md');
    const front = readFileSync(file, 'utf8').split('\n---\n')[0] + '\n---\n\n';
    const old = front + 'Run handbook:check and read the shared skill at the retained revision.\n';
    writeFileSync(file, old + '<!-- handbook-managed:' + createHash('sha256').update(old).digest('hex') + ' -->\n');
  }
  rmSync(path.join(root, '.agents/handbook.md'));
  assert.deepEqual(checkReadiness(root).warnings, []);
  assert.deepEqual(syncEntrypoints(root, { write: true }).changed, []);
  writeFileSync(path.join(root, '.agents/handbook.md'), '# Existing customized bootstrap\n');
  assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
  assert.doesNotMatch(readFileSync(path.join(skills, 'playwright/SKILL.md'), 'utf8'), /Handbook bootstrap/);
  rmSync(path.join(root, '.agents/handbook.md'));
  const migrated = syncEntrypoints(root, { source, write: true });
  assert.equal(migrated.changed[0], '.agents/handbook.md');
  assert.match(readFileSync(path.join(skills, 'playwright/SKILL.md'), 'utf8'), /Handbook bootstrap/);
  assert.deepEqual(checkReadiness(root).warnings, []);
});

test('older snapshots without a bootstrap preserve existing consumer routes', t => {
  const root = fixture(t), copy = sourceFixture(t);
  syncEntrypoints(root, { source, write: true });
  rmSync(path.join(copy, 'docs/consumer-bootstrap.md'));
  const result = syncEntrypoints(root, { source: copy, write: true });
  assert.deepEqual(result.changed, []);
  assert(result.warnings.some(w => w.includes('Source lacks')));
  assert(existsSync(path.join(root, '.agents/handbook.md')));
});

test('older snapshots without the reviewer preserve the installed wrapper', t => {
  const root = fixture(t), copy = sourceFixture(t);
  syncEntrypoints(root, { source, write: true });
  const entry = path.join(root, '.claude/agents/reviewer.md');
  const before = readFileSync(entry, 'utf8');
  rmSync(path.join(copy, '.agents/agents/reviewer.md'));
  const result = syncEntrypoints(root, { source: copy, write: true });
  assert(result.warnings.some(warning => warning.includes('lacks the shared reviewer')));
  assert.equal(readFileSync(entry, 'utf8'), before);
});

test('empty bootstrap source cannot install dependent wrappers', t => {
  const root = fixture(t), copy = sourceFixture(t);
  writeFileSync(path.join(copy, 'docs/consumer-bootstrap.md'), '  \n');
  const result = syncEntrypoints(root, { source: copy, write: true });
  assert(result.warnings.some(w => w.includes('Empty docs/consumer-bootstrap.md')));
  assert(!existsSync(path.join(root, '.agents/handbook.md')));
  assert(!existsSync(path.join(root, '.agents/skills/playwright/SKILL.md')));
});


test('optional deployment skills use existing selection and preserve local custom content', t => {
  const root = fixture(t);
  const filename = path.join(root, 'handbook.json');
  const config = JSON.parse(readFileSync(filename, 'utf8'));
  config.technologySkills = ['operate-data', 'promote-to-environment'];
  writeFileSync(filename, JSON.stringify(config));
  mkdirSync(path.join(root, '.agents/skills/build-ui'), { recursive: true });
  const custom = '---\nname: build-ui\ndescription: Use when building this consumer UI.\n---\nLocal design rules.\n';
  writeFileSync(path.join(root, '.agents/skills/build-ui/SKILL.md'), custom);
  const result = syncEntrypoints(root, { source, write: true });
  for (const name of config.technologySkills) {
    assert(result.changed.includes(`.agents/skills/${name}/SKILL.md`));
    assert(existsSync(path.join(root, `.claude/skills/${name}/SKILL.md`)));
  }
  assert.equal(readFileSync(path.join(root, '.agents/skills/build-ui/SKILL.md'), 'utf8'), custom);
  assert.deepEqual(syncEntrypoints(root, { source, write: true }).changed, []);
  assert(!JSON.parse(readFileSync(filename, 'utf8')).workflowSkills);
  const unselected = fixture(t);
  syncEntrypoints(unselected, { source, write: true });
  assert(!existsSync(path.join(unselected, '.agents/skills/operate-data')));
});

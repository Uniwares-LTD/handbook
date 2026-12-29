import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, existsSync, openSync, closeSync, unlinkSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const expectedOrigin = 'https://github.com/Uniwares-LTD/handbook.git';
export const intervalMs = 4 * 60 * 60 * 1000;
// A failed connection is retried sooner, so one short outage does not hold back new guidance for hours.
export const retryMs = 30 * 60 * 1000;
const staleLockMs = 10 * 60 * 1000;
export const normalizeOrigin = value => value.replace(/^git@github.com:/, 'https://github.com/').replace(/\.git\/?$/, '').replace(/\/$/, '').toLowerCase();
const gitAt = cwd => (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }).trim();
const readJson = file => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
export const protocolVersion = 1;
// Revisions from before handbook-contract.json carry these skills. A revision with a contract is
// checked only against the skills its own contract lists, so renaming a skill never rejects a baseline.
export const coreSkills = ['capture-project-learnings', 'compile-feature-spec', 'manage-issues', 'review-change', 'sync-docs-issues', 'work-on-task'];
// Reads many Git objects with one process. Each name must resolve to an object of its expected type
// (blob unless given); a missing, ambiguous or wrong-type object throws. Kept identical in
// refresh-handbook.mjs and handbook.mjs, which both must run without other repository files.
function readObjects(cwd, names, types = {}) {
  if (!names.length) return new Map();
  if (names.some(name => /[\r\n\0]/.test(name))) throw new Error('Unsafe Git object name.');
  const output = execFileSync('git', ['cat-file', '--batch'], { cwd, input: names.join('\n') + '\n', windowsHide: true, timeout: 60000, maxBuffer: 512 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  const objects = new Map();
  let at = 0;
  for (const name of names) {
    const end = output.indexOf(10, at);
    const header = end < 0 ? null : output.toString('utf8', at, end).match(/^[a-f0-9]{40,64} ([a-z]+) (\d+)$/);
    if (!header) throw new Error(`Missing Git object: ${name}`);
    if (header[1] !== (types[name] ?? 'blob')) throw new Error(`Unexpected Git object type ${header[1]}: ${name}`);
    const start = end + 1, stop = start + Number(header[2]);
    if (output[stop] !== 10) throw new Error(`Truncated Git object: ${name}`);
    objects.set(name, output.subarray(start, stop));
    at = stop + 1;
  }
  return objects;
}
// Committed objects never change, so a revision that passed once in this process stays valid.
const validated = new Set();
export function validateRevision(directory, revision) {
  if (!/^[a-f0-9]{40,64}$/.test(revision)) throw new Error('Expected a full committed revision.');
  const key = `${path.resolve(directory)}\0${revision}`;
  if (!validated.has(key)) { validateCommitted(directory, revision); validated.add(key); }
  return { protocolVersion, revision };
}
function validateCommitted(directory, revision) {
  const git = gitAt(directory), commit = `${revision}^{commit}`;
  // Every batch also proves that the revision names a commit.
  const load = files => {
    const names = [commit, ...[...new Set(files)].map(file => `${revision}:${file}`)], objects = readObjects(directory, names, { [commit]: 'commit' });
    return file => objects.get(`${revision}:${file}`).toString('utf8').trim();
  };
  const guidance = ['docs/work-policy.md', 'docs/project.md', 'docs/onboarding.md'];
  const entries = git('ls-tree', '-rz', revision).split('\0').filter(Boolean).map(line => line.match(/^\d+ ([a-z]+) [a-f0-9]+\t([\s\S]+)$/));
  const committed = new Set(entries.filter(entry => entry[1] === 'blob').map(entry => entry[2]));
  // A folder or submodule with the contract's name counts as a contract, so reading it fails instead of skipping the check.
  const hasContract = entries.some(entry => entry[2].split('/')[0] === 'handbook-contract.json');
  const read = load([...guidance, 'scripts/refresh-handbook.mjs', ...(hasContract ? ['handbook-contract.json'] : [])]);
  for (const file of guidance) if (!read(file)) throw new Error(`Empty required guidance: ${file}`);
  const helper = read('scripts/refresh-handbook.mjs');
  // Parse and link without evaluating candidate code. Named-import resolution checks
  // real exports, including aliases; comments and string literals cannot satisfy it.
  const probe = `
    import { readFileSync } from 'node:fs';
    import { SourceTextModule, SyntheticModule } from 'node:vm';
    import { isBuiltin } from 'node:module';
    const candidate = new SourceTextModule(readFileSync(0, 'utf8'));
    const builtins = new Map();
    await candidate.link(async specifier => {
      if (!isBuiltin(specifier)) throw new Error('Protocol 1 requires a self-contained helper with builtin imports.');
      if (!builtins.has(specifier)) builtins.set(specifier,
        new SyntheticModule(Object.keys(await import(specifier)), () => {}));
      return builtins.get(specifier);
    });
    const contract = new SourceTextModule("import { refresh, diagnose } from 'candidate';");
    await contract.link(() => candidate);
  `;
  execFileSync(process.execPath, ['--experimental-vm-modules', '--input-type=module', '-e', probe], { input: helper, encoding: 'utf8', windowsHide: true, timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] });
  let contract, resource;
  const skillFile = name => {
    if (typeof name !== 'string' || !/^[a-z0-9-]+$/.test(name)) throw new Error('Invalid shared skill name.');
    return `.agents/skills/${name}/SKILL.md`;
  };
  // Pre-contract baselines remain supported by existing launchers.
  if (hasContract) {
    contract = JSON.parse(read('handbook-contract.json'));
    if (contract.protocolVersion !== protocolVersion || !Array.isArray(contract.skills) || !Array.isArray(contract.requiredFiles)) throw new Error('Unsupported Handbook contract.');
    resource = load([...contract.requiredFiles, ...(contract.resourceIndex ? [contract.resourceIndex] : []), ...contract.skills.map(skillFile)]);
    for (const file of contract.requiredFiles) if (!resource(file)) throw new Error(`Empty required resource: ${file}`);
    if (contract.resourceIndex) {
      const index = JSON.parse(resource(contract.resourceIndex));
      if (!index.files || typeof index.files !== 'object' || Array.isArray(index.files)) throw new Error('Invalid resource index.');
      for (const file of Object.keys(index.files)) if (!committed.has(file)) throw new Error(`Missing indexed resource: ${file}`);
    }
  } else resource = load(coreSkills.map(skillFile));
  for (const name of new Set(contract ? contract.skills : coreSkills)) {
    const body = resource(skillFile(name));
    const declared = body.match(/^name: ["']?([^\r\n"']+)/m)?.[1];
    if (declared !== name || !/^description: .+/m.test(body)) throw new Error(`Incompatible skill: ${name}`);
  }
}
function context(directory, origin) {
  const cwd = path.resolve(directory), git = gitAt(cwd);
  if (normalizeOrigin(git('remote', 'get-url', 'origin')) !== normalizeOrigin(origin)) throw new Error('Unexpected handbook origin; no refresh or baseline fallback performed.');
  const metadata = git('rev-parse', '--absolute-git-dir');
  const baselineFile = path.join(metadata, 'uniwares-handbook-baseline.json');
  const attemptFile = path.join(metadata, 'uniwares-handbook-attempt.json');
  const baseline = readJson(baselineFile);
  if (baseline) {
    if (normalizeOrigin(baseline.origin) !== normalizeOrigin(origin) || !/^[a-f0-9]{40,64}$/.test(baseline.revision)) throw new Error('Invalid handbook baseline.');
    validateRevision(cwd, baseline.revision);
  }
  return { cwd, git, metadata, baselineFile, attemptFile, baseline, attempt: readJson(attemptFile) };
}
function result(c, baseline, mode, limitation) {
  if (!baseline) throw new Error(`${limitation || 'Guidance unavailable'}; no synchronized baseline exists. Run setup; pause only handbook-dependent decisions.`);
  return { path: c.cwd, revision: baseline.revision, fresh: mode === 'updated', mode,
    synchronizedAt: baseline.synchronizedAt, usable: true, status: 'usable',
    lastAttempt: readJson(c.attemptFile), outcome: mode,
    reason: limitation || (mode === 'updated' ? 'Synchronized compatible main.' : 'Within refresh cooldown.'),
    ...(limitation ? { limitation } : {}),
    // The check is often the only start step a session runs, so it names every required read.
    mustRead: startReads.map(file => ['git', '-C', c.cwd, 'show', `${baseline.revision}:${file}`]),
    next: 'Before the first action: read each mustRead file and the guidance, source map and preferences named in handbook.json; load the skill for the request in this session; reply with the communication guide headings.',
    read: ['git', '-C', c.cwd, 'show', `${baseline.revision}:docs/work-policy.md`] };
}
const startReads = ['docs/bootstrap.md', 'docs/guidance/communication.md'];
function writeJson(file, value) {
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n');
  renameSync(temporary, file);
}
export function diagnose(directory, { origin = expectedOrigin, now = Date.now() } = {}) {
  const c = context(directory, origin);
  return { path: c.cwd, origin, branch: c.git('branch', '--show-current'),
    dirty: Boolean(c.git('status', '--porcelain', '--untracked-files=all')),
    revision: c.baseline?.revision ?? null, synchronizedAt: c.baseline?.synchronizedAt ?? null,
    cacheAgeHours: c.baseline ? (now - Date.parse(c.baseline.synchronizedAt)) / 3600000 : null,
    lastAttempt: c.attempt, refreshInProgress: existsSync(path.join(c.metadata, 'uniwares-handbook-refresh.lock')) };
}
export function refresh(directory, { origin = expectedOrigin, force = false, now = Date.now() } = {}) {
  let c = context(directory, origin);
  const cached = limitation => result(c, c.baseline, 'cached', limitation);
  const waiting = () => {
    const previous = Date.parse(c.attempt?.attemptedAt ?? c.baseline?.synchronizedAt);
    return !force && c.baseline && now >= previous && now - previous < (c.attempt?.retrySoon ? retryMs : intervalMs);
  };
  if (waiting()) return cached(c.attempt?.limitation);
  const lock = path.join(c.metadata, 'uniwares-handbook-refresh.lock');
  let descriptor;
  // A refresh that was killed leaves its lock behind; one never runs this long.
  try { if (Date.now() - statSync(lock).mtimeMs > staleLockMs) unlinkSync(lock); } catch { /* no lock */ }
  try { descriptor = openSync(lock, 'wx'); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return cached('Another handbook refresh is running; reuse the cache or retry setup after it finishes.');
  }
  try {
    writeFileSync(descriptor, JSON.stringify({ pid: process.pid, startedAt: new Date(now).toISOString() }));
    // Re-read after acquiring the lock: another caller may have completed a refresh.
    c = context(directory, origin);
    if (waiting()) return cached(c.attempt?.limitation);
    const attemptedAt = new Date(now).toISOString();
    const fail = (limitation, retrySoon) => {
      writeJson(c.attemptFile, { attemptedAt, limitation, ...(retrySoon ? { retrySoon } : {}) });
      return cached(limitation);
    };
    writeJson(c.attemptFile, { attemptedAt, limitation: 'Previous refresh did not finish; cached guidance remains usable.', retrySoon: true });
    // Guidance is read from the baseline commit, never from the working files. So the baseline follows
    // origin/main even while the checkout holds other work; only a clean main checkout is moved as well.
    const rewritten = 'Handbook main was rewritten; previous baseline retained. Inspect it before accepting it (docs/onboarding.md).';
    const otherWork = () => c.git('status', '--porcelain', '--untracked-files=all') ? 'Handbook checkout has local changes; left unchanged.'
      : c.git('branch', '--show-current') !== 'main' ? 'Handbook checkout is not on main; left unchanged.' : undefined;
    let kept = c.baseline ? undefined : otherWork();
    if (kept) return fail(kept);
    try { c.git('fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main'); }
    catch (error) {
      if (/non-fast-forward|\[rejected\]/.test(error.stderr)) return fail(rewritten);
      return fail('Could not fetch handbook main; using cached guidance.', true);
    }
    const remote = c.git('rev-parse', 'refs/remotes/origin/main');
    try { validateRevision(c.cwd, remote); }
    catch (error) { return fail(`Candidate incompatible; previous baseline retained: ${error.message}`); }
    const contains = (older, newer) => { try { c.git('merge-base', '--is-ancestor', older, newer); return true; } catch { return false; } };
    if (c.baseline && !contains(c.baseline.revision, remote)) return fail(rewritten);
    // Checked only now, because another session may have changed the checkout during the fetch.
    kept = otherWork();
    if (!kept && !contains('HEAD', remote)) kept = 'Handbook main is ahead of or diverged from origin/main; left unchanged.';
    if (kept && !c.baseline) return fail(kept);
    if (!kept) {
      try { c.git('merge', '--ff-only', remote); }
      catch { return fail('Handbook fast-forward failed; inspect checkout before retry.'); }
      if (c.git('status', '--porcelain', '--untracked-files=all') || c.git('rev-parse', 'HEAD') !== remote) return fail('Checkout changed during refresh; using previous baseline.');
    }
    const baseline = { origin, revision: remote, synchronizedAt: attemptedAt };
    writeJson(c.baselineFile, baseline);
    writeJson(c.attemptFile, { attemptedAt, ...(kept ? { checkout: kept } : {}) });
    return result(c, baseline, 'updated');
  } finally {
    closeSync(descriptor);
    // After a long sleep another refresh may own the lock; leave that one alone.
    try { if (JSON.parse(readFileSync(lock, 'utf8')).pid === process.pid) unlinkSync(lock); } catch { /* already replaced or removed */ }
  }
}

if (import.meta.url.startsWith('file:') && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2); let directory, force = false, doctor = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--path' && args[i + 1]) directory = args[++i];
      else if (args[i] === '--force') force = true;
      else if (args[i] === '--doctor') doctor = true;
      else throw new Error('Usage: node scripts/refresh-handbook.mjs [--path directory] [--force] [--doctor]');
    }
    const ownRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    directory ||= process.env.UNIWARES_HANDBOOK_PATH || (path.resolve(process.cwd()) === ownRoot ? ownRoot : path.resolve('..', 'handbook'));
    console.log(JSON.stringify(doctor ? diagnose(directory) : refresh(directory, { force }), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

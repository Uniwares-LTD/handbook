# Handbook source map

## Components

- [Refresh helper](../scripts/refresh-handbook.mjs): shared cache, cooldown and candidate checks.
- [Consumer launcher](../scripts/handbook.mjs): committed helper loading and revision resources.
- [Integration tooling](../scripts/handbook-integration.mjs): offline readiness, entrypoint sync, the startup hook for the Session contract, its AGENTS.md fallback and managed reviewer discovery.
- [Carry-over check](../scripts/carry-over.mjs): finds changes to copied text and repositories that lack them; settings in [adopters.json](../adopters.json).
- [Enrollment helper](../scripts/enroll.mjs): existing assigned issue enrollment.
- [Issue creation helper](../scripts/create-issue.mjs): approved issue creation with project enrollment.
- [Access check](../scripts/org-access.mjs): read-only organization team and permission gap report.
- [Shared skills](../.agents/skills): canonical procedures and imported resources.
- [Work tracker](../.agents/skills/work-tracker/SKILL.md): optional skill for one person, read from the Handbook checkout and not copied to consumers; its scripts only read GitHub.
- [Starter templates](../.agents/templates): issue/PR forms and docs starters copied once by consumers.

## Documentation

[Repository preferences](../.agents/repository.md) record the issue language.
[README](../README.md) routes adoption. [Bootstrap](bootstrap.md) defines task context;
[work policy](work-policy.md) defines authority and [GitHub access order](work-policy.md#github-access); [project operations](project.md) defines
shared project procedures; [organization access](organization-access.md) defines the
default teams and permissions; [local operations](uniwares-project.md) describe Handbook's existing organization project. Consumer tracking is never selected from this map. [Domains](guidance/README.md) route reusable guidance; engineering owns operational handoff/evidence principles and communication owns operator instruction format.
[Engineering](guidance/engineering.md#choose-the-workflow) owns proportional routing and
review completion and the [simplicity baseline](guidance/engineering.md#simplicity-baseline);
it also owns [manual QA planning](guidance/engineering.md#manual-qa-plans).
Engineering also owns [data access](guidance/engineering.md#data-access-and-request-cost),
[binary data and queue stores](guidance/engineering.md#binary-data-and-queue-stores),
[idempotent consumption](guidance/engineering.md#idempotent-consumption) and
[workflow prompts and tool contracts](guidance/engineering.md#workflow-prompts-and-tool-contracts).
Communication owns the subagent rules for a shared working tree.
[Communication](guidance/communication.md#session-and-token-economy) owns session and
token economy, including the recommended subagent model and compaction settings.
[large-issue delivery](guidance/large-issues.md) supplies the conditional
interview, PRD and checkpoint procedure. [Templates](templates.md) define permissive starters and their use.
[Onboarding](onboarding.md) defines integration; [provenance](../PROVENANCE.md) records imports.

## Commands

[package.json](../package.json) owns check/test/validate and Handbook integration commands.
Handbook's own [issue forms](../.github/ISSUE_TEMPLATE) mirror the shared starters; its PR
template adds the policy approval section.
[Tests](../test) use disposable repositories and fixtures; no production services.

## Generated areas

Explicit sync manages Claude wrappers and the gated entries in `.claude/settings.json`.
Sync also manages the Claude startup hook, which prints the Session contract live, and in
consumers the AGENTS.md fallback block; both are on by default. Preserve custom
suffixes, settings and content outside the marked block.
[CI](../.github/workflows/validate.yml) runs `npm run validate` for this repository only;
consumers are not asked to copy or enable it; [guidance lints](../scripts/guidance-lint.mjs)
check skill catalogs, tool-neutral wording and description budgets.
[skills-lock.json](../skills-lock.json) is regenerated only after reviewing intentional changes.
Consumer `.agents/handbook.md` is generated from [consumer bootstrap](consumer-bootstrap.md)
by handbook:sync; consumer skills retain only discovery metadata and direct routing.
Policy, canonical skills and docs are manually maintained. Local cache/resource snapshots
live under Git metadata and are never committed.

## Ownership

Handbook Admins review policy under [local governance](../README.md#contribution); project ownership remains
with each consumer. No application or deployment is owned here. Individual task ownership
comes from the assignment, not credentials. Evidence lives in issues and PRs; Handbook's
[open checks](uniwares-project.md#open-checks) are tracked with its local operations. Consumer code maps and application operational facts belong elsewhere.

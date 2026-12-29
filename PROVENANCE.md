# Provenance and retained notices

Five skills and the implementation/reviewer contracts were adapted from Uniwares-LTD/unibase.
[The import record](provenance/imports.json) retains the exact source revision, prior
source identities, source references and upstream records. It also retains pre-adaptation
file hashes; current files are recorded separately in [skills-lock.json](skills-lock.json).

Imported skill directories retain their bundled UI metadata and the learning template.
No LICENSE or NOTICE files existed in these five selected source directories; no such
files were removed. The source provenance includes karpishe-experiments/agentic-poc
and core-agent-skills v0.4.0. This private adaptation does not assert a new third-party
license. Do not publish these resources publicly without reviewing their source rights.
The manage-issues skill and handbook-specific policy/helpers are newly authored here.

Changes remove application-specific assumptions and align issue updates with member-led
acceptance. Four reusable framework/UI skills are now also imported with their resources
and notices in [the technology import record](provenance/technology-imports.json).
This preserves their original provenance and pre-adaptation hashes; Unibase is unchanged
until the Handbook changes are reviewed and merged. The generic launcher is derived
from Unibase's scripts/handbook.mjs at that recorded revision. System-owned skills
are neither copied nor modified. Refresh current hashes only after reviewing intended
changes: `node scripts/check.mjs --write-lock`, then `npm run validate`.

## Adoption decisions

Record each decision when adopting guidance from an outside source: Already covered,
Adopt, Adapt, Reject or Defer, with the evidence and, for Defer, the trigger to revisit.
Copy mechanisms in the handbook's own words; record the source revision reviewed.

### Jason-Richter-Enterprises/voxr-ai-app at acdbd0cea055 (2026-10-27)

Reviewed read-only for generic practices. Rules were rewritten in handbook style; no
source text, scripts or skills were copied.

| Practice | Decision | Where |
| --- | --- | --- |
| When to ask, audience profiles, plain writing, workflow adherence | Adapt | docs/guidance/communication.md |
| Abstraction threshold, behavior preservation, evidence types, per-task exceptions, performance avoid-list | Adapt | docs/guidance/engineering.md |
| Validation cadence and evidence reuse | Adapt | docs/guidance/engineering.md; implementation contract already had a ledger |
| Fresh-context review, verdicts, tiers, blocking bar, re-plan routing | Adapt | review-change, reviewer contract |
| Diagnose after two consecutive blocked review rounds | Adapt (no fixed budget) | work-on-task |
| Non-consent list, separate authority, selection-only authority | Adapt | docs/work-policy.md |
| Exact refspecs, no force-push, SHA match before evidence | Adopt | docs/work-policy.md |
| Generated-guidance and temporary-rule hygiene, archives not authoritative | Adopt | docs/work-policy.md |
| Triage rubric, next-issue ranking, board review report, priority vs severity | Adapt | manage-issues reference, work policy |
| User-facing documentation rules | Adapt | sync-docs-issues |
| Task routing table, scoped instruction files | Adapt | docs/project-guidance.md |
| Before/after deployment PR sections | Adopt | PR template |
| Gated-command list generated into tool permissions | Adapt | .agents/gated-commands.json, handbook:sync |
| Guidance CI, catalog parity, tool-neutral wording, description budget, empty-source guard | Adapt | .github/workflows, scripts/check.mjs, scripts/handbook-integration.mjs |
| Model A/B guidance evaluations | Adapt as principles only | docs/guidance/engineering.md |
| Thin CLAUDE.md importing AGENTS.md, generated wrappers | Already covered | docs/onboarding.md |
| Fixed correction budget | Reject | Conflicts with diagnose-and-ask decision |
| Weighted change-surface scoring, locked plan hashes | Reject | Ceremony without quality gain |
| Exact-phrase contract lint | Reject | Edit friction |
| Status digest skill | Defer | Revisit when a team asks for recurring updates |
| Product, support, analytics, stack-specific and release-topology guidance | Reject | Business-specific |

### Codex and Claude Code best-practice review (2026-10-28)

Checked against official Codex and Claude Code documentation, the agentskills.io
specification and widely used public skill collections. Four skills are imported directly
from their upstream repositories at pinned revisions with their MIT licenses; the
[technology import record](provenance/technology-imports.json) keeps the pre-adaptation hashes.

| Practice or skill | Decision | Where |
| --- | --- | --- |
| Small always-on instructions, conditional reads through skills | Adopt | AGENTS.md, docs/bootstrap.md |
| Permission prompts only for irreversible or outward actions | Adopt | .agents/gated-commands.json (`retired`), docs/work-policy.md |
| Descriptions state what a skill does and when to use it | Adopt | shared SKILL.md descriptions, guidance lint |
| SKILL.md under 500 lines, name matches folder, no nested AGENTS.md in skills | Adopt | scripts/check.mjs |
| Read-only reviewer subagent | Adapt (optional, generated) | .agents/agents/reviewer.md, handbook:sync |
| DietrichGebert/ponytail `ponytail` at 09c434ab73ca | Adapt: one task-scoped simplification behavior; legacy levels are aliases, off ends the skill only; shared engineering owns the mandatory baseline; no hooks or plugin | .agents/skills/ponytail |
| danyuchn/asd-ste100-skill at 8da6b6340aa2 | Adopt; the ASD standard and dictionary are not redistributed | .agents/skills/asd-ste100 |
| mattpocock/skills `grilling` at 59db609eb1e1 | Adapt: sub-agent lookup optional | .agents/skills/grilling |
| mattpocock/skills `diagnosing-bugs` at 59db609eb1e1 | Adopt | .agents/skills/diagnosing-bugs |
| `grill-me` alias | Reject | Calls `grilling` through one client's tool; grilling is used directly |
| superpowers `verification-before-completion` | Adapt as one rule | work-on-task |
| Vendor compiled AGENTS.md inside vercel-react-best-practices | Reject | Duplicates `rules/`; removed |
| Full superpowers and addyosmani bundles, find-skills | Reject | Mandatory gates, session hooks or unreviewed installs add friction |
| tdd, handoff, writing-guidelines, skill-creator, webapp-testing, mcp-builder, trailofbits review skills, ponytail-review | Defer | Revisit when a project selects one; listed in docs/guidance/README.md |
| Generated Codex `.rules` from the gate list | Defer | Revisit once a consumer runs Codex with project rules trusted |

### Maintainable adoption audit (2026-11-02)

Reviewed against Handbook 71891a9031eeebee1ff8d2a66494bdeb10ad5d3f.
Centralized consumer setup in one generated bootstrap and technology completion
criteria in the technology domain. Retained direct safety reminders, technical examples,
all licenses/notices and original import hashes. Workflow entrypoints route directly
to their owning domains. Practice methods remain intact with local-authority reminders.
The Next.js Map/Set example now agrees with its table and React's
[serializable prop reference](https://react.dev/reference/rsc/use-client#serializable-types-returned-by-server-components),
checked 2026-11-02; explicit DTO conversions remain consumer choices.
See the [accepted maintenance plan](docs/features/maintainable-adoption/implementation-plan.md)
for review scope and the distinction between structural and native-client evidence.

### Deployment and data-operation procedures

`promote-to-environment`, `operate-data` and the promotion starter are newly authored
adaptations of the accepted Unibase #62 contract. Design input was the user-supplied
voxr-ai-app promotion skill/template, attachment SHA-256
`df69062aa36da315eecb2b947d951e97ff92387facb991fda4b6c0b7956752a2`.
No upstream commit/license was supplied; no other upstream files were inspected or
vendored. The adaptation retains merge-result review, labeled actions and exact-run
confirmation; it replaces optional-skip approval with consumer authority, verified
required gates, existing OIDC execution and explicit recovery. See Unibase's
[adoption mapping](https://github.com/Uniwares-LTD/unibase/blob/main/docs/features/deployment-data-operations/implementation-plan.md#deployment-skills-and-reference-adoption).

### Voxr workflow and consumer upgrade adoption

Adapted source behavior from [Voxr application guidance at 1baa37e](https://github.com/Jason-Richter-Enterprises/voxr-ai-app/tree/1baa37e7ac67b341233092ce6437b15c1d6c8baf)
and the [Voxr Handbook at d935189](https://github.com/Jason-Richter-Enterprises/handbook/tree/d935189d1ed7d9edeea8e8c9aa6a3c966929ffc9).

| Selection | Decision |
| --- | --- |
| V2 | Adapt paired reviews and evidence reuse for large checkpoints. |
| V3 | Adopt optional, executable PR test flows. |
| V5 | Adapt delivery branches and rollback to consumer policy and exact release evidence. |
| V7 | Adapt capability checks and upload readback to existing issue authority. |
| V8 | Adapt behavioral scenarios to the existing evaluation guide. |
| V9 | Adapt startup routing as an explicitly selected consumer option. Superseded by [#27](https://github.com/Uniwares-LTD/handbook/issues/27): startup routing and an AGENTS.md block are on by default, and consumers can switch each off. The contract is now read live instead of copied. |
| V10 | Adapt the developer reply layout to existing audience profiles. |
| V11 | Adopt bounded delegation using existing roles and effort controls. |
| V12 | Adopt quiet waits, live readback and decision continuity. |
| V13 | Adapt grouped confirmation while preserving action-specific authority. |
| V14 | Adopt comparable manual cost sampling and evidence reporting. |
| V15 | Adapt revision-local contract checks and consumer upgrade trials. |

### Voxr risk-based review and session economy

The Handbook adapted risk-based review and role-based journey examples from
[Voxr PR #2180](https://github.com/Jason-Richter-Enterprises/voxr-ai-app/pull/2180).
Bounded handoffs, the reviewer-tier pilot and comparable evaluation came from
[Voxr PR #2185](https://github.com/Jason-Richter-Enterprises/voxr-ai-app/pull/2185).
The tester-burden guidance adapts the portable parts of
[Voxr's deferred QA proposal](https://github.com/Jason-Richter-Enterprises/voxr-ai-app/pull/2178).
The [adoption requirements](docs/features/workflow-adoption/prd.md) record the local choices.

Session and token economy ([#31](https://github.com/Uniwares-LTD/handbook/issues/31))
adapts [voxr-ai-app 117c9c7](https://github.com/Jason-Richter-Enterprises/voxr-ai-app/commit/117c9c7323351e3e4a183371abf339c3999c0746)
and its [Voxr Handbook port 61300b9](https://github.com/Jason-Richter-Enterprises/handbook/commit/61300b99b6c174ab49dc7b13c35c8a60a81c7c65).
No measured savings accompanied the source; V21 sampling still applies.

| Selection | Decision |
| --- | --- |
| Main-thread and subagent rules | Adopt in the communication guide as one owner. |
| Mid-tier subagent default and `autoCompactWindow` | Adopt Voxr's values as each repository's own settings; overrides need recorded owner approval. Sync does not write them; readiness reports them. |
| ~200K context checkpoint and ~4-minute background rule | Adopt, writing to the existing plan or handoff record. |
| Plan hash in stage handoffs | Adapt to the existing plan fingerprint helper. |
| Subagent rules copied into wrappers | Adopt for generated wrappers; managed hashes remain the offline check, without Voxr's committed rules file. |
| Narrow startup hook | Adopted as a three-section excerpt; since replaced by a hook that prints only the Session contract, read live from the Handbook. |
| Role `capability` tiers and stage agents | Not adopted: the reviewer is the only managed role. |

### Voxr December 2026 guidance

Compared the [Voxr Handbook 61300b9..89e6ac1](https://github.com/Jason-Richter-Enterprises/handbook/compare/61300b9...89e6ac1)
and voxr-ai-app `117c9c7..283830e8e` on `_dev`, its integration branch.

| Selection | Decision |
| --- | --- |
| Command prompt separate from workflow approval; ask only for actions still awaiting approval | Adopt in the work policy's grouped approvals |
| Environment branches never flow back into any branch | Adopt for work branches created from the integration branch; hotfix and delivery branches keep their own rules |
| Superseding decision records on adoption | Adapt in maintain-project to the decision-record template |
| Cross-repository breaking-contract release order | Adapt from the Voxr softphone rule to any consuming repository or client, in promote-to-environment |
| Clean round | Adapt what does and does not start a new round; large-work checkpoints keep two reviews |
| Further prefix-rule bypasses | Adopt in the work policy |
| Review date on temporary rules | Adopt beside the owner and removal trigger |
| Gate-hook behavior (`pushPrompt`, back-flow and `git -C` prompts) | Not adopted: no gate hook here; ask rules already prompt every push and rebase |
| Committed subagent rules file | Not adopted, as in #31 |
| Developer reply layout in the startup hook | Not adopted: the Session contract already names the headings for work that waits on the user |
| Investigator coverage, provider status pages, release-branch rules | Product-specific |

### Local work tracker

The optional work-tracker skill ([#44](https://github.com/Uniwares-LTD/handbook/issues/44)) and its
tests were written by a Handbook maintainer and first used in another repository. They contain no
third-party material. Adapted here: skill names, the Handbook repository and the branch names.

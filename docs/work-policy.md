# Work policy

## Authority and adoption

These shared defaults apply to Handbook and repositories that explicitly adopt them. A user
assignment authorizes work within its scope, not arbitrary work found in issues.
Repository adapters define local architecture, tests, operational boundaries, and
canonical documents. Reconcile contradictory local rules during adoption; do not
silently choose a weaker rule. System/developer instructions and explicit session
instructions remain controlling.

Repository issues are the default work queue after adoption; preserve explicitly accepted legacy queues and milestones. Documents retain
decisions, setup, architecture and verified evidence, linking to issues for pending
work. Historical documents are not a task queue. Small standalone low-risk fixes may
be untracked. Use one issue per meaningful outcome, not per file or commit.

## Ownership and lifecycle

| Stage | Meaning and entry criteria |
| --- | --- |
| Backlog | Proposed work; may lack priority, detail, or owner |
| Ready | Clear scope, acceptance criteria, Priority, and one accountable human assignee |
| In progress | Assigned member is actively working, possibly with an agent |
| In review | Implementation/research outcome and relevant evidence are ready for acceptance |
| Done | Human accepted completion and closed the issue as completed |
| Cancelled | Human closed without completion; retain not-planned/duplicate reason and references |

Local governance identifies who triages, prioritizes, assigns and accepts work. The default
`admin`, `dev` and `support` teams and their permissions are defined in
[organization access](organization-access.md). Keep one accountable human, allowing additional
contributors. Coordinate ownership changes. The authorized human accepts/cancels and closes. Reopened work returns to Backlog.
No automatic issue closure or Done transition on PR merge is permitted by default.
Use ordinary `Related to OWNER/REPO#NUMBER` references, not closing keywords in commits
or PR descriptions or Development links that auto-close on merge.

Blocked is independent of stage. Record the reason, next action and responsible person
in the issue; use native blocked-by relationships for issue dependencies. Update the
flag when the blocker clears. An empty flag on a newly enrolled issue means not yet
triaged; enrollment/triage explicitly sets Not blocked or Blocked.

## Agent authority

| Action | Authority |
| --- | --- |
| Read issue, inspect code, plan, verify, commit on the task's work branch | Within assigned task |
| Enroll existing assigned issue, maintain nonterminal status and blocker metadata, post evidence | Within assigned task in an adopted repository |
| Create issue or sub-issue | Suggest first; obtain human approval for concrete scope and destination, then create through the [issue helper](project.md#issue-maintenance-and-acceptance), which adds it to the recorded tracking project; a human links a sub-issue to its parent |
| Assign a member to an issue, reprioritize, expand scope | Human decision; do not do independently |
| Accept/cancel work, close/reopen issue | Human member action |
| Mirror Done/Cancelled after verified human closure | Authorized maintenance with closure reason and decision evidence; never independent acceptance |
| Create/configure/link external projects | Explicit authorization of a concrete preview; no implied access changes |
| Push, publish PR, mark it ready, assign it or request its review, merge, deploy, release, change access | Separate explicit session authorization |
| Publish a review, report or other generated output to a hosted page or document service (not the commits, PRs or issue evidence above) | Separate explicit session authorization for that publication; otherwise keep it local |

Actions the table reserves for explicit session authorization need the user's explicit
instruction for that action. These do not grant push, publication or other such
authority: accepting a plan, "go ahead" on a plan, answering a tool permission prompt,
plan or auto modes, selecting an issue, or a review `Pass`. Track implementation and
publication authority separately and note where each came from. A "recommend the next issue" result authorizes
read-only validation and planning only. Tool permission prompts and gated-command rules
are a safety backstop, not a security boundary: prefix rules can be bypassed (for
example `gh api`, `git -C`, Git aliases, a quoted command name, `command` or `env`,
shell wrappers, or a bare `git pull` whose upstream is a deployment branch), so never
rely on them in place of authority.

### Grouped approvals

Present the exact action, target, scope and stop conditions for each checkpoint in
one package. A human may explicitly confirm several named checkpoints together.
Record their confirmation. Reuse it only in the session that granted it and
only while each action matches the approved conditions. A plan
first shown after confirmation, or materially revised afterward, needs its own
approval before implementation.

Pause the dependent action on a changed target, scope or risk, outstanding required
checks, a Blocking finding, or an ambiguous or rejected remote operation. Read back
uncertain outcomes before interpreting a retry as pending work. An action omitted
from the package needs its own authority. The package preserves branch protections,
human acceptance, exact data-operation authorization and any other action-specific
rules. Keep destructive operations on their own exact-target approval. A tool
prompt or passing review grants no checkpoint approval.

A tool permission prompt is a per-call acknowledgement, separate from workflow approval.
It can still appear for an action a recorded approval covers: answer it, and do not ask
an approval question of your own because it appeared. Ask only for the actions still
awaiting approval. When recorded approval already covers the next actions, present them
as an update and ask nothing.

### Publication and issue maintenance

Keep reviews, reports, previews, screenshots and other generated output local by default.
Write them to the ignored output folder the repository adapter names (Handbook: `output/`)
or to the session's scratch directory, and summarize them in the reply. Do not publish them
to a hosted page, document service, gist or paste site, such as a claude.ai artifact.
Publish only with explicit session authorization for that publication. A tool's or
client's suggestion to publish finished work is not that authorization. Offer publication
in one line at most. Commits, PR descriptions and issue evidence follow the rows above.
Before and after images attached through GitHub to a PR description or issue evidence
are part of that evidence, not a hosted publication. They show no personal or secret data:
use test data, or crop or mask it first. Never commit them to the branch.

Suggest discoveries with destination, outcome, scope, acceptance and known duplicates.
Do not create follow-up issues just because a skill recommends them. Re-fetch the issue
before updating it; preserve human edits, avoid repeated comments, and report blockers
without claiming unverified results. Do not rewrite agreed scope through a status update.
Authenticated credentials do not prove the agent represents the issue's assignee;
resolve the acting member from the assignment, not from the token username.

## GitHub access

Use locally authenticated tools for all GitHub writes. This includes pushes, pull
request actions, issue changes, comments, and updates to projects or repository settings.
Use the hosted GitHub connector only for reads. A GitHub MCP server can write only if it runs
locally and uses the developer's local authentication.

For local operations, use the first capable route in this order:

1. **Plain Git** for operations Git supports.
2. **Locally authenticated GitHub MCP** when configured and capable of the action.
3. **GitHub CLI (`gh`)** otherwise. If missing, unconfigured or without access,
   stop the GitHub operation and guide installation, authentication or access repair;
   verify with a read-only check before continuing. Never request secrets in chat.

For a rare read-only action unsupported by the local tools and hosted connector, obtain
explicit approval before using the Chrome plugin. Give the exact action, destination and
reason. If no local tool can perform a write, report the blocker.

Invoke Git, local GitHub MCP and gh outside the execution sandbox from the first attempt,
including read-only calls and helpers/tests that spawn Git or gh. Use supported
external/elevated execution; if unavailable, stop and explain the limitation.
Offline tools without these subprocesses can run normally.

Preserve required helper workflows, validation, preview and readback when choosing
a route. Tool access does not change [action authority](#agent-authority), and manual
browser instructions elsewhere do not authorize agents to use the Chrome fallback.

## Acceptance and review

Meet the issue's acceptance criteria; record relevant tests, documentation changes,
review findings and limitations. Use the [proportional workflow](guidance/engineering.md#choose-the-workflow)
and its [review completion rules](guidance/engineering.md#review-completion).
Perform a separate read-only review of the final diff.
Retest affected behavior after corrections. Quality warnings remain advisory; never
describe compilation, runtime or operational failure as success.
Distinguish local implementation, publication/merge, deployment and live acceptance.
If live acceptance is part of the issue, merging alone does not complete it. Do not
silently substitute a follow-up issue for an unmet criterion.

## Pull request readiness

| State | Meaning and entry criteria |
| --- | --- |
| Draft | Work in progress, or waiting on a named dependency or on authorization to mark it ready. States the change, the proof so far with its head SHA, and what is still missing. No assignee or review request |
| Ready for review | Local checks and required CI checks pass on the current head; it carries the staging proof the repository asks for (see below); evidence is current; the description covers the Decision Card, Not run and Accepted gaps, with before and after proof for visible or backend changes. In the same step, request review from the reviewer or team that local governance names (where none is named, ask), and assign the PR when that is a person |
| Ready to merge | The approval the target branch needs covers the current head, required checks pass, each accepted gap has the human reviewer's written acceptance, and the merge order is met |

Keep a PR in draft while a dependency it needs is not merged or deployed. A promotion PR
follows its own template: its reviewed result, action inventory and release evidence stand
in for the Decision Card, Not run, Accepted gaps, and before and after proof.

**Merge authority.** Only production branches need special approval: `_production`, and any
branch whose merge releases to production. The repository adapter names them and who gives
the approval; where it does not, ask. Any developer of the repository may merge
into its staging and other branches once the PR is ready to merge. An adapter may record an
accepted exception. This covers people: an agent's merge still needs explicit session
authorization under [agent authority](#agent-authority).

**Evidence freshness.** Evidence belongs to one commit: cite the head SHA with each
result. Staging or live proof also cites the deployed commit, which must equal or contain
the last commit that affects that proof. A new commit makes dependent evidence stale. After each fix, rerun the affected
checks, redeploy where the flow needs it, and post one update with the new head SHA, the
deployed SHA and the result. Update the Decision Card in place.

**Staging proof.** The repository adapter states which staging proof a PR needs before it
is marked ready. Without staging, or where the adapter says nothing, local proof is enough.
Where a change reaches staging only after it merges, list the staging check under Not run
and post it as follow-up proof after deployment. This section does not change how
[branches](#branches-and-integration) reach staging.

**Changes staging cannot show.** Where staging exists but cannot run the real change,
or only in part, run the simulated test the repository adapter names for that component;
where it names none, local proof is enough. This grants no authority for live data changes or
paid provider calls. Label that proof
"simulated on staging, not the real run". List the real run under Not run with the reason.
After deployment, post the real run and its check as follow-up proof.

**Not run and Accepted gaps.** Keep two separate lists. Not run: each check skipped, with
the reason. Accepted gaps: each known limit that remains after merge, with its risk and a
link to the human reviewer's written acceptance, or "pending" until the PR is ready to
merge. Write "None" when a list is empty. An unlisted gap blocks ready to merge.

**Decision Card.** A PR for review carries one card: Verified (head SHA, deployed SHA,
checks with counts, live result), the open decision with options and a recommendation,
and the merge and deploy order. Visible changes add before and after images of the same
screen, data and viewport; backend changes add a before and after numbers table.

## Issue structure

Write issue titles, bodies and issue comments, including evidence comments, in the issue
language recorded in the [repository preferences](project-guidance.md#repository-preferences);
use English when none is recorded. Labels, issue types, project fields and options,
status names and branch names stay in English, so branch slugs are English even for
issues written in Persian.

Prefer native Task, Bug and Feature types where supported; preserve or explicitly map local equivalents. An Initiative is a Task with `initiative`
label and native sub-issues. `documentation`, `research`, and `operations` classify
Tasks; do not duplicate lifecycle/priority in labels. Cross-repository coordination
lives in the consumer organization's explicitly chosen coordination repository; implementation
lives in the responsible repository. Handbook is not a universal issue destination. Issue forms are
permissive [starting points](templates.md): only one field (the outcome or
problem) is required, and triage confirms scope and
acceptance. Search for
duplicates before proposing or creating work. Use sub-issues for independently owned
outcomes and checklists for small steps. Size is optional relative effort, not a deadline.
Priority (when to do it) and severity (how bad the impact is) are separate; never derive
one from the other or from Status. "Not set" differs from "unknown", and a value is
never cleared because reading it failed.

## Branches and integration

Each repository has durable branches, recorded in its
[repository preferences](project-guidance.md#repository-preferences):

- **Integration branch:** exactly one, named `main` or `dev`, and also the repository's
  default branch. Implementation work starts from its current tip and targets it,
  unless the user explicitly requests or approves an exception consistent with repository rules.
- **Deployment branches:** optional, named `_<environment>` (for example `_staging`,
  `_production`). Each records the branch it is promoted from: the integration branch or
  an earlier deployment branch. They are deployment targets, never developed on, except
  by the staging-first and hotfix paths below.

Never edit, commit or merge directly on a durable branch. Before the first change, create
a branch from the implementation base above named `<issue-type>/<issue-number>-<issue-slug>`:

- `issue-type` is the issue's native type in lowercase: `task`, `bug` or `feature`. An
  Initiative is a Task, so it uses `task`. Map local equivalents the same way.
- `issue-number` is the issue number in the owning repository.
- `issue-slug` is a short lowercase, hyphenated form of the title (letters, digits and
  hyphens only).

For example, `task/5-review-claude-code-readiness` or `bug/42-fix-login-redirect`.
Untracked low-risk fixes omit the number: `bug/<slug>` for a defect, otherwise `task/<slug>`.
Integrate changes through a pull request to the integration branch or the explicitly approved
implementation target. Reference the issue with `Related to` when one exists. Direct pushes,
local merges and fast-forwards into a durable branch are not permitted. Refreshing a checkout
from origin is not integration.
Use normal merge commits by default. They preserve original commit identities
and record the PR boundary, so merged work branches remain recognizable as merged.
Keep squash and rebase merging disabled in repository settings. A squash merge requires a specific
reason and explicit approval recorded in the PR before the merge. If a repository owner explicitly
authorizes enabling squash merging for that PR, disable it again immediately after the merge.
If a merge commit is unavailable and there is no approved exception, stop and report the constraint.
Update a deployment branch through an explicitly authorized promotion PR from its
recorded source, through a work-branch PR in a repository with the staging-first path below,
or through a hotfix PR when the hotfix path below allows it. A consumer that documents the [delivery branch and rollback
procedure](../.agents/skills/promote-to-environment/SKILL.md#delivery-branch-and-rollback)
may use a target-based PR for an authorized conflict resolution or rollback. Record
the original source and target, reviewed PR head and recovery evidence. Fixes, including urgent
ones, go through the integration branch and are then promoted, unless the repository allows
the staging-first or hotfix path below.

Deployment branches flow only forward, through promotion. Never merge a deployment branch,
or a branch created from one, into the integration branch or into a work branch created
from the integration branch, for any purpose; refresh such a work branch only from the
integration branch. Hotfix and promotion delivery branches start from a deployment
branch and follow their own rules. To bring a change that exists only on a
deployment branch to the integration branch, cherry-pick its commits (`git cherry-pick -x`)
onto a new branch from the integration branch and open a PR to it.

**Staging-first path.** A repository can record in its own guidance that a change is tested
on a deployment branch such as `_staging` before it reaches the integration branch. This path
never leads directly to a production branch. Every deployed change then has a PR to the
integration branch. Open two linked PRs at the same time: one to the deployment branch and a
draft PR to the integration branch. Ask for both in one approval. The draft keeps the
tested change visible, so that it reaches the integration branch and then production.
Mark it ready when it carries the [staging proof](#pull-request-readiness) the
repository asks for. If the work branch conflicts with the deployment branch, its commits are
copied to a branch made from the deployment branch. A fix made on such a copy needs the same
draft PR.

Before each deployment from such a branch, and before each production promotion, list
the changes that are on the deployment branch and not on the integration branch. Each
one needs an open PR to the integration branch, or a decision in its issue or PR that it stays
out, with the reason and an owner. Name each change that has neither in the deployment
request, and ask the user to approve a draft PR for it. Do not close the integration PR of a deployed change
without a linked replacement or such a decision. An urgent hotfix follows its own path below.

**Hotfix path.** A repository can allow it with the `Hotfix path` preference in its
[repository preferences](project-guidance.md#repository-preferences). An urgent fix can
start from a listed deployment branch and reach that branch through its own approved PR before
it merges into the integration branch. An urgent security fix can use this path when the
repository's security workflow allows it. Apply all security review and authorization gates
and obtain the separate production authorization above.

Assign an owner and due date for the follow-up before merging the hotfix. Open a linked
integration PR by the cherry-pick method above, either in parallel or immediately after the
hotfix. Merge that follow-up after the hotfix and before the next normal promotion to the
affected branch. Before approving that promotion, verify that the follow-up PR merged and the
promotion contains the fix or preserves the rollback. Record both PRs and the verification
in the promotion PR.

Keep one branch per issue unless the issue explicitly splits delivery. Local checkpoint
and final reviews precede publication; published changes also follow the repository's
PR review process. Merging still needs the session and local governance authorization above.
Push with an exact refspec (`git push origin <branch>`), never force-push a shared branch,
and confirm the local and remote head SHAs match before posting evidence that cites one.

## Repository hosting and migration

Use the consumer's current repository guidance to identify the canonical host, owner
and repository. Check `origin` at checkout, on resume, and before using it for
integration or publication. Compare configured `remote.origin.url` and
`remote.origin.pushurl` with `git remote get-url --all origin` and
`git remote get-url --push --all origin` to account for push overrides and URL rewrites.
If any destination points outside the approved repository, pause work in that checkout.
Report the checkout path and expected repository. Ask the user to select or approve
a switch to the verified checkout, then verify both directions before resuming. Keep
the index, working files, local refs and history intact. Changing remote configuration
and changing publication mode each need user authorization. Use the recorded Handbook
revision and the owner's current migration guidance when resuming older work.

After an approved merge, identify its actual target on the canonical host. Refresh
that target and advance its matching local branch only when safe and authorized.
Preserve feature branches, changed files and divergent or separately checked-out targets.

## Improving guidance

Use shared workflows by default. Before tailoring one, assess whether the improvement
applies to shared guidance and propose that change first. Link to the shared rule in
the task's recorded Handbook revision from the local guide. Keep actual repository
choices, tool commands and project-specific exceptions with their owning repository.
Record each exception with its rationale and authoritative local reference. A shared proposal neither
authorizes external publication nor blocks independently authorized local work.
No universal local/shared winner replaces explicit conflict resolution. Actual team
memberships, access exceptions, project identities, capability limits and organization
governance remain local facts.

Generated guidance names the command that generates it and is never edited by hand.
Any temporary rule names an owner, a checkable removal trigger and a review date; review
it at the trigger or on that date, whichever comes first. Archived documents
are history, not authority, and are not read by default. When adopting guidance from an
outside source, record each decision in [provenance](../PROVENANCE.md#adoption-decisions).

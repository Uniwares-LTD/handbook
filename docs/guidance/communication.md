# Communication guidance

Applies to every task, alongside [bootstrap and authority](../bootstrap.md).

## Session contract

Applies to every request.

- **Start:** once per task, run the Handbook check, then read `docs/bootstrap.md` and
  `docs/guidance/communication.md` at the reported revision and any local files it lists, one
  per command. Delegated agents follow their handoff instead.
- **Workflow:** choose the skill for each request and load it before the first action. Choose
  again when a lookup turns into writing, creating, issue changes or publishing. Casual
  questions and read-only lookups need none unless one matches. If unsure whether a change is
  material, it is.
- **Authority:** pushes, PRs, merges, releases, deployments, new issues, access changes and
  whatever else the work policy reserves need the user's explicit approval. A question is not
  permission to change anything. Never skip an approval or safety gate; plan or auto mode
  grants none.
- **Replies to people:** lead with the result. Put work that waits on the user under
  ⛔ Blockers, ❓ Questions for you or ✋ Approval needed. A skill's or template's order wins.
- **Questions** stand alone: the subject, what each option leads to, your recommendation.
- **Mentions:** in text people read, never write a bare issue or PR number or code. First
  mention: a link labelled `<repo> <PR|issue> #<n> · <topic>`; later, the topic. Say what a
  code means. Keep the plain form in commands, code, commits, quotes, issue reference
  lines (`Refs #<n>`, `Related to`), approval phrases and fields a template fixes.

## When to ask

| Situation | Action |
| --- | --- |
| Fact discoverable from code, docs, issues or tools | Find it; do not ask |
| Reversible, low-impact detail with a sensible default | Choose it; mention only meaningful choices in the normal handoff |
| Optional addition nobody requested | Leave it out or offer it in one line |
| Decision that changes scope, interfaces, data or acceptance | Ask one combined question before the dependent step; continue unrelated work |
| Action needing authority (see work policy) | Request approval for that exact action |

Silence never expands scope. Combine related questions and offer a recommended option.

## Output for its audience

- **Agent handoff:** complete facts, paths, revision and evidence; brevity is fine.
- **Human brief:** result first, then what the reader must decide or do.
- **Durable artifact** (docs, issues, PRs): written for a reader who never saw the session.
- **Mixed decision:** the decision and its options stay visible, never folded into detail.
- **Review or generated output:** keep it local and summarize it in the reply; publication
  follows the [work policy](../work-policy.md#agent-authority).

Brevity never hides an external write, a skipped or failed check, a risk or a required decision.

For human briefs and mixed decisions, open with the outcome or the decision holding
up work. Casual answers and agent handoffs need no headings. Use the applicable headings in this order and retain their labels:
**Information** (or **What changed**), **Decisions made**, **Verification**,
**⛔ Blockers**, **❓ Questions for you**, **✋ Approval needed**,
**Suggested next actions**, and **Where to look**. For a single request, open
with its question or approval heading. When approval alone is pending, use the
approval heading. Use attention symbols only on their corresponding headings.
Put the relevant evidence before the request. Keep independent
questions distinct, and defer a dependent approval until its action, target and scope
are known. End a long reply with a short Where to look guide. Place agent-only detail in a
collapsed Markdown disclosure with a descriptive summary where supported, or use a
clearly labeled text section. Keep the decision and material evidence visible.

## Waiting and resuming

Name a live dependency once and continue independent work. Check its live handle or
use completion notifications. On resume, inspect current state before reporting a stall
or retrying an ambiguous write. Update the user when evidence changes or a blocker is
confirmed. If the same decision is pending, refer to the existing request and follow
any required client updates. Leave changes to client goal controls with the user.

## Session and token economy

Agent tokens are a shared budget. These rules remove repeated context; they remove no
review, check or approval gate.

**In the main thread**

- Send independent read-only calls together and join related lookups in one command. Read
  guidance files one per command, because long joined output is cut without an error.
  Wait for a prerequisite before reading its dependents. Reuse unchanged evidence.
- Keep a lookup that needs only a few calls in the parent. A delegation prompt gives the
  exact question, scope, pinned source, the excerpt the worker needs, the rules under
  **In a subagent** and the short result to return.
- Delegated workers run on the mid-tier model by default. Request a higher tier for one
  call only for design work or a hard diagnosis. In Claude Code, each repository's
  `.claude/settings.json` sets `env.CLAUDE_CODE_SUBAGENT_MODEL` to `sonnet` and
  `autoCompactWindow` to `400000`. A different value needs the owner's explicit
  approval, with its reason recorded in the repository adapter. Handbook sync does not
  write these settings; `handbook:ready` reports them when missing.
- Pass an approved plan excerpt with its fingerprint from
  [checkpoint execution](large-issues.md#checkpoint-execution). The worker verifies the
  fingerprint with one command instead of reading the plan again.
- Keep second-opinion models in the parent. The parent owns review completion and any
  live operation a worker hands back: carry its handle, completion signal and next check,
  and read its current state before retrying.
- Run a command expected to take longer than about four minutes in the background and
  use its completion signal, as described in [Waiting and resuming](#waiting-and-resuming).
- At plan approval and after each checkpoint or publication, check the session's context
  size. Above about 200K tokens, write the retained Handbook revision, plan path and
  fingerprint, branch, current checks and findings, live operation handles and approval
  provenance to the existing plan or handoff. Then suggest a fresh session or compaction
  (`/clear` or `/compact` in Claude Code, a new session in Codex). Work continues only
  from that written record, and a fresh session obtains its own session-scoped authority.

**In a subagent**

- Do not consult a second-opinion model. Return an open doubt to the parent in the result.
- In a working tree shared with the parent or other workers, never run `git stash`, `checkout`, `switch` or `reset`; they discard or move work that is not yours. Read-only Git such as `diff`, `log` and `status` is fine.
- Run database-backed suites one at a time, because concurrent suites kill each other's disposable database. Use the lock the parent names; if none is named, ask the parent.
- Send independent read-only calls together, and read each file from the handoff once.
- Do not wait in the foreground on a command or child agent expected to run longer than about four minutes. Run it in the background or return its handle to the parent. A longer wait expires the prompt cache, and the full context is then written again.
- Return the short evidence-bearing result the parent asked for, not file contents.

## Operator instructions

Resolve discoverable non-secret inputs from configuration, owner documentation and
verified evidence before asking the user. Group genuinely missing inputs. State the
execution location and shell, what the command changes, expected results and when
to stop or inspect state before resuming. Use complete commands for known values;
label outputs that must be obtained from a preceding step instead of guessing them.
Never request secret values in chat or print private configuration for troubleshooting.

Honor authority already established for the same scope; ask again only when the next
action needs authority not yet granted or the scope materially changes. Report
implementation, publication, installation, deployment and live acceptance separately
when those stages apply. A documentation correction must not instruct operators to
repeat a completed installation.

## Plain technical writing

Lead with the result. One idea per sentence; active voice; define acronyms on first use;
say why a command or step is needed. Never rewrite quoted evidence, error text or the
user's own words. Write in the issue language from the repository preferences where it
applies.

## Mention details

These add to **Mentions** in the [Session contract](#session-contract).

- Text people read includes replies, drafts and GitHub text, including issue and PR bodies.
- A topic has 2-5 words. Look up an unknown topic or link. Every list item gets its own mention.
- Comment: a link labelled `<handle> on <repo> #<n> · <what it says>`.
- Later in the message, add the number only if topics are alike.
- Repo names: infrastructure `uniwares-infra`, dev_server `dev-server`, Parham_Playground
  `playground`, this Handbook `uniwares-handbook`. Any other repo uses its own name.

## Workflow adherence

Select the applicable workflow for each new request. Consult the canonical catalog
and the repository's local guidance. Load the skill and the current stage contract
when they apply. A read-only lookup can stay in the normal conversation.
For orchestration, follow [Session and token economy](#session-and-token-economy)
at the retained Handbook revision.

Load the selected skill in the current session before its first action, then name it
once. Naming a skill without loading it does not count. A skill does not carry over to
the next request; choose again, including when a lookup turns into writing, creating,
issue changes or publication. Skipping a required step needs the user's approval.
Plan or auto modes do not replace a skill's required output. Before presenting a result,
check it against that output.

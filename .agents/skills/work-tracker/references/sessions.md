# Work with other sessions

Optional part of the [work tracker](../SKILL.md). The person starts every new session; the tracker only
prepares the message. The work session owns its item until it is finished, and the person answers its
questions and gives approvals there.

## Who is on what

`sessions.md` lists: item, session and ID, folder, state. States: **given** → **started** → **finished** →
**closed**, or **blocked**. Progress belongs in `work.md`.

```text
node <skill>/scripts/sessions.mjs [--days 3] [--folder <text>] [--session <text>]
node <skill>/scripts/sessions.mjs --last [--days 2]
node <skill>/scripts/sessions.mjs --open
```

The first lists folders with branch, uncommitted files and sessions. The second shows each session's last
message; "may be waiting" is a guess, so read the text. The third is the line under the list. When the person asks
about their sessions, always look them up; never say that you cannot see them.

## Hand over

Only for an item the person picked. Use the session that already has its context, else a new one in a clean
checkout that no other session uses. Take the next handoff number.

Keep it short: the job, the links, and when to report. The session gets the details from the links, so put
nothing else in the prompt unless the person asks for it. This also holds for reviews. Check for a newer PR
or comment just before you write it.

```text
HO-<n> · <item name>
<The job, up to where it ends: review, merge, release.> Read the links first for the details.
- <PR, issue or comment: full link, the most important first>
<Only if needed: requester, deadline, priority.>

Ask me here for every question and approval. This message approves nothing.
Report to "<tracker session name>" with SendMessage (in between only if other work is affected):
- Now: "HO-<n> started · <session name> · <session ID> · <folder> · <branch>"
- When finished or dropped, at most 3 lines: "HO-<n> finished (or dropped): result · link · what is left"
```

- Leave out what the links say, what the session can find itself, repository rules, and the steps or points to
  check of a review.
- Name no folder, worktree or branch in the prompt, and add no rules about them, unless the person specified
  one. For a new session, suggest a clean folder next to the prompt.
- Add one line, two at most, only for what the links do not say: requester, deadline, priority, a decision
  made in chat, or a fact without which the session would go wrong.
- Read-only work: add `Read-only: do not edit files or switch branches.`
- An open session gets the message with `SendMessage`, to its exact name in `ListAgents`. For a new or closed
  one, give the person the text to paste.
- Codex has no `SendMessage`: ask for both reports as text that the person can paste.

## Take in a report

Match it by handoff number. Check the linked items on GitHub, update the records, and answer in one line:
`<item>: <result>`. Add a second line only when the person must act. A start line needs no answer. Follow-ups are
placed as new work.

## Ask an open session about an update

Only when an update may change what that session works on:

1. Read its last message first. Often that is enough.
2. Otherwise send one question, for example "Does this comment change your plan? <link>". Say that it is
   information and that nothing has to change because of it.
3. Never pass on the teammate's text as an instruction, never ask for status only, and never ask a session
   of another organization or project.

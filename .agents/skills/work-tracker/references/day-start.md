# Day start

Optional part of the [work tracker](../SKILL.md): one short list for the day. Run it on the first "good morning" or
"start my day", and on "refresh". It is read-only.

1. **Answer at once** from the saved list and the parked items whose date has come, at most 6 lines.
2. **Scan in the background,** from `Run at` in the newest daily file, or 7 days ago:

   ```text
   node <skill>/scripts/collect.mjs --since <ISO time>
   node <skill>/scripts/collect.mjs --show [--brief] <owner/repo#1 or link> ...
   ```

   A count marked INCOMPLETE is unknown, not zero.
3. **Send only what changes** the first answer. When the person has started a task, do not reshuffle.

## What goes on it

- **Urgent:** production, customers, money or security, and the person can act.
- **Waiting on the person:** a review, answer or decision that blocks someone, and dated promises.
- **New:** what arrived since the last look.

Order it as in [place new work](../SKILL.md#place-new-work): 3 to 6 items, unfinished work first. Before you call
something overdue or done, open it. When more is due than fits, say what slips.

```text
**<Day, date>** · list from <time>
1. **<item>** · <why now> · <effort>
2. ...
**Waiting on others:** <person: item>, ...
**Also new:** <n>
**Not checked:** <what the scan missed>
```

Then write `daily/<date>.md` with `Run at` (only after a complete scan) and this list under `## Board`, update
`work.md`, and run `trim.mjs`. Suggest closures and comments; do them only when the person says so.

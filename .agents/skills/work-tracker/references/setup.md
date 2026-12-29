# Set up a tracker

One page, about 15 minutes. Part of the [work tracker](../SKILL.md). For Claude Code on Windows or Mac.

## Before you start

- Node 22 or later: `node --version`
- GitHub CLI, signed in with your own account: `gh auth status`
- Access to the Handbook repository

## Steps

1. **Create a folder** for your private work records, for example `work-tracker` in your home folder. Not inside a
   repository, and not in a shared or synced folder.
2. **Open Claude Code in that folder** and paste this:

   ```text
   Set up my work tracker in this folder. It needs a checkout of Uniwares-LTD/handbook that stays on
   an up-to-date main branch. Look for one on this computer. If mine is on another branch or has changes, leave it
   alone and offer to clone a second one next to it. Read .agents/skills/work-tracker/SKILL.md in that checkout and
   do "For Claude" in references/setup.md. Ask me before you write.
   ```

3. **Answer its questions:** your GitHub login, time zone, organizations, whether it may add 👀 by itself, whether you
   want desktop alerts, and the time for unseen updates.
4. **Fill the list together:** what is urgent, current and next, and who owes you an answer.
5. **Check that it works:** ask "is the script running?". Then ask a teammate to mention you in a comment. It should
   be on your list within a few minutes.

## Every day

- **Keep the session open** while you work. When it is closed, nothing is checked; it catches up at the next start.
- **Start:** open the same session and say "good morning".
- **Useful words:** "show my list", "what's next", "I'm waiting on <link>", "not now", "park it".
- **To ask a teammate for something,** mention them on the issue or PR and say what you need and by when. GitHub
  Discussions are not checked.

## If something is wrong

| You see | Do |
| --- | --- |
| "NOT RUNNING" or an old "last checked" time | Say "start the notification script" |
| A login problem | Run `gh auth login`, then say "start the notification script" |
| It does not know your sessions | Say "which of my sessions are open?". It needs the sessions part and your `codeFolders` |
| "Replaced by a newer watch.mjs" | You have two tracker sessions open. Close one |
| A new version is announced | Say "update the Handbook checkout of my tracker and restart the notification script" |
| It asks for permission each time | Say "allow the tracker scripts", and check the rules that it shows you |
| No desktop alert | Say "test the desktop alert". Check Do Not Disturb and the notification settings |

## For Claude

Ask before each step that writes, and show the settings before you save them.

1. Copy from [assets](../assets): `tracker.example.json` as `tracker.json`, `work.md`, and `CLAUDE.example.md` as
   `CLAUDE.md`. With the sessions part, also `sessions.md`. Create an empty `daily/parked.md`.
2. Fill `tracker.json`:

   | Key | Meaning |
   | --- | --- |
   | `login` | The GitHub account to read. The scripts stop when `gh` uses another one; never switch it for the person |
   | `timeZone` | For example `Europe/Berlin` |
   | `organizations` | Only these are read. List every organization that this tracker covers |
   | `desktopAlert` | `true` shows interruptions as desktop alerts. `alert.mjs --test` shows a sample |
   | `unseenReminder` | Time for showing unseen quiet updates, or `""` for never |
   | `buildRepositories` | Only for the morning summary: `owner/repo` list for failing builds |
   | `codeFolders`, `privateFolders` | Only for the sessions part: the folders where the person starts sessions, and folders whose sessions are never shown |

3. In `CLAUDE.md`, point to the skill in the Handbook checkout and do not copy it. Check first that the file exists
   there and that the checkout is on main; on another branch the skill can disappear. Write down the 👀 answer and the
   optional parts. One tracker is enough for several organizations.
4. Offer to allow the tracker's own commands in `.claude/settings.json` of the tracker folder. Otherwise an update that
   arrives while the person is away waits for their approval. Show the rules first: `node` with the full path of each
   script in the skill's `scripts` folder, and the 👀 command only when they allowed the mark. Nothing broader.
5. Start `watch.mjs` as the skill describes. The first run reports everything that is assigned to the person and the
   last 24 hours: use it to fill the list. It can take about five minutes, so tell the person.

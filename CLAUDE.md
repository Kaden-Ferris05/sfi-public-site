# sfi-public-site — for Claude Code sessions

1. **Read `BUILD-GUIDE.md` in full before changing anything, and `BUILDING-A-PAGE.md` before building or changing a
   page.** They are this repository's authority. Where they and the code disagree, say so; don't guess. **Run
   `npm run check` before saying a page is finished.**
2. **Words come from sfi.ca, design from the accepted mock-up, engineering from the guide.** A value none of them
   states does not exist: ask.
3. **Never commit or push without Kaden's word.** A push deploys.
   **Never push this repository to `sandbox-for-seo-plus`.** It is SEO+'s practice copy, and a push from here would
   overwrite their saves. A change meant for it too is made in a clone of the sandbox, on Kaden's word
   (`BUILD-GUIDE.md` §1).
4. **A page is done only when the guide's §3 holds**, measured, not judged by eye. Report scores with the machine's
   `benchmarkIndex`; local numbers find problems, staging's decide.
5. **Commands handed to Kaden are PowerShell**, one per line, with absolute paths (`npm.cmd --prefix`, `git -C`).
6. **Ports in use on this machine belong to other sessions.** Check before starting a server; this repository uses
   5190 (dev) and 5199 (measuring).

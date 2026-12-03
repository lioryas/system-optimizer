# 0007. Opt-in updates from GitHub Releases

**Status:** Accepted · **Date:** 2026-12 · **Amends:** [0002](0002-local-only-no-telemetry.md)

## Context
Users keep running old versions, including ones with known bugs (RISKS.md, R7). The R5 fix in 1.2.1 is an example: it reaches only people who reinstall by hand. But [0002](0002-local-only-no-telemetry.md) promised that the app makes no network calls, and that promise is part of why it is trusted on managed PCs.

## Options
| Option | For | Against |
|---|---|---|
| Manual only (status quo) | No network at all | Fixes rarely reach users |
| Automatic, on by default | Everyone stays current | Breaks the 0002 promise without asking; silent downloads on work PCs |
| **Opt-in check, user-approved download** | Users stay current if they choose; the promise holds by default | Fewer users get updates; needs a visible setting |
| Store (Microsoft Store / winget) | The store handles updates and trust | Submission process and review time for every release |

## Decision
Opt-in, using `electron-updater` with GitHub Releases as the source:

- **Off by default.** *Settings › Updates › Check for updates automatically*. When on, the app checks at startup and every 6 hours. *Check now* works at any time.
- **The check is the only request.** It reads `latest.yml` from the latest GitHub release. No IDs, usage data or system details are sent.
- **The user approves the download.** The app shows the new version and downloads only after the user clicks *Download*.
- **Installs on restart.** *Restart and update*, or automatically the next time the user quits.
- **Release process:** each GitHub release must include the installer, its `.blockmap` and `latest.yml` (see ARCHITECTURE.md, *Releasing an update*).

## Consequences
- 0002 now reads "no network calls **except an opt-in update check**". The About page, the Settings text and ARCHITECTURE.md say so.
- **Unsigned updates:** until code signing is in place (R2), Windows trust in an update is no better than in the first install. The download comes over HTTPS from the same GitHub release as the manual installer.
- Versions before 1.2.1 have no updater, so they need one manual install.
- A broken release would reach every user who opted in. Mitigation: keep the previous installer on its release so users can reinstall it.

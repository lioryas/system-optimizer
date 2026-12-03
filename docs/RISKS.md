# Risk register

These are the risks to System Optimizer's users and releases, with how each one is handled. This page is reviewed at every release. The decisions behind the app are in [decisions/](decisions/README.md).

![Risk matrix: 7 open risks by likelihood and impact, with status and target version](risk-matrix.svg)

**Scale:** likelihood and impact are rated Low, Medium or High. **Status:** Open (no mitigation yet), Mitigating (work in progress or partly covered), Accepted (we live with it, for the stated reason), Closed (fixed; kept for the record).

| ID | Risk | Likelihood | Impact | Mitigation | Status | Target |
|---|---|---|---|---|---|---|
| R1 | **No automated tests.** A change to suggestion rules or validation could ship a regression, such as offering to stop a protected process. | Medium | High | 29 unit tests in `test/` cover the protected list, refusals, validation, undo and suggestion rules. They run in CI on every push, and a release can't be published if one fails. | Closed | Done |
| R2 | **Unsigned installer.** SmartScreen warns on download, UAC shows "Unknown publisher", and company security may block the app. Users may give up at install time. | High | Medium | Code signing (Azure Trusted Signing). Until then, explain the SmartScreen prompt in the README. | Open | v1.3 |
| R3 | **The app's own footprint.** ~300–550 MB of RAM, and sampling continues while the app is in the tray. That is ironic for an optimizer, and noticeable on 8 GB PCs. | High | Medium | Slow the timers when the window is hidden. Longer term, consider Tauri ([0001](decisions/0001-electron-desktop-shell.md)). | Open | v1.3 |
| R4 | **Protected list goes stale.** A new or renamed security or IT agent is not recognized and could be suggested for removal. | Medium | High | Unit tests check a list of known agents on every push. Still needed: a review each release, and an issue template for reporting missed agents ([0003](decisions/0003-protected-list.md)). | Mitigating | Ongoing |
| R5 | **The app's own process is not in the protected list.** The list still held the old name, *AI Task Manager*, so System Optimizer could offer to end its own helper processes. | Medium | Low | "system optimizer" added to `PROTECTED` in 1.2.1. A unit test follows with R1. | Closed | v1.2.1 |
| R6 | **An optimization breaks a feature.** A service or startup change has an unexpected dependency. | Low | Medium | Services go to Manual, never Disabled ([0004](decisions/0004-services-to-manual.md)). Every change is logged and can be undone ([0005](decisions/0005-one-action-pipeline-with-undo.md)). | Mitigating | n/a |
| R7 | **No update channel.** Users keep old versions, including ones with fixed bugs. | Low | Medium | Opt-in updates from GitHub Releases shipped in 1.2.1 ([0007](decisions/0007-opt-in-auto-update.md)). Proven end to end with 1.2.2: an installed 1.2.1 found, downloaded and installed it through the app. Still open: updates are off by default, and unsigned until R2 is done. | Mitigating | v1.3 (signing) |
| R8 | **Single maintainer.** No one else knows the code. | High | Low | Architecture doc, decision records and this register. The code is published for viewing. | Accepted | n/a |
| R9 | **Windows only.** Mac users are excluded. | High | Low | The UI is portable. The macOS back end needs a Mac to build and test ([0001](decisions/0001-electron-desktop-shell.md)). | Accepted | v2.0 |

## Changes
- **2026-12, v1.2.2:** First real update: an installed 1.2.1 updated itself to 1.2.2 through *Settings › Updates*. R7 likelihood lowered to Low; what remains is code signing (R2).
- **2026-12:** R1 closed: unit tests run in CI and gate releases. Writing them found two gaps against decision 0003: security services could be stopped, and security software could be removed from startup, on a direct request. Both are now refused.
- **2026-12, v1.2.1:** R5 closed. R7 is now Mitigating, with likelihood lowered to Medium, after opt-in updates shipped. R1 is now Mitigating: CI builds every push and releases are built from tags.
- **2026-12:** first version of the register.

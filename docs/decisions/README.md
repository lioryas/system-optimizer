# Decision records

These are short records of the key decisions behind System Optimizer. Each one gives the context, the options considered, what was chosen and what it costs. They fit on one page each and show the reasoning, so a reviewer can challenge it, not only the result.

![Decision map: 7 decisions, what each traded off, and the risks it creates or reduces](decision-map.svg)

| # | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-electron-desktop-shell.md) | Build on Electron, not a native Windows UI | Accepted, revisit at v2.0 | 2026-11 |
| [0002](0002-local-only-no-telemetry.md) | Everything stays on the PC: no telemetry, no accounts | Accepted, amended by 0007 | 2026-11 |
| [0003](0003-protected-list.md) | Never touch system, security or IT-management software | Accepted | 2026-11 |
| [0004](0004-services-to-manual.md) | Suggested services go to Manual, never Disabled | Accepted | 2026-11 |
| [0005](0005-one-action-pipeline-with-undo.md) | One action pipeline: confirm, validate, log, undo | Accepted | 2026-11 |
| [0006](0006-per-action-elevation.md) | Run as a standard user; ask for admin per action | Accepted | 2026-11 |
| [0007](0007-opt-in-auto-update.md) | Opt-in updates from GitHub Releases | Accepted | 2026-12 |

The risks that follow from these decisions are tracked in [RISKS.md](../RISKS.md).

**Format:** Context → Options → Decision → Consequences. After a decision is accepted, only its status line changes. To change the decision itself, write a new record that amends or supersedes it.

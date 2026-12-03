# System Optimizer

[![Build](https://github.com/lioryas/system-optimizer/actions/workflows/build.yml/badge.svg)](https://github.com/lioryas/system-optimizer/actions/workflows/build.yml) [![Latest release](https://img.shields.io/github/v/release/lioryas/system-optimizer)](https://github.com/lioryas/system-optimizer/releases/latest)

Local Windows task manager: full hardware map, live performance, processes,
startup apps and services, plus an optimizer that can apply its suggestions
(with confirmation and undo). Designed and developed by Lior Yas, built with
[Claude Code](https://claude.com/claude-code) as an AI pair programmer.

**[⬇ Download the latest Windows installer](https://github.com/lioryas/system-optimizer/releases/latest)** (Windows 10/11, x64). From version 1.2.1 the app can update itself. Turn it on in *Settings › Updates*.

## Screenshots

| Overview | Performance |
|---|---|
| ![Overview: live CPU, memory, disk and GPU, top apps by memory](docs/screenshots/overview-dark.png) | ![Performance: live charts per resource and per CPU core](docs/screenshots/performance-light.png) |
| **Optimize** | **About** |
| ![Optimize: suggestions with risk level and expected gain, each one undoable](docs/screenshots/optimize-dark.png) | ![About: version, developer and links](docs/screenshots/about-light.png) |

<sub>Light and dark themes shown. The computer name and one security agent are blurred in the Overview screenshot.</sub>

## How it works

The architecture and design review is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

![Architecture overview](docs/architecture.svg)

## Design decisions

Seven key decisions, each with what it traded off and the risks it creates or reduces. Each one is written up in [docs/decisions](docs/decisions/README.md).

![Decision map: 7 decisions, what each traded off, and the risks it creates or reduces](docs/decisions/decision-map.svg)

## Risks

Open risks, their status and the version each is planned for. The full register is in [docs/RISKS.md](docs/RISKS.md).

![Risk matrix: 7 open risks by likelihood and impact, with status and target version](docs/risk-matrix.svg)

## Run

- Double-click `launch.cmd`, or `npm start` (builds the UI, then opens the app).
- Development with hot reload: `npm run dev`.
- Unit tests: `npm test`. They also run in CI on every push and before every release.
- Closing the window keeps it in the tray; quit from the tray icon.

## How changes are made

| Action | Needs admin | Undo |
|---|---|---|
| Free memory (trim working set) | No | Not needed (nothing closes) |
| Set process priority | No (own processes) | Restores previous priority |
| End process / app | No (own processes) | Reopens the app |
| Disable/enable startup app (you) | No | Toggles back |
| Disable/enable startup app (all users) | Yes, UAC prompt | Toggles back |
| Stop/start service, change startup type | Yes, UAC prompt | Restores previous state and type |
| Switch power plan | No | Switches back |

History is stored in `%APPDATA%\System Optimizer\history.json`.
System, security and remote-management agents (Defender, SentinelOne,
CrowdStrike, Zscaler, Action1, VPN clients…) are never offered for ending,
trimming or startup removal. Suggested services go to *Manual*, never *Disabled*.

## Layout

- `electron/ps.js`: PowerShell runner (persistent worker, one-off, elevated via UAC)
- `electron/metrics.js`: live CPU/memory/disk/network/GPU and per-process sampling
- `electron/specs.js`: hardware and OS inventory
- `electron/optimizer.js`: inventories, validated actions, undo log, suggestion rules
- `src/`: React UI (pages in `src/pages`)

Screenshot mode for checking the UI: set `SYSOPT_SNAP=<folder>` and run `npx electron .`.

## License

Copyright © 2026 Lior Yas. **All rights reserved.** The code is published for viewing only.
Installing and using the released app for personal use is fine. Any other use (copying,
modifying, redistributing) requires permission. Contact me on
[LinkedIn](https://www.linkedin.com/in/lior-yas/). See [LICENSE](LICENSE).

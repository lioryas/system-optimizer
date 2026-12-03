# System Optimizer: architecture and design review

> Version 1.2.1 · Windows 10/11 x64 · Author: Lior Yas
> Audience: developers who want to understand, change or review the app.

![Architecture overview](architecture.svg)

---

## 1. What the app does

System Optimizer is a local Windows desktop app that:

1. **Maps the hardware**: CPU, memory modules, GPU, displays, drives, volumes, network, battery, firmware, TPM.
2. **Monitors live**: CPU (total and per core), memory composition, disk, network, GPU, and every process grouped by app with its real icon.
3. **Lists startup apps and services**, with controls to change them.
4. **Suggests optimizations and applies them**: each one is explained, confirmed by the user, logged, and undoable.

Everything runs on the PC. The only network request the app makes is the optional update check against GitHub Releases, which is off unless the user turns it on ([decision 0007](decisions/0007-opt-in-auto-update.md)). The only links it opens are LinkedIn and GitHub, from the About page, in the user's browser.

---

## 2. The big picture

The app is an [Electron](https://www.electronjs.org/) app, which means it runs as **two kinds of processes**:

| Layer | Runs in | Can do | Files |
|---|---|---|---|
| **Main process** | Node.js, full access to the PC | Read counters, run PowerShell, change settings, read and write files | `electron/*.js` |
| **Preload bridge** | Small isolated script | Exposes an allow-list of functions to the UI, nothing else | `electron/preload.js` |
| **Renderer (UI)** | Chromium, sandboxed like a web page | Draw the interface; *cannot* touch the PC directly | `src/**` (React) |

The UI never runs system commands. It asks the main process through `window.api.*` (IPC), and the main process validates every request before acting.

```mermaid
flowchart LR
  subgraph Renderer["Renderer · React UI (sandboxed)"]
    Pages["Pages<br/>Overview · Performance · Processes<br/>Startup & Services · System · About<br/>Optimize · Settings"]
    Store["store.jsx<br/>live state · confirm sheet · toasts · undo"]
  end
  Preload["preload.js<br/>window.api allow-list"]
  subgraph Main["Main process · Node.js"]
    MainJS["main.js<br/>window, tray, IPC handlers"]
    Metrics["metrics.js<br/>live sampling"]
    Specs["specs.js<br/>hardware inventory"]
    Opt["optimizer.js<br/>suggestions · actions · undo log"]
    Icons["icons.js<br/>app icons"]
    PS["ps.js<br/>PowerShell runners"]
  end
  subgraph Windows["Windows"]
    Perf["Performance counters (CIM/WMI)"]
    Reg["Registry · Startup folders"]
    SCM["Service Control Manager"]
    PCfg["powercfg · Win32 APIs"]
  end
  Pages <--> Store
  Store <-- "invoke / push events" --> Preload
  Preload <-- IPC --> MainJS
  MainJS --> Metrics & Specs & Opt & Icons
  Metrics --> PS
  Opt --> PS
  Specs --> PS
  PS --> Perf & Reg & SCM & PCfg
  Opt --> History[("history.json<br/>optimizer.json")]
```

---

## 3. Code map

```
electron/
  main.js        App start, window (Mica, custom title bar), tray, IPC handlers, single-instance lock
  preload.js     The only bridge: exposes window.api.* to the UI
  ps.js          PowerShell: persistent worker, one-off runner, elevated (UAC) runner
  metrics.js     Live sampling: CPU per core, memory, disk, network, GPU, processes, per-app usage
  specs.js       Hardware/OS inventory (systeminformation + Windows-specific CIM queries)
  optimizer.js   Inventories (services, startup, power plans), action executor, undo log, suggestion rules
  icons.js       Real app icons from .exe / Store app manifests / .lnk targets
  updater.js     Opt-in updates from GitHub Releases (check, download, install on restart)
  snap.js        Dev-only screenshot mode (SYSOPT_SNAP=folder), inactive otherwise
src/
  App.jsx        Shell: sidebar, theme (system/light/dark), page routing
  store.jsx      Shared state: live data, processes, suggestions, confirm sheet, toasts, undo
  components.jsx Icons, charts (SVG area chart, sparkline, ring), meters, menus, app icons
  lib.js         Formatting helpers
  about.config.js Developer name and links (About page)
  pages/*.jsx    One file per screen
  styles.css     Design tokens (light/dark), layout, components
scripts/make-icon.js   Generates the app icon PNG
test/                  Unit tests (node:test): protected list, refusals, validation, undo, suggestion rules
docs/                  This document and the diagram
```

About 2,500 lines of code. No framework beyond React, and no UI library: charts and components are hand-written SVG and CSS.

---

## 4. How live monitoring works

Three timers run in the main process, each at the rate its data actually changes:

| Every | What | Source | Cost |
|---|---|---|---|
| **1 s** | CPU total and per core | `os.cpus()` time deltas | Free (no external process) |
| **~1.5 s** | Memory composition, disks, network, GPU, process/thread counts, battery | Windows performance counters via the **persistent PowerShell worker** | One query on an already-running shell |
| **~2.5 s** | Every process: CPU %, private memory, I/O, threads, window title, path | `Win32_PerfRawData_PerfProc_Process` + `Win32_Process` + `Get-Process` | One query; CPU % computed from raw deltas |

```mermaid
sequenceDiagram
  participant T as Timers (main)
  participant W as PowerShell worker
  participant M as metrics.js
  participant UI as Renderer
  loop every 1 s
    T->>M: os.cpus() deltas → CPU %
    M-->>UI: push "live" (CPU, memory, disks, net, GPU, 60-sample history)
  end
  loop every ~1.5 s
    T->>W: system counters script
    W-->>M: JSON (memory, disks, net, GPU, battery)
  end
  loop every ~2.5 s
    T->>W: process script
    W-->>M: rows [pid, name, cpuRaw, mem, io, …]
    M->>M: CPU% = Δcpu / Δtime / cores · classify app/background/Windows · per-app session stats
    M-->>UI: push "processes"
  end
```

Key design choices:

- **Push, not poll.** The main process *sends* updates to the UI. The UI never asks every second, and pushes stop while the window is hidden in the tray.
- **One long-lived PowerShell.** Starting PowerShell costs ~300 ms of CPU. `ps.js` keeps one shell open and feeds it scripts through a queue, separating outputs with unique markers. If a script hangs, the worker is killed and restarted automatically.
- **Raw counters for CPU.** Process CPU comes from cumulative CPU time, and the app computes the % itself between two samples. That's exact and doesn't depend on WMI's own averaging.
- **Process classification** (Apps / Background / Windows) mirrors Task Manager: a process name that owns a window is an *app*; system names or processes under `C:\Windows` are *Windows*; everything else is *background*.
- **Descriptions and icons are cached.** File descriptions ("Google Chrome") and icons are read once per executable path, in batches, and kept for the session.

---

## 5. How an optimization is applied

Every change, from a suggestion *or* from a right-click menu, goes through **one path**:

```mermaid
sequenceDiagram
  actor U as User
  participant UI as Renderer (store.perform)
  participant O as optimizer.execute
  participant PS as PowerShell
  participant H as history.json
  U->>UI: Apply…
  UI->>U: Confirmation sheet (what happens, admin?, undoable?)
  U->>UI: Apply
  UI->>O: execute({type, params})
  O->>O: Validate type and params · refuse protected processes
  O->>PS: Read "before" state (priority, service mode, active plan…)
  O->>PS: Run the change (UAC prompt if it needs admin)
  PS-->>O: Result
  O->>H: Log {title, result, undo action}
  O-->>UI: Message + undo id
  UI->>U: Toast with Undo button
```

| Action | Needs admin | Undo |
|---|---|---|
| `trimMemory`: ask Windows to page out idle memory (`EmptyWorkingSet`) | No | Not needed (nothing closes) |
| `setPriority` | No (own processes) | Restore the previous priority |
| `endProcess` / `endGroup` | No (own processes) | Relaunch the executable |
| `setStartup`: user or machine scope (`StartupApproved` registry flag, the same one Task Manager uses) | Machine scope only | Flip back |
| `service`: start, stop, restart, startup type | Yes (UAC) | Restore previous state and startup type |
| `setPowerPlan` | No | Switch back to the previous plan |

**Elevation is per action.** The app runs as a normal user. When an action needs admin, `ps.js` starts a second, hidden PowerShell with `-Verb RunAs`. Windows shows the UAC prompt, and the result comes back through a temporary file. Settings › *Restart as administrator* avoids repeated prompts.

### Suggestion rules (`optimizer.suggestions`)

Rules run against live data every 20 seconds:

1. **Idle background memory.** Memory ≥ 55% used and ≥ 300 MB held by windowless processes idle for a minute → offer a trim.
2. **Heavy idle background apps.** Over 400 MB, idle, no window → offer to quit (medium risk).
3. **CPU hogs.** Averaging more than ~1.5 cores' worth of CPU for a minute at normal priority → offer Below Normal priority.
4. **Power plan.** Power saver while plugged in → Balanced. Sustained high CPU on Balanced → High performance.
5. **Startup apps.** Enabled entries that aren't drivers, security, VPN or IT agents → offer to disable at sign-in.
6. **Services.** A curated list of non-essential services (telemetry, Xbox, Maps, Fax…) that are running or automatic → set to Manual (never Disabled).
7. **Advice only.** Committed memory above 85% of the limit.

**Safety list:** system processes and security, VPN and remote-management agents (Defender, SentinelOne, CrowdStrike, Zscaler, Action1, Cloudflare WARP, Intune…) are never offered, and are refused even if requested directly.

---

## 6. Security model

| Risk | Mitigation |
|---|---|
| UI compromised, for example by malicious text in a window title | Renderer is sandboxed, `contextIsolation` on, no Node in the UI; only the preload allow-list is reachable |
| Command injection into PowerShell (process names, service names, paths) | **Parameters are never spliced into scripts.** They're sent as base64-encoded JSON and decoded into `$A` inside PowerShell. Types and formats are validated in `optimizer.js` (PIDs are integers, service names match a pattern, GUIDs are checked) |
| Killing the wrong process (PID reused) | `endProcess` and `setPriority` re-check that the PID still has the expected name before acting |
| Breaking the PC or company security | Protected list (system, security and IT agents); services go to Manual, never Disabled; every change is logged and undoable |
| Opening arbitrary links | `openExternal` allows only `https://linkedin.com/…` and `https://github.com/…`; in-app navigation is blocked |
| Script injection in the packaged UI | Strict Content-Security-Policy in production builds (`script-src 'self'`) |
| Privilege | Runs as a standard user; admin only per action, through Windows' own UAC prompt |

---

## 7. Data the app stores

| Where | What |
|---|---|
| `%APPDATA%\System Optimizer\history.json` | Last 500 applied changes, with their undo actions |
| `%APPDATA%\System Optimizer\optimizer.json` | Dismissed suggestions |
| `%APPDATA%\System Optimizer\settings.json` | Update preference and when updates were last checked |
| Browser `localStorage` (inside the app) | Theme choice |

No telemetry and no accounts. The only outgoing request is the opt-in update check, which reads the latest release information from GitHub.

---

## 8. Build and release

```mermaid
flowchart LR
  A["src/** (React)"] -- "vite build" --> B["dist/ (HTML, JS, CSS)"]
  B --> C["electron-builder"]
  D["electron/** + assets + systeminformation"] --> C
  C --> E["release/win-unpacked/<br/>System Optimizer.exe"]
  C --> F["release/System-Optimizer-Setup-x.y.z.exe<br/>(NSIS installer, ~116 MB)"]
```

| Command | Does |
|---|---|
| `npm run dev` | Vite dev server with hot reload, plus Electron |
| `npm start` | Build the UI, run Electron |
| `npm run dist` | Build the UI, then package the installer into `release/` |

Version, author and copyright come from `package.json` (`version`, `author`, `build.copyright`). They appear in the file's *Properties › Details*, in *Settings › Apps*, and on the About page.

### Releasing an update

Releases are built by GitHub Actions ([`.github/workflows/release.yml`](../.github/workflows/release.yml)), not on a developer PC:

1. Bump `version` in `package.json` (for example 1.2.1 → 1.2.2) and write `build/release-notes.md`. Commit and push.
2. Tag the commit and push the tag: `git tag v1.2.2`, then `git push origin v1.2.2`.
3. The workflow checks that the tag matches `package.json`, builds the installer on a clean Windows machine, and publishes the GitHub release. The release includes the installer, its `.blockmap`, `latest.yml` and the release notes.

Installed copies with *Check for updates automatically* turned on find the new release through `latest.yml`. Copies older than 1.2.1 have no updater, so they need one manual install.

A second workflow ([`.github/workflows/build.yml`](../.github/workflows/build.yml)) builds every push to `main` and every pull request, so a broken build is caught before a release.

---

## 9. Design review

### What works well

- **Clear separation of trust.** All power sits in the main process behind a small, validated API. The UI can be redesigned freely without touching security.
- **A single action pipeline.** Confirm → validate → capture state → act → log → undo is implemented once and reused by every screen, so new actions get undo and history for free.
- **Efficient sampling.** Per-metric rates, a persistent shell, raw-delta CPU math and push updates keep the monitor light.
- **Honest UX.** Suggestions state the risk, whether admin is needed and whether undo exists. Soft actions (memory trim) are labelled as such.
- **No dependencies beyond the essentials** (Electron, React, systeminformation), which keeps the update and security surface small.

### Risks and limitations

| # | Finding | Impact | Recommendation |
|---|---|---|---|
| 1 | ~~No automated tests~~ | Regressions in suggestion rules or action validation could ship unnoticed | Done: 29 unit tests for `optimizer.js` run in CI and gate releases. Not yet covered: the parsing in `metrics.js` |
| 2 | **The app's own footprint.** Electron uses ~300–550 MB of RAM in total | Ironic for an optimizer; noticeable on 8 GB PCs | Short term: lower sampling rates while minimized. Long term: consider Tauri or a native WinUI shell |
| 3 | **Sampling continues while hidden.** Pushes stop, but counters are still queried | Small constant CPU cost in the tray | Slow the timers (e.g. 10 s) when the window is hidden and only the tray tooltip needs data |
| 4 | **One PowerShell queue.** A slow query (e.g. after resume from sleep) delays the next sample | Occasional stale charts | Split into two workers (system vs processes), or move hot paths to native Node addons |
| 5 | **Unsigned binaries** | SmartScreen warning, "Unknown publisher" in UAC, may be blocked by company security | Code-sign (Azure Trusted Signing or an OV certificate), or distribute through IT |
| 6 | ~~No auto-update~~ | Users keep old versions | Done in 1.2.1: opt-in updates from GitHub Releases (`electron/updater.js`) |
| 7 | **Large process table re-renders** (~600 rows every 2.5 s) | Fine on modern PCs; heavier on low-end | Virtualize the list (render only visible rows) |
| 8 | **Memory trim is a soft gain** | Pages may come back when apps touch them | Already disclosed in the UI; keep the wording honest |
| 9 | **English only, Windows only** | Limits audience | Externalize strings; the Android port is a separate app with different capabilities |
| 10 | **Dev screenshot helper ships in the package** | Inactive unless `SYSOPT_SNAP` is set; tiny | Exclude it from production builds once the release process is stable |

### Suggested next steps (in order)

1. ~~Unit tests for `optimizer.js`~~ (done). Next: tests for the parsing in `metrics.js`.
2. Lower sampling rates while hidden (findings 2–3).
3. Code signing (auto-update shipped in 1.2.1).
4. Virtualized process table.

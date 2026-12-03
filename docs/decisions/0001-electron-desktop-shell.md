# 0001. Build on Electron, not a native Windows UI

**Status:** Accepted, revisit at v2.0 · **Date:** 2026-11

## Context
The app needs a modern, responsive UI with live charts and light and dark themes. It also needs deep access to Windows: performance counters, the registry, services and power plans. A short path to the first release mattered, and a macOS version is a possible future goal.

## Options
| Option | For | Against |
|---|---|---|
| **Electron + React** | Fastest to build, using web UI skills. Node can drive PowerShell. Mature installer and auto-update tooling. The UI can be reused on macOS. | Uses ~300–550 MB of RAM. The installer is ~116 MB. |
| Tauri (Rust + web UI) | Small footprint (~10 MB), with the same UI code | The back end has to be written in Rust. The ecosystem is younger. |
| WinUI 3 / WPF (.NET) | Native look, low memory, direct Win32 access | Windows only, slower UI iteration, no path to Mac |

## Decision
Electron with React. Getting a working, well-designed v1 out quickly mattered most, and the UI layer can move to a future Tauri or macOS shell.

## Consequences
- An optimizer that itself uses a lot of memory is a visible irony. Lowering sampling rates while the window is hidden reduces the cost ([RISKS.md](../RISKS.md), R3).
- All Windows-specific logic sits in `electron/` behind one API, so replacing the shell later does not touch the UI.
- **Revisit trigger:** the start of macOS work, or user feedback about the app's footprint.

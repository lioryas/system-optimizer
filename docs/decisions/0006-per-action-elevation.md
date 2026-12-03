# 0006. Run as a standard user; ask for admin per action

**Status:** Accepted · **Date:** 2026-11

## Context
Most of the app needs no admin rights: monitoring, per-user startup apps, the user's own processes and power plans. Services and machine-wide startup entries do.

## Options
1. Always run as administrator (manifest `requireAdministrator`).
2. **Run as a standard user and elevate only the action that needs it.**
3. Install a background Windows service with admin rights.

## Decision
Option 2. When an action needs admin, the app starts a hidden PowerShell with `-Verb RunAs`. Windows shows its own UAC prompt, and the result comes back through a temporary file. Settings also offers *Restart as administrator*, for sessions with many admin actions.

## Consequences
- Least privilege: the UI and the monitor never run elevated.
- There is no always-on admin service for an attacker to target or for IT to review.
- One UAC prompt per admin action can feel repetitive. *Restart as administrator* avoids it.
- Because the app is unsigned, UAC shows "Unknown publisher" ([RISKS.md](../RISKS.md), R2).

# 0002. Everything stays on the PC: no telemetry, no accounts

**Status:** Accepted, amended by [0007](0007-opt-in-auto-update.md) · **Date:** 2026-11

## Context
The app sees sensitive data: every running process, window titles, installed startup apps, services and hardware identifiers. Many users will run it on work laptops managed by IT.

## Options
1. **Local only:** no network calls at all.
2. Anonymous usage telemetry, to learn which suggestions people apply.
3. Optional cloud sync of history and settings.

## Decision
Local only. The app makes no network calls. The only links it opens are to LinkedIn and GitHub, from the About page, in the user's own browser. History and settings are stored in `%APPDATA%\System Optimizer`.

## Consequences
- The trust model is easy to explain and to verify, which matters on managed PCs.
- There is no product data, so we cannot measure which suggestions are useful. Instead we rely on GitHub issues and a planned impact report that stays local and visible to the user.
- **Auto-update conflicts with this decision**, because it checks GitHub Releases. If it is added, it must be opt-in and disclosed in Settings, and a new decision record must supersede this one.

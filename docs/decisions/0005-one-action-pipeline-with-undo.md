# 0005. One action pipeline: confirm, validate, log, undo

**Status:** Accepted · **Date:** 2026-11

## Context
Changes can start from several places: the Optimize page, right-click menus on processes, and the Startup and Services lists. Each change carries different risks and is reversed in a different way. Without a shared path, each screen would implement confirmation, validation and undo differently, and some would leave a step out.

## Decision
Every change goes through `optimizer.execute`:

1. **Confirm:** a sheet says what will happen, whether admin is needed and whether the change can be undone.
2. **Validate:** types and formats are checked, and protected items are refused ([0003](0003-protected-list.md)).
3. **Capture:** read the "before" state, such as priority, startup type or the active power plan.
4. **Act:** run the change through PowerShell. Parameters are passed as data and never inserted into the script text.
5. **Log:** save the result and its undo action to `history.json`, which keeps the last 500 entries.
6. **Undo:** one click, from the toast or the history list.

## Consequences
- New actions get confirmation, history and undo without extra work.
- There is one place to review for security and one place to test ([RISKS.md](../RISKS.md), R1).
- Some actions cannot be fully reversed. For example, an ended app is only reopened, and its unsaved state is lost. The confirmation sheet says so before the user agrees.

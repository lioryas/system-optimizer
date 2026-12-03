# 0004. Suggested services go to Manual, never Disabled

**Status:** Accepted · **Date:** 2026-11

## Context
Turning off non-essential services saves memory and startup time. Examples are telemetry, Xbox, Maps and Fax. But Windows features sometimes depend on services in ways that are hard to predict. When something breaks, it happens later, and it is hard to trace back to the change.

## Options
| Option | Gain | Risk |
|---|---|---|
| Disabled | Largest; the service can never start | Features break silently and are hard to trace back |
| **Manual** | Most of the gain; the service no longer starts at boot | Windows can still start it when needed |
| Leave as is | None | None |

## Decision
Suggestions set services to **Manual**. Users can still choose Disabled for a service themselves, in the Services list, after the confirmation sheet.

## Consequences
- The gain is slightly smaller, but a suggestion is very unlikely to break a feature.
- The UI says this in plain words: "Manual means Windows can still start it when something needs it."
- Every change records the previous state, so it can be undone ([0005](0005-one-action-pipeline-with-undo.md)).

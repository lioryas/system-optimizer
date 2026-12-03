# 0003. Never touch system, security or IT-management software

**Status:** Accepted · **Date:** 2026-11

## Context
The optimizer suggests ending processes, disabling startup apps and changing services. On a work laptop, the heaviest background processes are often security and management agents: EDR, VPN and device management. Stopping one could weaken the company's security, break remote support or trigger a security incident.

## Options
1. Let the user decide everything, with a warning.
2. **A protected list:** these items are never suggested, and the app refuses them even when the user asks directly.
3. Detect a managed device and turn off optimization entirely.

## Decision
Option 2. Two lists in `electron/optimizer.js`, `PROTECTED` and `STARTUP_KEEP`, cover Windows core processes and known security, VPN and remote-management agents. Examples are Defender, SentinelOne, CrowdStrike, Zscaler, Cisco, GlobalProtect, Fortinet, Intune, Action1 and Cloudflare WARP. The app never suggests changes to them. The executor also refuses them when the user asks from a right-click menu.

## Consequences
- The app is safe by default on managed devices, without being turned off there.
- **The list goes stale.** A new or renamed vendor is not protected ([RISKS.md](../RISKS.md), R4). The list needs unit tests and a periodic review.
- Some users may want to stop an agent on purpose. They have to use Windows' own tools. This is intentional.

## What's new in 1.2.2

**Security software is now fully protected.** System Optimizer already refused to end security and IT-management processes. Now it also refuses to:
- stop a security service (for example Microsoft Defender, Defender for Endpoint, SentinelOne or CrowdStrike), or set it to Manual or Disabled;
- remove security or VPN software from startup.

Turning these back on is still allowed. ([Decision 0003](https://github.com/lioryas/system-optimizer/blob/main/docs/decisions/0003-protected-list.md))

**Automated tests.** 29 unit tests check the safety rules, input validation, undo and the suggestion rules. They run on every change, and a release can't be published if one fails. Writing them is what found the two gaps fixed above. ([R1](https://github.com/lioryas/system-optimizer/blob/main/docs/RISKS.md))

## Install

**From 1.2.1 with updates turned on:** open *Settings › Updates* and click **Check now**, then **Download**, then **Restart and update**.

**New install or from 1.2.0:** download `System-Optimizer-Setup-1.2.2.exe` below and run it. It upgrades in place and keeps your history and settings. Windows 10/11, x64.

The installer isn't code-signed yet, so Windows SmartScreen may warn you. Click **More info**, then **Run anyway**.

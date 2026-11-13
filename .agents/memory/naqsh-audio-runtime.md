---
name: Naqsh production audio verification
description: Audio tooling must be packaged and verified on the actual published server without provider calls.
---

Do not assume a command supplied by the workspace's agent/runtime environment is available to the published application. Audio processing needs explicitly declared system dependencies.

**Why:** A valid durationless WebM processed locally but failed during normalization on the published server, while the deployed source already contained the WAV workaround. Workspace tool availability did not establish production readiness.

**How to apply:** Check the shipped dependency configuration and hosted execution, not only local `NODE_ENV=production`. Retain sanitized processor errno/exit metadata rather than swallowing it or logging stderr and input paths.

The user requires actual production WebM verification without paid transcription. Preserve server-side size/duration checks and the user's original recording, and keep approved services enabled.

**Why:** The user explicitly rejected another development-only fix or bypassing duration validation after an 18-second recording failed in production.

**How to apply:** Use a fixed synthetic streaming WebM in a provider-free hosted check. Distinguish a prepared patch awaiting republishing from a passed check in the new running revision; never mark the production issue resolved from local tests alone.

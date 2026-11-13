---
name: Naqsh paid AI consent
description: Authorization and completion criteria for AI extraction and transcription.
---

Live AI and transcription tests require explicit approval. Do not purchase credits or enable automatic reload for this project. A bounded test approval is not permission for repeated paid retries or unrestricted ongoing use.

**Why:** The project is a low-cost hackathon prototype, and the user repeatedly required control over external-service costs.

**How to apply:** Keep writing and local browser recording available without paid processing. Limit an approved test to its stated scope, stop external requests on billing or balance errors, and report failed tests without claiming success or assuming their actual charge.

Once the user has approved service activation, keep both assistant and transcription available during and after diagnostics unless the user requests otherwise. Do not disable them merely to bound an automated test.

**Why:** The user repeatedly encountered disabled conversion after approving it and explicitly instructed that both services remain enabled after inspection.

**How to apply:** Bound each test with explicit call counts. Retain per-send consent, validation, and in-flight duplicate protection, but do not add artificial per-session or per-hour application quotas to interrupt a documentation session. Stop external calls on billing problems without changing billing or automatic reload.

The approved activation includes the published production app, not only the workspace preview. A ready preview is not evidence that production is enabled.

**Why:** The user explicitly requested production activation after the published app showed services disabled despite successful preview use.

**How to apply:** Check production-specific settings and secret presence, then verify the published status endpoints without processing audio. Distinguish saved settings awaiting republishing from readiness of the currently serving revision.

An HTTP success or valid model response alone does not establish successful extraction. Verify expected field values, their persistence and restoration, skipped known questions, and the unchanged original text.

**Why:** The user explicitly rejected calling extraction fixed merely because the service returned a response.

**How to apply:** Distinguish offline pipeline tests with fixed responses from real-model verification. Report their different limits clearly; offline success never authorizes an additional live request.

For transcription diagnostics, log only safe metadata such as byte size, MIME type, detected format, processing stage, duration, and sanitized provider status/code. Never log audio bytes, transcript text, filenames, credentials, or raw provider error bodies.

**Why:** The user explicitly required diagnosing speech failures without exposing keys or recording content.

**How to apply:** Review every new transcription log field before shipping; do not use raw exception messages or request bodies.

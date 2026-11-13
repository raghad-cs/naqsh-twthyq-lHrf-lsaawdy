---
name: Naqsh paid AI consent
description: Authorization and completion criteria for AI extraction and transcription.
---

Live AI and transcription tests require explicit approval. Do not purchase credits or enable automatic reload for this project. A bounded test approval is not permission for repeated paid retries or unrestricted ongoing use.

**Why:** The project is a low-cost hackathon prototype, and the user repeatedly required control over external-service costs.

**How to apply:** Keep writing and local browser recording available without paid processing. Limit an approved test to its stated scope, stop external requests on billing or balance errors, and report failed tests without claiming success or assuming their actual charge.

An HTTP success or valid model response alone does not establish successful extraction. Verify expected field values, their persistence and restoration, skipped known questions, and the unchanged original text.

**Why:** The user explicitly rejected calling extraction fixed merely because the service returned a response.

**How to apply:** Distinguish offline pipeline tests with fixed responses from real-model verification. Report their different limits clearly; offline success never authorizes an additional live request.

For transcription diagnostics, log only safe metadata such as byte size, MIME type, detected format, processing stage, duration, and sanitized provider status/code. Never log audio bytes, transcript text, filenames, credentials, or raw provider error bodies.

**Why:** The user explicitly required diagnosing speech failures without exposing keys or recording content.

**How to apply:** Review every new transcription log field before shipping; do not use raw exception messages or request bodies.

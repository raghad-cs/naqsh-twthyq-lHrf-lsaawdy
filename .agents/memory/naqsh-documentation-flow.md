---
name: Naqsh documentation journey
description: Product requirements for reviewed text, extraction, follow-up questions, and explicit card preparation.
---

Reviewed transcript text must enter the same assisted extraction journey as written text. A saved source story is not evidence that extraction happened. Show one genuinely missing question after saved extraction, retain known answers, and open the final card only when the participant chooses to prepare it.

**Why:** The user explicitly required this journey after successful transcription had led directly to a card with unfilled information.

**How to apply:** Preserve the original text, make unavailable/failed assistance explicit with a manual alternative and an intentional retry, and never trigger a paid retry merely on navigation or reload. Verify changed entry paths through the interface, not only through backend responses.

Ask one missing question at a time and continue until the participant chooses to prepare the card; do not impose a fixed application-side count of follow-ups.

**Why:** The user explicitly required a complete demo journey without an arbitrary assistant-turn ceiling.

**How to apply:** Retain field validation, request de-duplication, and provider error handling. If a provider refuses a call, explain its returned cause and preserve entered information without retrying automatically.

After reviewed text enters questions, the original recording is a collapsed listening reference, not the main recording step. Opening or closing it must never trigger transcription or assistance, and replacing it requires confirmation without changing the source text or answers.

**Why:** The user explicitly required a question-focused flow while retaining access to the existing recording and protecting it from accidental replacement.

**How to apply:** Keep optional voice answers separate and small, and allow continuation from saved fields when assistant limits are reached instead of restarting transcription or extraction.

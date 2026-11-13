---
name: Naqsh development database schema updates
description: A duplicate craft slug index in the development database blocks the standard schema push.
---

The development database currently reports that `naqsh_crafts_slug_unique` already exists when Drizzle tries to push schema changes. Do not use `push-force` or alter unrelated constraints to get past it. For additive changes, use an idempotent development-only schema update after confirming the target; production schema changes remain publish-managed.

**Why:** The push fails before applying the requested additive change, and forcing schema changes risks unrelated database objects.

**How to apply:** Check the current development schema first, keep changes additive and limited to the requested object, and let Replit Publish handle managed production schema updates.

import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const naqshGuestSessionsTable = pgTable(
  "naqsh_guest_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("naqsh_guest_sessions_token_hash_unique").on(table.tokenHash),
    index("naqsh_guest_sessions_expiry_idx").on(table.expiresAt),
  ],
);

export const naqshAdminSessionsTable = pgTable(
  "naqsh_admin_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("naqsh_admin_sessions_token_hash_unique").on(table.tokenHash),
    index("naqsh_admin_sessions_expiry_idx").on(table.expiresAt),
  ],
);

export const naqshAdminLoginAttemptsTable = pgTable(
  "naqsh_admin_login_attempts",
  {
    ipHash: text("ip_hash").primaryKey(),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("naqsh_admin_login_attempts_updated_idx").on(table.updatedAt)],
);

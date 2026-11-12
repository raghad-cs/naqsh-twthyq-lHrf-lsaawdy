import { clerkClient, getAuth } from "@clerk/express";
import { and, eq } from "drizzle-orm";
import type { Request, Response } from "express";
import { db, naqshUsersTable } from "@workspace/db";

export function requireNaqshUser(req: Request, res: Response): string | null {
  const userId = getAuth(req).userId;
  if (userId) return userId;

  res.status(401).json({ error: "سجّل الدخول لمتابعة التوثيق." });
  return null;
}

export async function getNaqshRole(userId: string): Promise<"contributor" | "admin"> {
  const [existing] = await db
    .select()
    .from(naqshUsersTable)
    .where(eq(naqshUsersTable.userId, userId))
    .limit(1);

  if (existing?.role === "admin") return "admin";

  const [admin] = await db
    .select({ userId: naqshUsersTable.userId })
    .from(naqshUsersTable)
    .where(eq(naqshUsersTable.role, "admin"))
    .limit(1);

  const configuredEmail = process.env.NAQSH_ADMIN_EMAIL?.trim().toLowerCase();
  if (!admin && configuredEmail) {
    const user = await clerkClient.users.getUser(userId);
    const verifiedPrimaryEmail = user.primaryEmailAddress?.emailAddress
      ?.trim()
      .toLowerCase();

    if (verifiedPrimaryEmail && verifiedPrimaryEmail === configuredEmail) {
      if (existing) {
        await db
          .update(naqshUsersTable)
          .set({ role: "admin" })
          .where(
            and(
              eq(naqshUsersTable.userId, userId),
              eq(naqshUsersTable.role, "contributor"),
            ),
          );
      } else {
        await db
          .insert(naqshUsersTable)
          .values({ userId, role: "admin" })
          .onConflictDoNothing({ target: naqshUsersTable.userId });
      }
      return "admin";
    }
  }

  if (!existing) {
    await db
      .insert(naqshUsersTable)
      .values({ userId, role: "contributor" })
      .onConflictDoNothing({ target: naqshUsersTable.userId });
  }

  const [saved] = await db
    .select({ role: naqshUsersTable.role })
    .from(naqshUsersTable)
    .where(eq(naqshUsersTable.userId, userId))
    .limit(1);

  return saved?.role ?? "contributor";
}

export async function requireNaqshAdmin(
  req: Request,
  res: Response,
): Promise<string | null> {
  const userId = requireNaqshUser(req, res);
  if (!userId) return null;

  if ((await getNaqshRole(userId)) === "admin") return userId;
  res.status(403).json({ error: "هذه الصفحة مخصصة لفريق المراجعة." });
  return null;
}

export async function isFirstAdminSetupRequired(): Promise<boolean> {
  const [admin] = await db
    .select({ userId: naqshUsersTable.userId })
    .from(naqshUsersTable)
    .where(eq(naqshUsersTable.role, "admin"))
    .limit(1);
  return !admin;
}

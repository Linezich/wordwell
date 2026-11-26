import { db } from "../../prisma/db.ts";

type TransactionClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Take a transaction-scoped row lock shared by every operation that can remove
 * an active SUPER_ADMIN. Updating the role row to its existing value is an
 * intentional no-op that makes PostgreSQL serialize those transactions.
 */
export async function lockSuperAdminRole(tx: TransactionClient): Promise<string | null> {
  for (;;) {
    const role = await tx.orm.public.Role.where({ name: "SUPER_ADMIN" }).first();
    if (!role) return null;
    const locked = await tx.orm.public.Role
      .where({ id: role.id, name: "SUPER_ADMIN" })
      .update({ name: "SUPER_ADMIN" });
    if (locked) return role.id;
  }
}

export async function countActiveSuperAdmins(
  tx: TransactionClient,
  roleId: string,
): Promise<number> {
  const assignments = await tx.orm.public.UserRole.where({ roleId }).all();
  let count = 0;
  for (const assignment of assignments) {
    const user = await tx.orm.public.User.where({ id: assignment.userId }).select("status").first();
    if (user?.status === "ACTIVE") count += 1;
  }
  return count;
}

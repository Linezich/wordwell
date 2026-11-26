import { db } from "../../prisma/db.ts";

export async function listRoles() {
  return db.orm.public.Role
    .select("id", "name", "description")
    .all();
}
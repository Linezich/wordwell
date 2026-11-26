import {
  db,
} from "./db.ts";

export async function listUsers(
  limit = 10,
) {
  const users =
    await db.orm.public.User
      .select(
        "id",
        "email",
        "username",
        "firstName",
        "lastName",
        "status",
        "createdAt",
      )
      .limit(limit)
      .all();

  return users.map(
    (user) => ({
      id: String(user.id),
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      createdAt: user.createdAt,
    }),
  );
}

export type ListedUser =
  Awaited<
    ReturnType<typeof listUsers>
  >[number];
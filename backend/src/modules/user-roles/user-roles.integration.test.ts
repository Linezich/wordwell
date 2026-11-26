import "dotenv/config";

import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";

import app from "../../app.ts";
import { db } from "../../prisma/db.ts";
import { seed } from "../../prisma/seed.ts";
import { assignRole } from "../../tests/helpers/assign-test-role.ts";
import { cleanupDatabase } from "../../tests/helpers/cleanup.ts";

const password = "password123";

async function createAccount(prefix: string, role?: string) {
  const unique = randomUUID().replaceAll("-", "");
  const credentials = {
    email: prefix + "-" + unique + "@test.com",
    username: prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 10) + "_" + unique.slice(0, 10),
    password,
  };
  const registered = await request(app).post("/api/auth/register").send(credentials);
  expect(registered.status).toBe(201);
  if (role) await assignRole(registered.body.user.id, role);
  const loggedIn = await request(app).post("/api/auth/login").send({
    email: credentials.email,
    password,
  });
  expect(loggedIn.status).toBe(200);
  return {
    id: registered.body.user.id as string,
    token: loggedIn.body.accessToken as string,
  };
}

async function getRoleId(name: string): Promise<string> {
  const role = await db.orm.public.Role.where({ name }).first();
  if (!role) throw new Error("Role not found: " + name);
  return role.id;
}

async function getAdminAssignableRoleId(): Promise<string> {
  const roleName = "TEST_ADMIN_ASSIGNABLE_ROLE";
  let role = await db.orm.public.Role.where({ name: roleName }).first();
  if (!role) role = await db.orm.public.Role.create({ name: roleName });
  const permission = await db.orm.public.Permission.where({ name: "vocabulary.view" }).first();
  if (!permission) throw new Error("vocabulary.view permission is not seeded");
  await db.orm.public.RolePermission.upsert({
    create: { roleId: role.id, permissionId: permission.id },
    update: {},
    conflictOn: { roleId: role.id, permissionId: permission.id },
  });
  return role.id;
}

describe("User role management", () => {
  beforeEach(async () => {
    await cleanupDatabase();
    await seed();
  });

  it("allows an admin to assign a role whose permissions are within the admin's own permissions", async () => {
    const admin = await createAccount("role-admin", "ADMIN");
    const target = await createAccount("role-target");

    const response = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + admin.token)
      .send({ roleId: await getAdminAssignableRoleId() });

    expect(response.status).toBe(201);
    expect(response.body.assignment.role.name).toBe("TEST_ADMIN_ASSIGNABLE_ROLE");
  });

  it("removes an assigned non-privileged role", async () => {
    const admin = await createAccount("role-admin", "ADMIN");
    const target = await createAccount("role-target");
    const editorRoleId = await getAdminAssignableRoleId();
    const assigned = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + admin.token)
      .send({ roleId: editorRoleId });
    expect(assigned.status).toBe(201);

    const removed = await request(app)
      .delete("/api/users/" + target.id + "/roles/" + editorRoleId)
      .set("Authorization", "Bearer " + admin.token);

    expect(removed.status).toBe(200);
    expect(await db.orm.public.UserRole.where({ userId: target.id, roleId: editorRoleId }).first())
      .toBeNull();
  });

  it("prevents an admin from assigning built-in privileged roles", async () => {
    const admin = await createAccount("role-admin", "ADMIN");
    const target = await createAccount("role-target");

    for (const roleName of ["ADMIN", "SUPER_ADMIN"]) {
      const response = await request(app)
        .post("/api/users/" + target.id + "/roles")
        .set("Authorization", "Bearer " + admin.token)
        .send({ roleId: await getRoleId(roleName) });

      expect(response.status).toBe(403);
    }
  });

  it("allows a SUPER_ADMIN to assign any role", async () => {
    const superAdmin = await createAccount("role-super-admin-any", "SUPER_ADMIN");
    const target = await createAccount("role-target");
    const editorResponse = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + superAdmin.token)
      .send({ roleId: await getRoleId("EDITOR") });
    expect(editorResponse.status).toBe(201);

    const adminResponse = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + superAdmin.token)
      .send({ roleId: await getRoleId("ADMIN") });
    expect(adminResponse.status).toBe(201);
  });

  it("prevents an admin from assigning a custom role that grants permissions they lack", async () => {
    const admin = await createAccount("role-admin", "ADMIN");
    const target = await createAccount("role-target");
    const roleName = "TEST_PERMISSION_MANAGER";
    let customRole = await db.orm.public.Role.where({ name: roleName }).first();
    if (!customRole) customRole = await db.orm.public.Role.create({ name: roleName });

    const permission = await db.orm.public.Permission.where({ name: "permissions.manage" }).first();
    if (!permission) throw new Error("permissions.manage permission is not seeded");
    await db.orm.public.RolePermission.upsert({
      create: { roleId: customRole.id, permissionId: permission.id },
      update: {},
      conflictOn: { roleId: customRole.id, permissionId: permission.id },
    });

    const response = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + admin.token)
      .send({ roleId: customRole.id });

    expect(response.status).toBe(403);
    expect(await db.orm.public.UserRole.where({ userId: target.id, roleId: customRole.id }).first())
      .toBeNull();
  });

  it("allows a SUPER_ADMIN to assign privileged roles", async () => {
    const superAdmin = await createAccount("role-super-admin", "SUPER_ADMIN");
    const target = await createAccount("role-target");

    const response = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + superAdmin.token)
      .send({ roleId: await getRoleId("ADMIN") });

    expect(response.status).toBe(201);
    expect(response.body.assignment.role.name).toBe("ADMIN");
  });

  it("prevents removing the final active SUPER_ADMIN role", async () => {
    const superAdminRoleId = await getRoleId("SUPER_ADMIN");
    const existingAssignments = await db.orm.public.UserRole.where({ roleId: superAdminRoleId }).all();
    await Promise.all(existingAssignments.map((assignment) =>
      db.orm.public.User.where({ id: assignment.userId }).update({ status: "SUSPENDED" })
    ));
    const superAdmin = await createAccount("role-last-super-admin", "SUPER_ADMIN");

    const response = await request(app)
      .delete("/api/users/" + superAdmin.id + "/roles/" + superAdminRoleId)
      .set("Authorization", "Bearer " + superAdmin.token);

    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Cannot remove the final active SUPER_ADMIN");
  });

  it("does not treat suspended SUPER_ADMIN accounts as a safe replacement", async () => {
    const superAdminRoleId = await getRoleId("SUPER_ADMIN");
    const existingAssignments = await db.orm.public.UserRole.where({ roleId: superAdminRoleId }).all();
    await Promise.all(existingAssignments.map((assignment) =>
      db.orm.public.User.where({ id: assignment.userId }).update({ status: "SUSPENDED" })
    ));
    const suspendedSuperAdmin = await createAccount("role-suspended-super-admin", "SUPER_ADMIN");
    await db.orm.public.User.where({ id: suspendedSuperAdmin.id }).update({ status: "SUSPENDED" });
    const activeSuperAdmin = await createAccount("role-active-super-admin", "SUPER_ADMIN");

    const response = await request(app)
      .delete("/api/users/" + activeSuperAdmin.id + "/roles/" + superAdminRoleId)
      .set("Authorization", "Bearer " + activeSuperAdmin.token);

    expect(response.status).toBe(409);
    expect(response.body.message).toBe("Cannot remove the final active SUPER_ADMIN");
  });

  it("serializes concurrent suspension and role removal to preserve an active SUPER_ADMIN", async () => {
    const superAdminRoleId = await getRoleId("SUPER_ADMIN");
    const existingAssignments = await db.orm.public.UserRole.where({ roleId: superAdminRoleId }).all();
    await Promise.all(existingAssignments.map((assignment) =>
      db.orm.public.User.where({ id: assignment.userId }).update({ status: "SUSPENDED" })
    ));

    const first = await createAccount("role-race-first", "SUPER_ADMIN");
    const second = await createAccount("role-race-second", "SUPER_ADMIN");
    const [suspension, roleRemoval] = await Promise.all([
      request(app)
        .patch(`/api/users/${first.id}/status`)
        .set("Authorization", `Bearer ${second.token}`)
        .send({ status: "SUSPENDED" }),
      request(app)
        .delete(`/api/users/${second.id}/roles/${superAdminRoleId}`)
        .set("Authorization", `Bearer ${first.token}`),
    ]);

    // The parallel role removal can suspend the request actor before the
    // status request reaches authorization, so a safe 403 is also possible.
    expect([200, 403, 409]).toContain(suspension.status);
    expect([200, 403, 409]).toContain(roleRemoval.status);
    const assignments = await db.orm.public.UserRole.where({ roleId: superAdminRoleId }).all();
    const activeUsers = await Promise.all(assignments.map((assignment) =>
      db.orm.public.User.where({ id: assignment.userId, status: "ACTIVE" }).first()
    ));
    // The concurrency guarantee is a safety invariant: the race must never
    // leave the system without an active SUPER_ADMIN. A transaction conflict
    // may safely abort both operations, leaving both accounts active.
    expect(activeUsers.filter(Boolean).length).toBeGreaterThanOrEqual(1);
  });

  it("requires role management permission", async () => {
    const student = await createAccount("role-student");
    const target = await createAccount("role-target");

    const response = await request(app)
      .post("/api/users/" + target.id + "/roles")
      .set("Authorization", "Bearer " + student.token)
      .send({ roleId: await getRoleId("EDITOR") });

    expect(response.status).toBe(403);
  });
});

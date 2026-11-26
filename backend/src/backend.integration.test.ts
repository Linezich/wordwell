import "dotenv/config";

import request from "supertest";
import {
  describe,
  expect,
  it,
} from "vitest";

import app from "./app.ts";
import { db } from "./prisma/db.ts";

function authCookieHeader(response: { headers: { "set-cookie"?: string[] | string } }) {
  const setCookies = response.headers["set-cookie"];
  const values = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  return values.map((cookie) => cookie.split(";", 1)[0]).join("; ");
}

function csrfCookieValue(cookie: string) {
  return cookie.split(";").map((part) => part.trim())
    .find((part) => part.startsWith("wordwell_csrf="))?.slice("wordwell_csrf=".length) ?? "";
}

describe("Complete backend flow", () => {
  it(
    "tests the complete backend in one flow",
    async () => {
      const uniqueValue = Date.now();
      const password = "password123";
      const newPassword = "newpassword123";

      const credentials = {
        email: `complete-${uniqueValue}@test.com`,
        username: `complete_${uniqueValue}`,
        password,
        firstName: "Complete",
        lastName: "Test",
      };

      // --------------------------------
      // Application health
      // --------------------------------

      const healthResponse = await request(app)
        .get("/health");

      expect(healthResponse.status).toBe(200);
      expect(healthResponse.body).toEqual({
        status: "ok",
      });

      // The Next.js frontend runs separately; this Express app serves the API only.
      const rootResponse = await request(app).get("/");
      expect(rootResponse.status).toBe(404);
      expect(rootResponse.body).toEqual({
        message: "Route GET / not found",
      });

      // --------------------------------
      // Unknown route
      // --------------------------------

      const notFoundResponse = await request(app)
        .get("/api/unknown");

      expect(notFoundResponse.status).toBe(404);
      expect(notFoundResponse.body).toEqual({
        message: "Route GET /api/unknown not found",
      });

      // --------------------------------
      // Protected route without token
      // --------------------------------

      const unauthorizedMeResponse = await request(app)
        .get("/api/auth/me");

      expect(unauthorizedMeResponse.status).toBe(401);
      expect(unauthorizedMeResponse.body).toMatchObject({
        message: "Authorization header missing",
      });

      // --------------------------------
      // Registration validation
      // --------------------------------

      const invalidRegisterResponse = await request(app)
        .post("/api/auth/register")
        .send({
          email: "invalid-email",
          password: "short",
        });

      expect(invalidRegisterResponse.status).toBe(400);
      expect(invalidRegisterResponse.body).toMatchObject({
        message: "Validation failed",
      });
      expect(invalidRegisterResponse.body.errors)
        .toEqual(expect.any(Array));

      // --------------------------------
      // Register
      // --------------------------------

      const registerResponse = await request(app)
        .post("/api/auth/register")
        .send(credentials);

      expect(registerResponse.status).toBe(201);
      expect(registerResponse.body).toMatchObject({
        message: "User created",
        user: {
          email: credentials.email,
          username: credentials.username,
          firstName: credentials.firstName,
          lastName: credentials.lastName,
          status: "ACTIVE",
        },
      });

      const userId = registerResponse.body.user.id;

      expect(userId).toEqual(expect.any(String));

      // --------------------------------
      // Duplicate email
      // --------------------------------

      const duplicateEmailResponse = await request(app)
        .post("/api/auth/register")
        .send({
          ...credentials,
          username: `different_${uniqueValue}`,
        });

      expect(duplicateEmailResponse.status).toBe(409);
      expect(duplicateEmailResponse.body).toMatchObject({
        message: "Account details are unavailable",
      });

      // --------------------------------
      // Duplicate username
      // --------------------------------

      const duplicateUsernameResponse = await request(app)
        .post("/api/auth/register")
        .send({
          ...credentials,
          email: `different-${uniqueValue}@test.com`,
        });

      expect(duplicateUsernameResponse.status).toBe(409);
      expect(duplicateUsernameResponse.body).toMatchObject({
        message: "Account details are unavailable",
      });

      // --------------------------------
      // Login with wrong password
      // --------------------------------

      const failedLoginResponse = await request(app)
        .post("/api/auth/login")
        .send({
          email: credentials.email,
          password: "wrongpassword",
        });

      expect(failedLoginResponse.status).toBe(401);
      expect(failedLoginResponse.body).toMatchObject({
        message: "Invalid credentials",
      });

      // --------------------------------
      // Successful login
      // --------------------------------

      const loginResponse = await request(app)
        .post("/api/auth/login")
        .send({
          email: credentials.email,
          password,
        });

      expect(loginResponse.status).toBe(200);
      expect(loginResponse.body.accessToken)
        .toEqual(expect.any(String));
      expect(loginResponse.body.refreshToken).toBeUndefined();

      const accessToken = loginResponse.body.accessToken;
      const originalAuthCookie = authCookieHeader(loginResponse);
      const originalCsrfCookie = csrfCookieValue(originalAuthCookie);

      // --------------------------------
      // Current access context
      // --------------------------------

      const meResponse = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(meResponse.status).toBe(200);
      expect(meResponse.body.user).toMatchObject({
        id: userId,
        email: credentials.email,
        username: credentials.username,
        status: "ACTIVE",
      });
      expect(meResponse.body.roles).toContain("STUDENT");
      expect(meResponse.body.plan).toMatchObject({
        code: "FREE",
        status: "ACTIVE",
      });
      expect(meResponse.body.features).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "basic_progress",
          }),
        ]),
      );

      // --------------------------------
      // FREE feature allowed
      // --------------------------------

      const basicFeatureResponse = await request(app)
        .get("/api/features/basic-progress/check")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(basicFeatureResponse.status).toBe(200);
      expect(basicFeatureResponse.body).toEqual({
        message: "Basic progress access granted",
      });

      // --------------------------------
      // PRO feature denied
      // --------------------------------

      const deniedFeatureResponse = await request(app)
        .get("/api/features/mentor-chat/check")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(deniedFeatureResponse.status).toBe(403);
      expect(deniedFeatureResponse.body).toEqual({
        message:
          "Your current plan does not include this feature",
      });

      // --------------------------------
      // Roles without authentication
      // --------------------------------

      const rolesWithoutTokenResponse = await request(app)
        .get("/api/roles");

      expect(rolesWithoutTokenResponse.status).toBe(401);

      // --------------------------------
      // STUDENT cannot view roles
      // --------------------------------

      const deniedRolesResponse = await request(app)
        .get("/api/roles")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(deniedRolesResponse.status).toBe(403);
      expect(deniedRolesResponse.body).toEqual({
        message:
          "You do not have permission to perform this action",
      });

      // --------------------------------
      // Bootstrap SUPER_ADMIN access
      // --------------------------------

      const superAdminRole = await db.orm.public.Role
        .where({
          name: "SUPER_ADMIN",
        })
        .first();

      if (!superAdminRole) {
        throw new Error("SUPER_ADMIN role is not seeded");
      }

      await db.orm.public.UserRole.upsert({
        create: {
          userId,
          roleId: superAdminRole.id,
        },
        update: {},
        conflictOn: {
          userId,
          roleId: superAdminRole.id,
        },
      });

      // Verify updated permissions using the existing JWT.
      const rolesResponse = await request(app)
        .get("/api/roles")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(rolesResponse.status).toBe(200);
      expect(rolesResponse.body.roles).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "STUDENT",
          }),
          expect.objectContaining({
            name: "MENTOR",
          }),
          expect.objectContaining({
            name: "SUPER_ADMIN",
          }),
        ]),
      );

      const mentorRole = rolesResponse.body.roles.find(
        (role: { id: string; name: string }) =>
          role.name === "MENTOR",
      );

      if (!mentorRole) {
        throw new Error("MENTOR role is not seeded");
      }

      // --------------------------------
      // List user roles
      // --------------------------------

      const initialUserRolesResponse = await request(app)
        .get(`/api/users/${userId}/roles`)
        .set("Authorization", `Bearer ${accessToken}`);

      expect(initialUserRolesResponse.status).toBe(200);
      expect(initialUserRolesResponse.body.roles).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "STUDENT",
          }),
          expect.objectContaining({
            name: "SUPER_ADMIN",
          }),
        ]),
      );

      // --------------------------------
      // Assign MENTOR role
      // --------------------------------

      const assignMentorResponse = await request(app)
        .post(`/api/users/${userId}/roles`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          roleId: mentorRole.id,
        });

      expect(assignMentorResponse.status).toBe(201);
      expect(assignMentorResponse.body).toMatchObject({
        message: "Role assigned successfully",
        assignment: {
          role: {
            id: mentorRole.id,
            name: "MENTOR",
          },
        },
      });

      // --------------------------------
      // Duplicate role assignment
      // --------------------------------

      const duplicateRoleResponse = await request(app)
        .post(`/api/users/${userId}/roles`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          roleId: mentorRole.id,
        });

      expect(duplicateRoleResponse.status).toBe(409);
      expect(duplicateRoleResponse.body).toEqual({
        message: "User already has this role",
      });

      // --------------------------------
      // Confirm MENTOR assignment
      // --------------------------------

      const assignedRolesResponse = await request(app)
        .get(`/api/users/${userId}/roles`)
        .set("Authorization", `Bearer ${accessToken}`);

      expect(assignedRolesResponse.status).toBe(200);
      expect(assignedRolesResponse.body.roles).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: mentorRole.id,
            name: "MENTOR",
          }),
        ]),
      );

      // --------------------------------
      // Remove MENTOR role
      // --------------------------------

      const removeMentorResponse = await request(app)
        .delete(`/api/users/${userId}/roles/${mentorRole.id}`)
        .set("Authorization", `Bearer ${accessToken}`);

      expect(removeMentorResponse.status).toBe(200);
      expect(removeMentorResponse.body).toEqual({
        message: "Role removed successfully",
      });

      // --------------------------------
      // Removing it again returns 404
      // --------------------------------

      const repeatedRemovalResponse = await request(app)
        .delete(`/api/users/${userId}/roles/${mentorRole.id}`)
        .set("Authorization", `Bearer ${accessToken}`);

      expect(repeatedRemovalResponse.status).toBe(404);
      expect(repeatedRemovalResponse.body).toEqual({
        message: "User does not have this role",
      });

      // --------------------------------
      // Upgrade disposable user to PRO
      // --------------------------------

      const proPlan = await db.orm.public.Plan
        .where({
          code: "PRO_MONTHLY",
        })
        .first();

      if (!proPlan) {
        throw new Error("PRO_MONTHLY plan is not seeded");
      }

      const activeSubscription = await db.orm.public.Subscription
        .where({
          userId,
          status: "ACTIVE",
        })
        .first();

      if (!activeSubscription) {
        throw new Error("Test user has no active subscription");
      }

      await db.orm.public.Subscription
        .where({
          id: activeSubscription.id,
        })
        .update({
          planId: proPlan.id,
        });

      // --------------------------------
      // PRO feature is now allowed
      // --------------------------------

      const allowedMentorChatResponse = await request(app)
        .get("/api/features/mentor-chat/check")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(allowedMentorChatResponse.status).toBe(200);
      expect(allowedMentorChatResponse.body).toEqual({
        message: "Mentor chat access granted",
      });

      // --------------------------------
      // Rotate refresh token
      // --------------------------------

      const refreshResponse = await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", originalAuthCookie)
        .set("X-CSRF-Token", originalCsrfCookie)
        .send({});

      expect(refreshResponse.status).toBe(200);
      expect(refreshResponse.body.accessToken)
        .toEqual(expect.any(String));
      expect(refreshResponse.body.refreshToken).toBeUndefined();
      const rotatedAuthCookie = authCookieHeader(refreshResponse);
      expect(rotatedAuthCookie).not.toBe(originalAuthCookie);

      // --------------------------------
      // Old refresh token is rejected
      // --------------------------------

      const reusedRefreshResponse = await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", originalAuthCookie)
        .set("X-CSRF-Token", originalCsrfCookie)
        .send({});

      expect(reusedRefreshResponse.status).toBe(401);
      expect(reusedRefreshResponse.body).toEqual({
        message: "Invalid refresh token",
      });

      // --------------------------------
      // Fresh session for password-change test
      // --------------------------------

      // Reusing the old refresh token above might revoke
      // that session. Create a fresh session so the next
      // test specifically checks password-change revocation.
      const beforePasswordChangeLogin = await request(app)
        .post("/api/auth/login")
        .send({
          email: credentials.email,
          password,
        });

      expect(beforePasswordChangeLogin.status).toBe(200);
      expect(beforePasswordChangeLogin.body.accessToken)
        .toEqual(expect.any(String));
      const passwordChangeAccessToken =
        beforePasswordChangeLogin.body.accessToken;
      const passwordChangeAuthCookie = authCookieHeader(beforePasswordChangeLogin);
      const passwordChangeCsrfCookie = csrfCookieValue(passwordChangeAuthCookie);

      // --------------------------------
      // Change password
      // --------------------------------

      const changePasswordResponse = await request(app)
        .post("/api/auth/change-password")
        .set(
          "Authorization",
          `Bearer ${passwordChangeAccessToken}`,
        )
        .send({
          oldPassword: password,
          newPassword,
        });

      expect(changePasswordResponse.status).toBe(200);
      expect(changePasswordResponse.body).toEqual({
        message: "Password changed successfully",
      });

      // --------------------------------
      // Password change revoked the fresh session
      // --------------------------------

      const revokedSessionResponse = await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", passwordChangeAuthCookie)
        .set("X-CSRF-Token", passwordChangeCsrfCookie)
        .send({});

      expect(revokedSessionResponse.status).toBe(401);
      expect(revokedSessionResponse.body).toEqual({
        message: "Invalid refresh token",
      });

      // --------------------------------
      // Old password no longer works
      // --------------------------------

      const oldPasswordLoginResponse = await request(app)
        .post("/api/auth/login")
        .send({
          email: credentials.email,
          password,
        });

      expect(oldPasswordLoginResponse.status).toBe(401);
      expect(oldPasswordLoginResponse.body).toEqual({
        message: "Invalid credentials",
      });

      // --------------------------------
      // New password works
      // --------------------------------

      const newPasswordLoginResponse = await request(app)
        .post("/api/auth/login")
        .send({
          email: credentials.email,
          password: newPassword,
        });

      expect(newPasswordLoginResponse.status).toBe(200);
      expect(newPasswordLoginResponse.body.accessToken)
        .toEqual(expect.any(String));
      expect(newPasswordLoginResponse.body.refreshToken).toBeUndefined();
      const finalAuthCookie = authCookieHeader(newPasswordLoginResponse);
      const finalCsrfCookie = csrfCookieValue(finalAuthCookie);

      // --------------------------------
      // Logout
      // --------------------------------

      const logoutResponse = await request(app)
        .post("/api/auth/logout")
        .set("Cookie", finalAuthCookie)
        .set("X-CSRF-Token", finalCsrfCookie)
        .send({});

      expect(logoutResponse.status).toBe(200);
      expect(logoutResponse.body).toEqual({
        message: "Logged out successfully",
      });

      // --------------------------------
      // Logged-out refresh token is rejected
      // --------------------------------

      const loggedOutRefreshResponse = await request(app)
        .post("/api/auth/refresh")
        .set("Cookie", finalAuthCookie)
        .set("X-CSRF-Token", finalCsrfCookie)
        .send({});

      expect(loggedOutRefreshResponse.status).toBe(401);
      expect(loggedOutRefreshResponse.body).toEqual({
        message: "Invalid refresh token",
      });

      // --------------------------------
      // Logout remains idempotent
      // --------------------------------

      const repeatedLogoutResponse = await request(app)
        .post("/api/auth/logout")
        .set("Cookie", finalAuthCookie)
        .set("X-CSRF-Token", finalCsrfCookie)
        .send({});

      expect(repeatedLogoutResponse.status).toBe(200);
      expect(repeatedLogoutResponse.body).toEqual({
        message: "Logged out successfully",
      });
    },
    30_000,
  );
});

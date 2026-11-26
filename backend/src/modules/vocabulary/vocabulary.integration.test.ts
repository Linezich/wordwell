import "dotenv/config";

import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  describe,
  it,
  expect,
  beforeEach,
} from "vitest";

import app from "../../app";

import {
  createTestLanguage,
} from "../../tests/helpers/create-test-language";

import {
  assignRole,
} from "../../tests/helpers/assign-test-role";

import {
  cleanupDatabase,
} from "../../tests/helpers/cleanup";

describe("Vocabulary Module", () => {
  let accessToken: string;

  beforeEach(async () => {
    accessToken = "";

    await cleanupDatabase();

    const uniqueValue = randomUUID()
      .replaceAll("-", "");

    const password = "password123";

    const credentials = {
      email: `vocab-${uniqueValue}@test.com`,
      username: `vocab_${uniqueValue.slice(0, 12)}`,
      password,
      firstName: "Vocabulary",
      lastName: "Test",
    };

    // Register a separate user for each test.
    const registerResponse = await request(app)
      .post("/api/auth/register")
      .send(credentials);

    expect(registerResponse.status).toBe(201);

    const userId = registerResponse.body.user.id;

    expect(userId).toEqual(expect.any(String));

    // EDITOR must have vocabulary create/view permissions.
    await assignRole(userId, "EDITOR");

    // Authenticate through the real login endpoint.
    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({
        email: credentials.email,
        password,
      });

    expect(loginResponse.status).toBe(200);

    expect(loginResponse.body.accessToken)
      .toEqual(expect.any(String));

    accessToken = loginResponse.body.accessToken;
  });

  describe("POST /api/vocabulary/words", () => {
    it("should create a vocabulary word", async () => {
      const language = await createTestLanguage({
        code: "en",
        name: "English",
      });

      const response = await request(app)
        .post("/api/vocabulary/words")
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )
        .send({
          text: "apple",
          languageId: language.id,
          level: "A1",
          definitions: [
            {
              partOfSpeech: "NOUN",
              meaning: "A fruit",
            },
          ],
        });

      expect(response.status).toBe(201);
      expect(response.body.id)
        .toEqual(expect.any(String));
      expect(response.body.text).toBe("apple");
    });
  });

  describe("GET /api/vocabulary/words", () => {
    it("should return vocabulary words", async () => {
      const language = await createTestLanguage({
        code: "en",
        name: "English",
      });
      const catalogWordText = `apple-${randomUUID()}`;

      const createResponse = await request(app)
        .post("/api/vocabulary/words")
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )
        .send({
          text: catalogWordText,
          languageId: language.id,
          level: "A1",
          definitions: [
            {
              partOfSpeech: "NOUN",
              meaning: "A fruit",
            },
          ],
        });

      expect(createResponse.status).toBe(201);
      expect(createResponse.body.id)
        .toEqual(expect.any(String));

      const response = await request(app)
        .get(`/api/vocabulary/words?search=${encodeURIComponent(catalogWordText)}`)
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        );

      expect(response.status).toBe(200);

      expect(response.body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: createResponse.body.id,
            text: catalogWordText,
          }),
        ]),
      );
      expect(response.body.pagination).toMatchObject({ limit: 20, offset: 0 });
      expect(response.body.pagination.total).toBeGreaterThanOrEqual(1);
    });

    it("filters the catalog and returns bounded, stable pages", async () => {
      const language = await createTestLanguage({ code: "en", name: "English" });
      const unique = randomUUID().slice(0, 8);
      const apple = `apple-${unique}`;
      const applet = `applet-${unique}`;
      for (const text of [applet, apple, "orange-unrelated"]) {
        const created = await request(app)
          .post("/api/vocabulary/words")
          .set("Authorization", `Bearer ${accessToken}`)
          .send({
            text,
            languageId: language.id,
            definitions: [{ partOfSpeech: "NOUN", meaning: `${text} meaning` }],
          });
        expect(created.status).toBe(201);
      }

      const firstPage = await request(app)
        .get(`/api/vocabulary/words?search=${unique}&languageId=${language.id}&limit=1`)
        .set("Authorization", `Bearer ${accessToken}`);
      expect(firstPage.status).toBe(200);
      expect(firstPage.body.items.map((word: { text: string }) => word.text)).toEqual([apple]);
      expect(firstPage.body.pagination).toMatchObject({ total: 2, hasMore: true, nextOffset: 1 });

      const secondPage = await request(app)
        .get(`/api/vocabulary/words?search=${unique}&languageId=${language.id}&limit=1&offset=1`)
        .set("Authorization", `Bearer ${accessToken}`);
      expect(secondPage.status).toBe(200);
      expect(secondPage.body.items.map((word: { text: string }) => word.text)).toEqual([applet]);
      expect(secondPage.body.pagination).toMatchObject({ total: 2, hasMore: false, nextOffset: null });
    });
  });

  describe("GET /api/vocabulary/words/:id", () => {
    it("should return one word", async () => {
      const language = await createTestLanguage({
        code: "en",
        name: "English",
      });

      const createResponse = await request(app)
        .post("/api/vocabulary/words")
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )
        .send({
          text: "banana",
          languageId: language.id,
          level: "A1",
          definitions: [
            {
              partOfSpeech: "NOUN",
              meaning: "A fruit",
            },
          ],
        });

      expect(createResponse.status).toBe(201);
      expect(createResponse.body.id)
        .toEqual(expect.any(String));

      const wordId = createResponse.body.id;

      const response = await request(app)
        .get(`/api/vocabulary/words/${wordId}`)
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        );

      expect(response.status).toBe(200);
      expect(response.body.id).toBe(wordId);
      expect(response.body.text).toBe("banana");
    });
  });

  describe("Validation", () => {
    it("should reject invalid word creation", async () => {
      const response = await request(app)
        .post("/api/vocabulary/words")
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        )
        .send({
          text: "",
        });

      expect(response.status).toBe(400);
    });
  });

  describe("Not Found", () => {
    it("should return 404 when word does not exist", async () => {
      const missingWordId = randomUUID();

      const response = await request(app)
        .get(`/api/vocabulary/words/${missingWordId}`)
        .set(
          "Authorization",
          `Bearer ${accessToken}`,
        );

      expect(response.status).toBe(404);
    });
  });
});

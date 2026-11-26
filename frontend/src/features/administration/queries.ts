export const administrationKeys = {
  users: (actorId: string, search: string, offset: number) =>
    ["administration", actorId, "users", search, offset] as const,
  roles: (actorId: string) => ["administration", actorId, "roles"] as const,
  userRoles: (actorId: string, userId: string) => ["administration", actorId, "user", userId, "roles"] as const,
  word: (actorId: string, wordId: string) => ["administration", actorId, "word", wordId] as const,
  words: (actorId: string, search: string, offset: number, status = "active") =>
    ["administration", actorId, "words", search, offset, status] as const,
  wordLists: (actorId: string) => ["administration", actorId, "words"] as const,
  languages: (actorId: string) => ["administration", actorId, "languages"] as const,
};

export type User = {
  id: string;
  email: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  roles?: string[];
  permissions?: string[];
};
export type AuthTokens = { accessToken: string };
export type LoginResult = AuthTokens & { user: User };
export type Credentials = { email: string; password: string };
export type Registration = Credentials & {
  username: string;
  firstName?: string;
  lastName?: string;
};

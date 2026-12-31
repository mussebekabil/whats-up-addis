import { api } from './api';

const TOKEN_KEY = 'whats-up-addis-token';

/**
 * Better Auth user. `role` is a string that may hold several comma-separated
 * roles (e.g. `ADMIN,event-poster`) — use helpers in `lib/permissions.ts`.
 */
export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

interface AuthResult {
  user: SessionUser;
}

interface SessionResponse {
  session: { id: string; userId: string; expiresAt: string };
  user: SessionUser;
}

const storeToken = (token: string | null): void => {
  if (typeof window === 'undefined') return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  }
};

const readTokenHeader = (headers: Headers): string => {
  const token = headers.get('set-auth-token');
  if (!token) {
    throw new Error('Sign in failed: no session token received');
  }
  return token;
};

export const authService = {
  async login(email: string, password: string): Promise<SessionUser> {
    const { data, headers } = await api.postWithHeaders<AuthResult>(
      '/api/auth/sign-in/email',
      { email, password }
    );
    storeToken(readTokenHeader(headers));
    return data.user;
  },

  async register(
    email: string,
    password: string,
    name: string
  ): Promise<SessionUser> {
    const { data, headers } = await api.postWithHeaders<AuthResult>(
      '/api/auth/sign-up/email',
      { email, password, name }
    );
    storeToken(readTokenHeader(headers));
    return data.user;
  },

  async getMe(): Promise<SessionUser> {
    const token = this.getToken();
    if (!token) {
      throw new Error('No token found');
    }

    const session = await api.get<SessionResponse | null>(
      '/api/auth/get-session',
      token
    );
    if (!session?.user) {
      this.clearToken();
      throw new Error('Unauthorized: session expired');
    }
    return session.user;
  },

  async listUsers(): Promise<SessionUser[]> {
    const token = this.getToken();
    if (!token) {
      throw new Error('No token found');
    }

    const result = await api.get<{ users: SessionUser[] }>(
      '/api/auth/admin/list-users?limit=500&sortBy=createdAt&sortDirection=desc',
      token
    );
    return result.users;
  },

  async setUserRoles(userId: string, roles: string[]): Promise<SessionUser> {
    const token = this.getToken();
    if (!token) {
      throw new Error('No token found');
    }

    const result = await api.post<{ user: SessionUser }>(
      '/api/auth/admin/set-role',
      { userId, role: roles },
      token
    );
    return result.user;
  },

  async logout(): Promise<void> {
    const token = this.getToken();
    this.clearToken();
    if (token) {
      // Best effort: revoke the server session; local sign-out already done.
      await api.post('/api/auth/sign-out', {}, token).catch(() => undefined);
    }
  },

  clearToken(): void {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY);
    }
  },

  getToken(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(TOKEN_KEY);
    }
    return null;
  },

  isAuthenticated(): boolean {
    return !!this.getToken();
  },
};

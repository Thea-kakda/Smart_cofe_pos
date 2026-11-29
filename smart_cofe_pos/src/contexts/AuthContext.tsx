import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PermissionCode, RoleCode, User } from '../types/auth';
import { authApi } from '../lib/api/api-client';
import { ApiError, BackendGapError, setUnauthenticatedHandler } from '../lib/api/http';
import { BackendAccessContext, BackendBranchAccess } from '../lib/api/backend-types';
import { toStaffUser } from '../lib/api/adapters';
import { can, hasRole } from '../lib/permissions/can';
import { SupportedLocale } from '../types/locale';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** Last login failure message, shown by the login screen. */
  authError: string | null;
  /**
   * True when the last session attempt failed on NETWORK, not on credentials.
   * The login screen shows "backend unreachable + retry" instead of implying
   * the user's session or password is invalid.
   */
  backendOffline: boolean;
  /** Manual retry after a backend outage (single silent refresh again). */
  retryRestore: () => void;
  /** Raw backend access context (authoritative; drives StoreContext). */
  permissions: string[];
  roles: string[];
  globalAccess: boolean;
  accessibleBranches: BackendBranchAccess[];
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshAccessContext: () => Promise<void>;
  can: (permission: PermissionCode) => boolean;
  hasRole: (roles: RoleCode | RoleCode[]) => boolean;
  updateLocalePreference: (locale: SupportedLocale) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [accessContext, setAccessContext] = useState<BackendAccessContext | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const mountedRef = useRef(true);

  const user = useMemo(() => (accessContext ? toStaffUser(accessContext) : null), [accessContext]);

  const loadAccessContext = useCallback(async (): Promise<BackendAccessContext | null> => {
    try {
      const res = await authApi.getAccessContext();
      if (!mountedRef.current) return null;
      setAccessContext(res.data);
      return res.data;
    } catch (err) {
      if ((err instanceof ApiError && err.isUnauthorized) || (err as { status?: number })?.status === 401) {
        if (mountedRef.current) setAccessContext(null);
        return null;
      }
      throw err;
    }
  }, []);

  /** Restore the session from the httpOnly refresh cookie, then hydrate access context. */
  const restoreSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const session = await authApi.restore();
      if (mountedRef.current) setBackendOffline(false);
      if (session) {
        await loadAccessContext();
      } else if (mountedRef.current) {
        setAccessContext(null);
      }
    } catch (err) {
      // Network failure != invalid credentials. Keep the (unknown) session as
      // unauthenticated but tell the UI the backend is unreachable, so the
      // login screen offers a retry instead of a bogus "session expired".
      if (err instanceof ApiError && err.isNetworkError) {
        if (mountedRef.current) setBackendOffline(true);
      } else if (mountedRef.current) {
        setAccessContext(null);
      }
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, [loadAccessContext]);

  useEffect(() => {
    mountedRef.current = true;
    // Expired-and-unrefreshable sessions reported by the HTTP layer land here.
    setUnauthenticatedHandler(() => {
      if (mountedRef.current) setAccessContext(null);
    });
    void restoreSession();
    return () => {
      mountedRef.current = false;
      setUnauthenticatedHandler(null);
    };
  }, [restoreSession]);

  const login = useCallback(
    async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
      setAuthError(null);
      if (!email || !password) {
        const msg = 'Email and password are required.';
        setAuthError(msg);
        return { success: false, error: msg };
      }
      setIsLoading(true);
      try {
        await authApi.login(email, password);
        if (mountedRef.current) setBackendOffline(false);
        await loadAccessContext();
        return { success: true };
      } catch (err) {
        const error =
          err instanceof ApiError && err.isNetworkError
            ? 'Backend unreachable — start the API server and retry.'
            : err instanceof ApiError
              ? err.message
              : 'Login failed. Please try again.';
        if (mountedRef.current) {
          setAuthError(error);
          setAccessContext(null);
          if (err instanceof ApiError && err.isNetworkError) setBackendOffline(true);
        }
        return { success: false, error };
      } finally {
        if (mountedRef.current) setIsLoading(false);
      }
    },
    [loadAccessContext],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } catch {
      // The token is already cleared locally; a failed server logout must not
      // trap the user in a signed-in UI state.
    }
    setAccessContext(null);
    setAuthError(null);
  }, []);

  const refreshAccessContext = useCallback(async (): Promise<void> => {
    await loadAccessContext();
  }, [loadAccessContext]);

  /** Manual recovery from a backend outage: one silent refresh, no loops. */
  const retryRestore = useCallback((): void => {
    setAuthError(null);
    void restoreSession();
  }, [restoreSession]);

  const checkPermission = useCallback(
    (permission: PermissionCode): boolean => can(user, permission),
    [user],
  );

  const checkRole = useCallback(
    (roles: RoleCode | RoleCode[]): boolean => hasRole(user, roles),
    [user],
  );

  const updateLocalePreference = useCallback(async (locale: SupportedLocale): Promise<void> => {
    // Switch the UI immediately, then persist server-side via PUT /users/me.
    // The backend accepts only the server-persistable locales (en/en-US, km/km-KH);
    // for others the api layer raises BackendGapError and the preference stays a
    // session-level setting — the UI never pretends a non-persistable locale stuck.
    setAccessContext((prev) =>
      prev ? { ...prev, preferredLanguage: locale.split('-')[0] ?? 'en' } : prev,
    );
    try {
      await authApi.updatePreferredLocale(locale);
    } catch (err) {
      if (!(err instanceof BackendGapError)) throw err;
    }
  }, []);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      isAuthenticated: !!accessContext,
      isLoading,
      authError,
      backendOffline,
      retryRestore,
      permissions: accessContext?.permissions ?? [],
      roles: accessContext?.roles ?? [],
      globalAccess: accessContext?.globalAccess ?? false,
      accessibleBranches: accessContext?.accessibleBranches ?? [],
      login,
      logout,
      refreshAccessContext,
      can: checkPermission,
      hasRole: checkRole,
      updateLocalePreference,
    }),
    [user, accessContext, isLoading, authError, backendOffline, retryRestore, login, logout, refreshAccessContext, checkPermission, checkRole, updateLocalePreference],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

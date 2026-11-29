import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Store } from '../types/store';
import { branchToStore } from '../lib/api/adapters';
import { useAuth } from './AuthContext';

interface StoreContextType {
  activeStore: Store;
  stores: Store[];
  isLoading: boolean;
  /**
   * Session-scoped branch selection. The backend has no "active store" write
   * endpoint; every request re-validates the chosen storeId against the user's
   * access (store authorization on the server), so this is UI state only and is
   * never persisted to localStorage.
   */
  switchStore: (storeId: string) => Promise<Store>;
  isMultiStoreUser: boolean;
}

const StoreContext = createContext<StoreContextType | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accessibleBranches, globalAccess, isLoading: authLoading } = useAuth();
  const [activeStore, setActiveStoreState] = useState<Store | null>(null);

  // The cashier's reachable branches come exclusively from the server
  // (GET /users/me/access-context). No hard-coded store list, no fallback mock.
  const stores = useMemo(
    () => accessibleBranches.filter((b) => b.active).map(branchToStore),
    [accessibleBranches],
  );

  useEffect(() => {
    if (stores.length === 0) {
      setActiveStoreState(null);
      return;
    }
    setActiveStoreState((prev) => {
      const stillValid = prev ? stores.find((s) => s.id === prev.id) : null;
      return stillValid ?? stores[0];
    });
  }, [stores]);

  const isMultiStoreUser = stores.length > 1 || globalAccess;

  const switchStore = useCallback(async (storeId: string): Promise<Store> => {
    const next = stores.find((s) => s.id === storeId);
    if (!next) {
      // Reject selections outside the server-provided branch list.
      throw new Error(`Branch ${storeId} is not in this user's accessible branches.`);
    }
    setActiveStoreState(next);
    return next;
  }, [stores]);

  if (authLoading) {
    return null;
  }

  if (!activeStore) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center space-y-2">
          <p className="text-lg font-semibold">No accessible branch</p>
          <p className="text-sm text-muted-foreground">
            This staff account is not assigned to any active branch. Ask an administrator to grant
            branch access, then sign in again.
          </p>
        </div>
      </div>
    );
  }

  return (
    <StoreContext.Provider
      value={{
        activeStore,
        stores,
        isLoading: false,
        switchStore,
        isMultiStoreUser,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore(): StoreContextType {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return ctx;
}

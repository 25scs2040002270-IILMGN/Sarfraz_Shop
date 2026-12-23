import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { OwnerUser, PublicShopInfo } from '../types';

interface AuthContextValue {
  user: OwnerUser | null;
  shopInfo: PublicShopInfo;
  isLoading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshShopInfo: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const defaultShopInfo: PublicShopInfo = {
  shopName: 'SARFRAZ Tyres Resole and Repair Shop',
  shopAddress: 'Sir Sayyad Colony, Ramgarh, Jharkhand, India.',
  logoDataUrl: '/shop-logo.png',
  isGstRegistered: false,
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<OwnerUser | null>(null);
  const [shopInfo, setShopInfo] = useState<PublicShopInfo>(defaultShopInfo);
  const [isLoading, setIsLoading] = useState(true);

  const refreshShopInfo = useCallback(async () => {
    try {
      const info = await apiRequest<PublicShopInfo>('/settings/public');
      setShopInfo(info);
    } catch {
      // Fallback to default shop branding
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    await refreshShopInfo();
    try {
      const res = await apiRequest<{ user: OwnerUser }>('/auth/me');
      setUser(res.user);
    } catch {
      setUser(null);
    }
  }, [refreshShopInfo]);

  useEffect(() => {
    let active = true;
    async function init() {
      await refreshShopInfo();
      try {
        const res = await apiRequest<{ user: OwnerUser }>('/auth/me');
        if (active) setUser(res.user);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [refreshShopInfo]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await apiRequest<{ user: OwnerUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setUser(res.user);
    await refreshShopInfo();
  }, [refreshShopInfo]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        shopInfo,
        isLoading,
        login,
        logout,
        refreshShopInfo,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  type AppRole,
  canWrite,
  getSupabaseBrowser,
  getVerifiedUser,
  isAdminRole,
  signOutUser,
  userDisplayName,
  userLoginId,
  userRole,
} from "@/lib/auth";
import { clearApiCache } from "@/lib/api";

type AuthContextValue = {
  user: User | null;
  role: AppRole;
  loginId: string;
  displayName: string;
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  canEdit: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const verified = await getVerifiedUser();
      setUser(verified);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowser();

    getVerifiedUser()
      .then((verified) => {
        if (active) {
          setUser(verified);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setLoading(false);
        }
      });

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED" || event === "TOKEN_REFRESHED") {
        clearApiCache();
      }
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    clearApiCache();
    await signOutUser();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const role = userRole(user);
    return {
      user,
      role,
      loginId: userLoginId(user),
      displayName: userDisplayName(user),
      loading,
      isAuthenticated: Boolean(user && role),
      isAdmin: isAdminRole(role),
      canEdit: canWrite(role),
      refresh,
      signOut,
    };
  }, [user, loading, refresh, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return ctx;
}

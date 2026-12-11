import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase.ts';
import type { CustomerAddress, DbUser, NotificationRecord } from '../types/taqvion.ts';

interface RealtimeMessage {
  type: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  dbUser: DbUser | null;
  addresses: CustomerAddress[];
  favoriteRestaurantIds: number[];
  notifications: NotificationRecord[];
  loading: boolean;
  lastRealtimeEvent: RealtimeMessage | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  subscribeChannel: (channel: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [dbUser, setDbUser] = useState<DbUser | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [favoriteRestaurantIds, setFavoriteRestaurantIds] = useState<number[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRealtimeEvent, setLastRealtimeEvent] = useState<RealtimeMessage | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const fetchDbProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return;
      const data = (await res.json()) as {
        user: DbUser;
        addresses: CustomerAddress[];
        favoriteRestaurantIds: number[];
        notifications: NotificationRecord[];
      };
      setDbUser(data.user);
      setAddresses(data.addresses);
      setFavoriteRestaurantIds(data.favoriteRestaurantIds);
      setNotifications(data.notifications);
    } catch {
      // ignore if user signed out mid-flight
    }
  }, []);

  const connectWebSocket = useCallback(async (user: FirebaseUser) => {
    try {
      if (wsRef.current) {
        wsRef.current.close();
      }
      const token = await user.getIdToken();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as RealtimeMessage;
          setLastRealtimeEvent(parsed);
          if (parsed.type === 'notification:new' || parsed.type === 'order:updated') {
            void fetchDbProfile();
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore socket setup failures when offline
    }
  }, [fetchDbProfile]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await fetchDbProfile();
        await connectWebSocket(user);
      } else {
        setDbUser(null);
        setAddresses([]);
        setFavoriteRestaurantIds([]);
        setNotifications([]);
        if (wsRef.current) {
          wsRef.current.close();
          wsRef.current = null;
        }
      }
      setLoading(false);
    });

    return () => {
      unsub();
      if (wsRef.current) wsRef.current.close();
    };
  }, [connectWebSocket, fetchDbProfile]);

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const logout = useCallback(async () => {
    await logOut();
    setDbUser(null);
    setAddresses([]);
    setFavoriteRestaurantIds([]);
    setNotifications([]);
  }, []);

  const subscribeChannel = useCallback((channel: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'subscribe', channel }));
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        dbUser,
        addresses,
        favoriteRestaurantIds,
        notifications,
        loading,
        lastRealtimeEvent,
        loginWithGoogle,
        logout,
        refreshUser: fetchDbProfile,
        subscribeChannel,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

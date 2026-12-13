import React, { useCallback, useContext, createContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  authFetch,
  logOut,
  sendResetPasswordEmail,
  signInEmailPassword,
  signInWithGoogle,
  signUpEmailPassword,
} from '../lib/firebase.ts';
import { triggerBrowserNotification } from '../lib/liveAlerts.ts';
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
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signupWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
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
  const [authModalOpen, setAuthModalOpen] = useState(false);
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
          if (parsed.type === 'order:created') {
            const ordNum = String(parsed.payload?.orderNumber ?? 'New Order');
            triggerBrowserNotification('TAQVION Order Confirmed', `${ordNum} is now live.`);
            void fetchDbProfile();
          } else if (parsed.type === 'order:updated') {
            const status = String(parsed.payload?.status ?? 'updated').replaceAll('_', ' ');
            triggerBrowserNotification('TAQVION Order Update', `Order status: ${status}`);
            void fetchDbProfile();
          } else if (parsed.type === 'partner:assigned') {
            const partnerName = String(parsed.payload?.partnerName ?? 'A rider');
            triggerBrowserNotification(
              'Delivery Partner Assigned',
              `${partnerName} is heading to pick up your order.`,
            );
            void fetchDbProfile();
          } else if (parsed.type === 'notification:new') {
            const title = String(parsed.payload?.title ?? 'TAQVION Alert');
            triggerBrowserNotification(title, 'Check your TAQVION account for live details.');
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
        setAuthModalOpen(false);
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

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
    await fetchDbProfile();
  }, [fetchDbProfile]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInEmailPassword(email, password);
    await fetchDbProfile();
  }, [fetchDbProfile]);

  const signupWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      await signUpEmailPassword(fullName, email, password);
      await fetchDbProfile();
    },
    [fetchDbProfile],
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendResetPasswordEmail(email);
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
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        loginWithGoogle,
        loginWithEmail,
        signupWithEmail,
        resetPassword,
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

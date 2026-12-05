import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';
import { getSupabaseClient } from '../lib/supabase';
import { db } from '../lib/db';
import { hashPassword, constantTimeEqual, sanitizeText } from '../utils/sanitize';
import { ROLE_PERMISSION_PRESETS } from './useStaffStore';
import type { RolePermissions, UserRole } from '../types';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  roleLabel?: string;
  permissions?: RolePermissions;
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  login: (emailInput: string, passwordInput: string, rememberDevice?: boolean) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
}

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;
const RL_STORAGE_KEY = 'webrajya_login_rl';
const DEVICE_ACTIVE_USER_KEY = 'webrajya_device_active_user';
const REMEMBER_DEVICE_KEY = 'webrajya_remember_device';
// SHA-256('webrajya_pos_v1:7410852')
const DEFAULT_ADMIN_HASH = '0c97ca9ae7626bacd5c02bf1b64715c1f8f5018828fc3ff7c2186cc4a3848283';

export interface DeviceActiveUserLock {
  userId: string;
  name: string;
  email: string;
  loggedInAt: string;
  heartbeatAt: string;
  persistent: boolean;
}

export function getDeviceActiveUser(): DeviceActiveUserLock | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DEVICE_ACTIVE_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceActiveUserLock;
    if (!parsed?.userId) return null;
    // Expire non-persistent (session-only) locks if no tab has heartbeated in 2 minutes
    if (!parsed.persistent && parsed.heartbeatAt) {
      const ageMs = Date.now() - new Date(parsed.heartbeatAt).getTime();
      if (ageMs > 2 * 60 * 1000) {
        localStorage.removeItem(DEVICE_ACTIVE_USER_KEY);
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setDeviceActiveUser(user: User, persistent: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const nowIso = new Date().toISOString();
    const lock: DeviceActiveUserLock = {
      userId: user.id,
      name: user.name,
      email: user.email,
      loggedInAt: nowIso,
      heartbeatAt: nowIso,
      persistent
    };
    localStorage.setItem(DEVICE_ACTIVE_USER_KEY, JSON.stringify(lock));
  } catch {}
}

export function touchDeviceActiveUserHeartbeat(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(DEVICE_ACTIVE_USER_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as DeviceActiveUserLock;
    parsed.heartbeatAt = new Date().toISOString();
    localStorage.setItem(DEVICE_ACTIVE_USER_KEY, JSON.stringify(parsed));
  } catch {}
}

export function clearDeviceActiveUser(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(DEVICE_ACTIVE_USER_KEY);
  } catch {}
}

function isSameUserAsLock(lock: DeviceActiveUserLock, candidateInput: string, candidateId?: string): boolean {
  if (candidateId && lock.userId === candidateId) return true;
  const normalized = candidateInput.trim().toLowerCase();
  if (!normalized) return false;
  if (lock.name.trim().toLowerCase() === normalized) return true;
  if (lock.email.trim().toLowerCase() === normalized) return true;
  if (normalized === 'admin' && lock.userId === 'usr_admin_1') return true;
  return false;
}

function getRateLimitState(): { count: number; lockedUntil: number } {
  if (typeof window === 'undefined') return { count: 0, lockedUntil: 0 };
  try {
    const raw = sessionStorage.getItem(RL_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { count: 0, lockedUntil: 0 };
}

function setRateLimitState(state: { count: number; lockedUntil: number }) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(RL_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

/**
 * Detects if the current client is running in a mobile app, installed PWA,
 * mobile browser (Android/iOS), or touch device.
 */
export const isMobileAppVersion = (): boolean => {
  if (typeof window === 'undefined') return false;

  // 1. Standalone PWA / installed mobile home screen app mode
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true ||
    (typeof document !== 'undefined' && document.referrer.includes('android-app://'));
  if (isStandalone) return true;

  // 2. Mobile / Tablet User Agent detection
  const ua = (navigator.userAgent || navigator.vendor || (window as any).opera || '').toLowerCase();
  const isMobileUA = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile|tablet/i.test(ua);
  if (isMobileUA) return true;

  // 3. Touch device with responsive mobile/tablet viewport width (<= 1024px)
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch && window.innerWidth <= 1024) return true;

  return false;
};

/**
 * Intelligent Auth Storage:
 * - On Mobile App / Mobile Devices: ALWAYS persists in localStorage so the user only logs in ONCE.
 * - On Desktop: Persists in localStorage if 'webrajya_remember_device' is set, or sessionStorage for temporary counter usage.
 */
const authStorageAdapter: StateStorage = {
  getItem: (name: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(name) || sessionStorage.getItem(name);
    } catch {
      return sessionStorage.getItem(name);
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === 'undefined') return;
    try {
      const remember = isMobileAppVersion() || localStorage.getItem(REMEMBER_DEVICE_KEY) === 'true';
      if (remember) {
        localStorage.setItem(name, value);
        sessionStorage.removeItem(name);
      } else {
        sessionStorage.setItem(name, value);
        localStorage.removeItem(name);
      }
    } catch {
      sessionStorage.setItem(name, value);
    }
  },
  removeItem: (name: string): void => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.removeItem(name);
      localStorage.removeItem(name);
    } catch (_) {}
  }
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      user: null,

      login: async (emailInput: string, passwordInput: string, rememberDevice: boolean = true) => {
        const email = sanitizeText(emailInput, 120).toLowerCase();
        const password = String(passwordInput ?? '').trim();
        const shouldPersist = isMobileAppVersion() || Boolean(rememberDevice);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(REMEMBER_DEVICE_KEY, shouldPersist ? 'true' : 'false');
          } catch {}
        }

        // Single-user-per-device lock: block login if another user is already logged in on this PC/Mobile
        const existingDeviceLock = getDeviceActiveUser();
        if (existingDeviceLock && !isSameUserAsLock(existingDeviceLock, email)) {
          return {
            success: false,
            message: `${existingDeviceLock.name} is already logged in on this device. Please log out first before another user can log in.`
          };
        }

        // Rate-limiting check (brute-force protection)
        const rl = getRateLimitState();
        const now = Date.now();
        if (rl.lockedUntil > now) {
          const secs = Math.ceil((rl.lockedUntil - now) / 1000);
          return {
            success: false,
            message: `Too many failed login attempts. Please wait ${secs}s before trying again.`
          };
        }

        // 1. Check custom Staff / Role users in Supabase staff_users table
        const client = getSupabaseClient();
        if (client) {
          try {
            const { data: staffRow } = await client
              .from('staff_users')
              .select('id, name, email, password_hash, role, role_label, permissions, is_active')
              .or(`name.ilike.${email},email.ilike.${email}`)
              .limit(1)
              .maybeSingle();

            if (staffRow) {
              if (staffRow.is_active === false) {
                return {
                  success: false,
                  message: 'This staff account is deactivated. Contact your Administrator.'
                };
              }
              const computedStaffHash = await hashPassword(password);
              if (constantTimeEqual(computedStaffHash.toLowerCase(), String(staffRow.password_hash || '').toLowerCase())) {
                setRateLimitState({ count: 0, lockedUntil: 0 });
                const staffRole = (['admin', 'manager', 'salesperson', 'cashier'].includes(staffRow.role)
                  ? staffRow.role
                  : 'salesperson') as UserRole;
                const staffUser: User = {
                  id: staffRow.id,
                  email: staffRow.email || staffRow.name,
                  name: sanitizeText(staffRow.name || 'Staff User', 80),
                  role: staffRole,
                  roleLabel: staffRow.role_label || undefined,
                  permissions: {
                    ...ROLE_PERMISSION_PRESETS[staffRole],
                    ...(staffRow.permissions || {})
                  }
                };
                if (existingDeviceLock && !isSameUserAsLock(existingDeviceLock, email, staffUser.id)) {
                  return {
                    success: false,
                    message: `${existingDeviceLock.name} is already logged in on this device. Please log out first before another user can log in.`
                  };
                }
                setDeviceActiveUser(staffUser, shouldPersist);
                set({ isAuthenticated: true, user: staffUser });
                return { success: true };
              }
              // Password mismatch for known staff user
              const nextCount = rl.count + 1;
              setRateLimitState({
                count: nextCount >= MAX_LOGIN_ATTEMPTS ? 0 : nextCount,
                lockedUntil: nextCount >= MAX_LOGIN_ATTEMPTS ? now + LOCKOUT_MS : 0
              });
              return {
                success: false,
                message: 'Invalid name or PIN.'
              };
            }
          } catch {
            // Fall through if staff_users table is not yet created
          }

          // 2. Try Supabase Auth
          try {
            const { data, error } = await client.auth.signInWithPassword({ email, password });
            if (!error && data?.user) {
              setRateLimitState({ count: 0, lockedUntil: 0 });
              const appRole = (data.user.app_metadata?.role === 'cashier' ? 'cashier' : 'admin') as UserRole;
              const user: User = {
                id: data.user.id,
                email: data.user.email || email,
                name: sanitizeText(data.user.user_metadata?.name || 'Store User', 80),
                role: appRole,
                permissions: ROLE_PERMISSION_PRESETS[appRole]
              };
              if (existingDeviceLock && !isSameUserAsLock(existingDeviceLock, email, user.id)) {
                return {
                  success: false,
                  message: `${existingDeviceLock.name} is already logged in on this device. Please log out first before another user can log in.`
                };
              }
              setDeviceActiveUser(user, shouldPersist);
              set({ isAuthenticated: true, user });
              return { success: true };
            }
          } catch {
            // Fall through to hashed local verification if Supabase Auth user not provisioned
          }
        }

        // 3. Hashed local verification (no plaintext passwords in bundle)
        const expectedEmail = (
          (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_EMAIL) ||
          'admin@gmail.com'
        ).toLowerCase().trim();
        const expectedHash = (
          (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_PASSWORD_HASH) ||
          DEFAULT_ADMIN_HASH
        ).toLowerCase().trim();

        const computedHash = await hashPassword(password);
        let configuredAdminPasswordHash = '';
        if (client && (email === expectedEmail || email === 'admin')) {
          try {
            const { data: settingsRow } = await client
              .from('store_settings')
              .select('billing_settings')
              .limit(1)
              .maybeSingle();
            configuredAdminPasswordHash = String(settingsRow?.billing_settings?.adminPasswordHash || '').toLowerCase().trim();
          } catch {}
        }
        if (!configuredAdminPasswordHash && (email === expectedEmail || email === 'admin')) {
          try {
            const localRec = await db.keyValueSettings.get('billingSettings');
            configuredAdminPasswordHash = String(localRec?.value?.adminPasswordHash || '').toLowerCase().trim();
          } catch {}
        }

        const activeAdminHash = configuredAdminPasswordHash || expectedHash;
        const isAdminPasswordValid = constantTimeEqual(computedHash, activeAdminHash);

        if ((email === expectedEmail || email === 'admin') && isAdminPasswordValid) {
          setRateLimitState({ count: 0, lockedUntil: 0 });
          const user: User = {
            id: 'usr_admin_1',
            email: expectedEmail,
            name: 'WebRajya Administrator',
            role: 'admin',
            permissions: ROLE_PERMISSION_PRESETS.admin
          };
          if (existingDeviceLock && !isSameUserAsLock(existingDeviceLock, email, user.id)) {
            return {
              success: false,
              message: `${existingDeviceLock.name} is already logged in on this device. Please log out first before another user can log in.`
            };
          }
          setDeviceActiveUser(user, shouldPersist);
          set({ isAuthenticated: true, user });
          return { success: true };
        }

        const nextCount = rl.count + 1;
        setRateLimitState({
          count: nextCount >= MAX_LOGIN_ATTEMPTS ? 0 : nextCount,
          lockedUntil: nextCount >= MAX_LOGIN_ATTEMPTS ? now + LOCKOUT_MS : 0
        });

        return {
          success: false,
          message:
            nextCount >= MAX_LOGIN_ATTEMPTS
              ? 'Too many failed attempts. Login locked for 60 seconds.'
              : 'Invalid staff name or PIN.'
        };
      },

      logout: () => {
        getSupabaseClient()?.auth.signOut().catch(() => {});
        clearDeviceActiveUser();
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.removeItem('webrajya_auth_session');
            localStorage.removeItem('webrajya_auth_session');
          } catch (_) {}
        }
        set({ isAuthenticated: false, user: null });
      }
    }),
    {
      name: 'webrajya_auth_session',
      storage: createJSONStorage(() => authStorageAdapter)
    }
  )
);

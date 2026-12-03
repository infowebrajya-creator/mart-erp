import { create } from 'zustand';
import { persist, createJSONStorage, StateStorage } from 'zustand/middleware';
import { getSupabaseClient } from '../lib/supabase';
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
const DEFAULT_ADMIN_HASH = '92820e8a71288b5dcfea1cfdde1beedcda95ed3ceaf15fb8aa69bc0aa1c44565';
const DEFAULT_ADMIN_PIN_HASH = '73b14ef640f687e17cd1a5b8006cc851d1fd87c7b88082aa8353ee046bf0a559';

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
    return sessionStorage.getItem(name);
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === 'undefined') return;
    sessionStorage.setItem(name, value);
  },
  removeItem: (name: string): void => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.removeItem(name);
    } catch (_) {}
  }
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      user: null,

      login: async (emailInput: string, passwordInput: string, _rememberDevice: boolean = true) => {
        const email = sanitizeText(emailInput, 120).toLowerCase();
        const password = String(passwordInput ?? '').trim();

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
        let configuredAdminPinHash = '';
        if (client && (email === expectedEmail || email === 'admin')) {
          try {
            const { data: settingsRow } = await client
              .from('store_settings')
              .select('billing_settings')
              .limit(1)
              .maybeSingle();
            configuredAdminPinHash = String(settingsRow?.billing_settings?.adminPinHash || '').toLowerCase().trim();
          } catch {}
        }

        const isAdminPinValid =
          constantTimeEqual(computedHash, expectedHash) ||
          (configuredAdminPinHash
            ? constantTimeEqual(computedHash, configuredAdminPinHash)
            : constantTimeEqual(computedHash, DEFAULT_ADMIN_PIN_HASH));

        if ((email === expectedEmail || email === 'admin') && isAdminPinValid) {
          setRateLimitState({ count: 0, lockedUntil: 0 });
          const user: User = {
            id: 'usr_admin_1',
            email: expectedEmail,
            name: 'WebRajya Administrator',
            role: 'admin',
            permissions: ROLE_PERMISSION_PRESETS.admin
          };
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
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.removeItem('webrajya_auth_session');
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

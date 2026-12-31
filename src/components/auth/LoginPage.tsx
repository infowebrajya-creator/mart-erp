import React, { useState, useEffect, useCallback } from 'react';
import { 
  KeyRound, User as UserIcon, Eye, EyeOff, LogIn, Globe, Package, 
  Receipt, ShoppingBag, ShieldCheck, Headphones, AlertCircle, ArrowRight, Download, Monitor, Camera, Store, CheckCircle2
} from 'lucide-react';
import { useAuthStore, isMobileAppVersion } from '../../store/useAuthStore';
import { getDeviceLabel, setDeviceLabel, updateRealtimePresence } from '../../lib/realtimeSync';
import { type DesktopPlatformTarget } from '../../utils/constants';
import { DesktopDownloadGateModal } from '../common/DesktopDownloadGateModal';

interface LoginPageProps {
  onOpenSupport?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onOpenSupport }) => {
  const { login } = useAuthStore();
  const isMobile = isMobileAppVersion();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [deviceName, setDeviceName] = useState(() => getDeviceLabel());
  const [cameraPermStatus, setCameraPermStatus] = useState<'unknown' | 'granted' | 'denied' | 'https_required'>('unknown');
  const [showPermHelp, setShowPermHelp] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pendingDownload, setPendingDownload] = useState<DesktopPlatformTarget | null>(null);

  const checkCameraPermission = useCallback(async () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setCameraPermStatus('https_required');
      return 'https_required' as const;
    }
    try {
      if (navigator.permissions?.query) {
        const res = await navigator.permissions.query({ name: 'camera' as PermissionName });
        const nextStatus = res.state === 'granted' ? 'granted' : res.state === 'denied' ? 'denied' : 'unknown';
        setCameraPermStatus(nextStatus);
        if (nextStatus === 'granted') {
          setShowPermHelp(false);
        }
        return nextStatus;
      }
    } catch {
      // Safari / browsers without camera PermissionName support
    }
    return cameraPermStatus;
  }, [cameraPermStatus]);

  useEffect(() => {
    let permResult: PermissionStatus | null = null;
    let cancelled = false;

    const initCheck = async () => {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setCameraPermStatus('https_required');
        return;
      }
      try {
        if (navigator.permissions?.query) {
          permResult = await navigator.permissions.query({ name: 'camera' as PermissionName });
          if (cancelled) return;
          const applyState = () => {
            if (!permResult) return;
            const next = permResult.state === 'granted' ? 'granted' : permResult.state === 'denied' ? 'denied' : 'unknown';
            setCameraPermStatus(next);
            if (next === 'granted') setShowPermHelp(false);
          };
          applyState();
          permResult.onchange = applyState;
        }
      } catch {
        // Ignore on unsupported browsers
      }
    };

    void initCheck();

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkCameraPermission();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      cancelled = true;
      if (permResult) permResult.onchange = null;
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [checkCameraPermission]);

  const handleRequestDevicePermissions = async () => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setCameraPermStatus('https_required');
      setShowPermHelp((prev) => !prev);
      return;
    }

    const current = await checkCameraPermission();
    if (current === 'denied') {
      setShowPermHelp((prev) => !prev);
      return;
    }

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        stream.getTracks().forEach((t) => t.stop());
        setCameraPermStatus('granted');
        setShowPermHelp(false);
      }
    } catch {
      setCameraPermStatus('denied');
      setShowPermHelp(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);

    try {
      setDeviceLabel(deviceName);
      const res = await login(email, password, rememberDevice);
      if (!res.success) {
        setErrorMsg(res.message || 'Invalid credentials');
      } else {
        void updateRealtimePresence();
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
    {/* DESKTOP LOGIN (>= 768px) — PRO POS 2-Column Split */}
    <div className="hidden md:flex flex-col min-h-screen bg-[#EDEFF0] text-[#171B1F] font-sans select-none">
      {/* Top Header */}
      <header className="bg-white border-b border-[#CDD2D6] px-6 min-h-[56px] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-[#1F4E8C] text-white rounded-[6px] flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[14px] font-semibold text-[#171B1F] tracking-wide uppercase leading-none">
              PRO MART
            </div>
            <div className="text-xs text-[#4C555E] mt-0.5">POS by WebRajya • Retail Billing &amp; Store ERP</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <a
            href="https://webrajya.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-[6px] bg-white border border-[#CDD2D6] hover:bg-[#EDEFF0] text-[#171B1F] text-sm font-medium transition-colors cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#4C555E]" />
            <span>webrajya.com</span>
          </a>
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <div className="flex-1 grid grid-cols-[1fr_440px] min-h-0">
        {/* Left Column: Enamel Blue Hero & Feature Grid */}
        <div className="bg-[#1F4E8C] p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block px-3 py-1 rounded-[6px] bg-white text-[#1F4E8C] text-xs font-semibold uppercase tracking-wide">
                CONNECTED BUSINESS SOFTWARE PLATFORM
              </span>
              <span className="inline-block px-3 py-1 rounded-[6px] bg-[#15803D] text-white text-xs font-semibold">
                Offline Ready
              </span>
            </div>
            <h1 className="text-[28px] leading-[34px] tracking-[-0.4px] font-semibold text-white mt-4">
              Sign In To PRO MART.
            </h1>
            <p className="text-sm text-white/85 mt-1.5">
              Zero-lag speed, offline resilience, and fast retail billing built for high-volume counters.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 max-w-2xl">
            <div className="bg-white rounded-[6px] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-[6px] bg-[#ECF0FF] text-[#1F4E8C] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#171B1F]">Retail Invoicing</div>
                <p className="text-xs text-[#4C555E] mt-1 leading-relaxed">
                  Keyboard-first counter billing with instant 80mm, A5, and A4 print output.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-[6px] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-[6px] bg-[#ECF0FF] text-[#1F4E8C] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#171B1F]">GST E-Invoicing</div>
                <p className="text-xs text-[#4C555E] mt-1 leading-relaxed">
                  Rule 46 compliant tax invoices, HSN summaries, and Simple Cash Memo modes.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-[6px] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-[6px] bg-[#ECF0FF] text-[#1F4E8C] flex items-center justify-center shrink-0">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#171B1F]">Smart Stock Control</div>
                <p className="text-xs text-[#4C555E] mt-1 leading-relaxed">
                  Real-time batch, expiry, and barcode tracking across all store counters.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-[6px] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-[6px] bg-[#ECF0FF] text-[#1F4E8C] flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#171B1F]">Retail ERP Suite</div>
                <p className="text-xs text-[#4C555E] mt-1 leading-relaxed">
                  Khata credit ledgers, staff roles, cash register sessions, and cloud backup.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-[6px] p-3.5 max-w-2xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Monitor className="w-4 h-4 text-[#1F4E8C] shrink-0" />
              <span className="text-xs text-[#4C555E]">
                Using a Counter PC? Download WebRajya for Windows (.exe) for 0-click silent printing.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingDownload('windows')}
                className="px-3.5 py-2 rounded-[6px] border border-[#CDD2D6] bg-[#ECF0FF] hover:opacity-90 text-[#1F4E8C] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Get .exe
              </button>
              <button
                type="button"
                onClick={() => setPendingDownload('mac-arm64')}
                className="px-3.5 py-2 rounded-[6px] border border-[#CDD2D6] bg-white hover:bg-[#EDEFF0] text-[#171B1F] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Get Mac .dmg
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Staff & Counter Login Panel */}
        <div className="bg-white border-l border-[#CDD2D6] p-8 flex flex-col justify-center">
          <div className="w-full max-w-sm mx-auto">
            <div className="flex items-start justify-between gap-3 mb-6">
              <div>
                <h2 className="text-lg font-semibold text-[#171B1F]">Staff &amp; Counter Login</h2>
                <p className="text-sm text-[#4C555E] mt-0.5">
                  Enter your credentials to access PRO MART POS by WebRajya
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-[6px] bg-[#E7F6EC] border border-[#15803D] text-[#15803D] text-xs font-medium whitespace-nowrap shrink-0">
                Terminal Ready
              </span>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-[6px] bg-[#FFEDEA] border border-[#C62828] text-[#C62828] text-xs font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#171B1F] mb-1.5 uppercase tracking-wide">
                  STAFF NAME
                </label>
                <div className="relative flex items-center">
                  <UserIcon className="w-4 h-4 absolute left-3 text-[#4C555E] pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value.toUpperCase())}
                    placeholder="Enter staff name"
                    className="w-full min-h-[44px] pl-9 pr-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] placeholder-[#4C555E]/70 focus:outline-none focus:border-[#1F4E8C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#171B1F] mb-1.5 uppercase tracking-wide">
                  PIN / PASSWORD
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 absolute left-3 text-[#4C555E] pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    inputMode="numeric"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter PIN / password"
                    className="w-full min-h-[44px] pl-9 pr-10 bg-white border border-[#CDD2D6] rounded-[6px] text-sm text-[#171B1F] placeholder-[#4C555E]/70 focus:outline-none focus:border-[#1F4E8C]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 text-[#4C555E] hover:text-[#171B1F] cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="p-3 bg-[#EDEFF0]/70 border border-[#CDD2D6] rounded-[6px] space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4C555E] uppercase tracking-wide mb-1">
                    THIS DEVICE / COUNTER NAME
                  </label>
                  <div className="relative">
                    <Monitor className="w-4 h-4 text-[#4C555E] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={deviceName}
                      onChange={(e) => setDeviceName(e.target.value)}
                      placeholder="e.g. Counter 1 PC / Owner Mobile"
                      className="w-full min-h-[40px] pl-9 pr-3 bg-white border border-[#CDD2D6] rounded-[6px] text-sm font-medium text-[#171B1F] focus:outline-none focus:border-[#1F4E8C]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm gap-2">
                  <span className="text-[#171B1F] font-medium flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#4C555E] shrink-0" />
                    <span>Camera Permission</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleRequestDevicePermissions}
                    className={`px-3 py-1 rounded-[6px] text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                      cameraPermStatus === 'granted'
                        ? 'bg-[#E7F6EC] text-[#15803D] border-[#15803D]'
                        : cameraPermStatus === 'denied'
                        ? 'bg-[#FFEDEA] text-[#C62828] border-[#C62828]'
                        : cameraPermStatus === 'https_required'
                        ? 'bg-[#FFEEDA] text-[#171B1F] border-[#E8A317]'
                        : 'bg-white hover:bg-[#EDEFF0] text-[#171B1F] border-[#CDD2D6]'
                    }`}
                  >
                    {cameraPermStatus === 'granted'
                      ? '✓ Allowed'
                      : cameraPermStatus === 'denied'
                      ? 'Blocked (Fix)'
                      : cameraPermStatus === 'https_required'
                      ? 'HTTPS Required'
                      : 'Allow Permissions'}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-sm text-[#171B1F]">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="w-4 h-4 rounded-[4px] border-[#CDD2D6] accent-[#1F4E8C] cursor-pointer"
                />
                <span>Keep me signed in on this computer</span>
              </label>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] bg-[#1F4E8C] hover:bg-[#163B6B] text-white rounded-[6px] font-semibold text-[15px] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <LogIn className="w-4 h-4" /> Sign In To PRO MART
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-4 border-t border-[#CDD2D6] flex items-center justify-between text-sm text-[#4C555E]">
              <span className="flex items-center gap-1.5">
                <Headphones className="w-4 h-4" /> Need Assistance?
              </span>
              <span className="font-semibold text-[#171B1F] tabular-nums">Aryan Rajput: 9630013483</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Footer Bar */}
      <footer className="bg-white border-t border-[#CDD2D6] px-6 py-3 flex items-center justify-between gap-4 text-xs text-[#4C555E] shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="font-semibold text-[#171B1F] tracking-wide">WEBRAJYA SOLUTIONS</span>
          <span className="px-2 py-0.5 rounded-[6px] bg-[#ECF0FF] border border-[#CDD2D6] text-[#1F4E8C] font-semibold">OFFICIAL</span>
          <span>© {new Date().getFullYear()} WebRajya (webrajya.com). All rights reserved.</span>
        </div>
        <div className="flex items-center gap-4 tabular-nums">
          <span>Email: infowebrajya@gmail.com</span>
          <span className="font-semibold text-[#171B1F]">Support: 9630013483 (Aryan Rajput)</span>
        </div>
      </footer>
    </div>

    {/* MOBILE LOGIN (< 768px) — Apple-style Minimal Centered Sign-In */}
    <div className="md:hidden min-h-screen flex flex-col bg-white text-[#181C23] font-sans select-none">
      {/* Apple-style Minimal Translucent Header */}
      <header className="sticky top-0 z-20 w-full bg-white/85 backdrop-blur-md border-b border-[#C1C6D6]/40">
        <div className="w-full px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 shrink-0 rounded-[8px] bg-white border border-[#C1C6D6]/50 p-0.5 flex items-center justify-center overflow-hidden">
              <img src="/logo.png" alt="PRO MART POS by WebRajya" className="w-full h-full object-contain" />
            </div>
            <span className="text-[17px] font-semibold text-[#181C23] tracking-tight truncate">
              PRO MART
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPendingDownload('windows')}
              aria-label="Download .exe"
              className="h-8 inline-flex items-center justify-center gap-1 px-2.5 rounded-full bg-[#F2F3FD] text-[#181C23] text-[12px] font-medium hover:bg-[#ECEDF7] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0059B5]" />
              <span>.exe</span>
            </button>
            <a
              href="https://webrajya.com"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open webrajya.com"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full text-[#414753] hover:bg-[#F2F3FD] hover:text-[#181C23] transition-colors"
            >
              <Globe className="w-[18px] h-[18px]" />
            </a>
          </div>
        </div>
      </header>

      {/* Authentic Apple Centered Sign-In */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-8">
        <div className="w-full max-w-sm flex flex-col items-center gap-6">
          {/* App Emblem & Title */}
          <div className="flex flex-col items-center text-center gap-1">
            <div className="w-14 h-14 rounded-[16px] bg-white border border-[#C1C6D6]/50 p-1.5 flex items-center justify-center mb-1 overflow-hidden">
              <img src="/logo.png" alt="PRO MART POS by WebRajya" className="w-full h-full object-contain" />
            </div>
            <h1 className="text-[28px] leading-[34px] tracking-[-0.5px] font-semibold text-[#181C23]">
              Sign in to PRO MART
            </h1>
            <p className="text-[14px] leading-[20px] text-[#414753]">
              POS by WebRajya • Staff &amp; Counter Login
            </p>
          </div>

          {errorMsg && (
            <div className="w-full p-3 rounded-[12px] bg-[#FFDAD6] border border-[#BA1A1A]/30 text-[#93000A] text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#BA1A1A] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="w-full flex flex-col gap-4">
            {/* Joined Input Stack */}
            <div className="w-full rounded-[16px] border border-[#C1C6D6] bg-white overflow-hidden focus-within:border-[#0059B5] focus-within:ring-2 focus-within:ring-[#0059B5]/20 transition-colors">
              <label className="block border-b border-[#C1C6D6]/60">
                <span className="sr-only">Staff Name</span>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value.toUpperCase())}
                  placeholder="Staff Name"
                  className="w-full px-4 py-3.5 bg-transparent border-0 text-[#181C23] placeholder:text-[#414753] text-[16px] focus:ring-0 focus:outline-none"
                />
              </label>

              <label className="relative flex items-center">
                <span className="sr-only">PIN / Password</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  inputMode="numeric"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PIN / Password"
                  className="w-full pl-4 pr-12 py-3.5 bg-transparent border-0 text-[#181C23] placeholder:text-[#414753] text-[16px] focus:ring-0 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Show PIN or password"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 p-1 rounded-full text-[#414753] hover:text-[#181C23] cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </label>
            </div>

            {/* Apple Settings-style Inset Device & Camera Group */}
            <div className="w-full bg-[#F2F3FD] rounded-[16px] px-4 divide-y divide-[#C1C6D6]/50">
              <div className="py-3 flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#414753]">Counter</span>
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  aria-label="Counter device name"
                  className="text-right bg-transparent border-0 p-0 font-mono text-[13px] font-medium text-[#181C23] focus:ring-0 focus:outline-none min-w-0 flex-1"
                />
              </div>

              <div className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {cameraPermStatus === 'granted' ? (
                    <CheckCircle2 className="w-[17px] h-[17px] text-[#1E8E3E] shrink-0" />
                  ) : (
                    <Camera className="w-[17px] h-[17px] text-[#414753] shrink-0" />
                  )}
                  <span className="text-[13px] font-medium text-[#414753]">
                    {cameraPermStatus === 'granted' ? 'Camera Ready' : 'Camera'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleRequestDevicePermissions}
                  className={`shrink-0 inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                    cameraPermStatus === 'granted'
                      ? 'text-[#1E8E3E]'
                      : cameraPermStatus === 'denied'
                      ? 'text-[#BA1A1A] hover:bg-[#FFDAD6]/60'
                      : cameraPermStatus === 'https_required'
                      ? 'text-[#9B3F00] hover:bg-[#FFDAD6]/40'
                      : 'text-[#0059B5] hover:bg-[#0059B5]/10'
                  }`}
                >
                  {cameraPermStatus === 'granted'
                    ? 'Granted'
                    : cameraPermStatus === 'denied'
                    ? 'Blocked (Fix)'
                    : cameraPermStatus === 'https_required'
                    ? 'HTTPS'
                    : 'Allow'}
                </button>
              </div>

              {showPermHelp && (cameraPermStatus === 'denied' || cameraPermStatus === 'https_required') && (
                <div className="py-3 text-[11px] text-[#414753] space-y-1.5">
                  {cameraPermStatus === 'https_required' ? (
                    <p>
                      Live camera requires an <strong>HTTPS</strong> URL. You can still sign in and use <strong>Take Photo with Camera</strong>.
                    </p>
                  ) : (
                    <p>
                      Allow Camera in Chrome Site Settings (ⓘ icon → Permissions → Camera → Allow).
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPermHelp(false)}
                      className="px-2 py-1 text-[11px] font-medium text-[#414753]"
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      onClick={() => void checkCameraPermission()}
                      className="px-2.5 py-1 rounded-full bg-[#0059B5] text-white text-[11px] font-medium"
                    >
                      Re-check
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Centered Keep me signed in Checkbox */}
            <label className="inline-flex items-center justify-center gap-2 cursor-pointer select-none py-1">
              <input
                type="checkbox"
                checked={rememberDevice}
                onChange={(e) => setRememberDevice(e.target.checked)}
                className="w-4 h-4 rounded-[4px] border-[#C1C6D6] accent-[#0059B5] cursor-pointer"
              />
              <span className="text-[14px] text-[#181C23]">
                {isMobile ? '1-Time Login: Stay signed in on this phone' : 'Keep me signed in on this computer'}
              </span>
            </label>

            {/* Apple Pill CTA */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#0059B5] hover:bg-[#0071E3] text-white text-[15px] font-medium active:scale-[0.99] transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-[18px] h-[18px]" />
                </>
              )}
            </button>
          </form>
        </div>
      </main>

      {/* Quiet Apple-style Footer */}
      <footer className="w-full bg-[#F9F9FF] border-t border-[#C1C6D6]/40 py-4 px-4 text-center">
        <p className="text-[12px] font-medium text-[#414753]">
          PRO MART POS by WebRajya • Offline-Ready Counter ERP
        </p>
      </footer>

      <DesktopDownloadGateModal
        target={pendingDownload}
        onClose={() => setPendingDownload(null)}
      />
    </div>
    </>
  );
};

import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';
import { constantTimeEqual, hashPassword } from '../../utils/sanitize';

interface PinUnlockModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  description?: string;
  inputLabel?: string;
  maxLength?: number;
  expectedPinHash: string;
  onVerifyAsync?: (plaintext: string) => Promise<boolean>;
  onSuccess: () => void;
  onClose: () => void;
}

export const PinUnlockModal: React.FC<PinUnlockModalProps> = ({
  isOpen,
  title = 'PIN Required',
  subtitle = 'Enter your admin PIN to access this section',
  description = 'Protected by PIN Lock. Enter your 4–6 digit PIN to continue.',
  inputLabel = 'Admin PIN',
  maxLength = 8,
  expectedPinHash,
  onVerifyAsync,
  onSuccess,
  onClose
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError('');
      setIsChecking(false);
    }
  }, [isOpen]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChecking) return;

    const now = Date.now();
    if (lockedUntil > now) {
      const secs = Math.ceil((lockedUntil - now) / 1000);
      setError(`Too many wrong attempts. Try again in ${secs}s.`);
      return;
    }

    const cleanPin = pin.trim();
    if (!cleanPin) {
      setError('Please enter your PIN.');
      return;
    }

    setIsChecking(true);
    try {
      const isValid = onVerifyAsync
        ? await onVerifyAsync(cleanPin)
        : constantTimeEqual((await hashPassword(cleanPin)).toLowerCase(), expectedPinHash.toLowerCase());
      if (isValid) {
        setAttempts(0);
        setLockedUntil(0);
        setPin('');
        setError('');
        onSuccess();
      } else {
        const nextAttempts = attempts + 1;
        if (nextAttempts >= 5) {
          setAttempts(0);
          setLockedUntil(Date.now() + 30_000);
          setError('Too many wrong attempts. Locked for 30 seconds.');
        } else {
          setAttempts(nextAttempts);
          setError(`Incorrect PIN (${5 - nextAttempts} attempts left).`);
        }
        setPin('');
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidth="sm"
    >
      <form onSubmit={handleVerify} className="space-y-4 font-sans text-[#172B4D]">
        <div className="flex items-center gap-3 p-3 bg-[#F5F9FF] border border-[#BFDBFE] rounded-xl">
          <div className="w-10 h-10 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">
            {description}
          </p>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase text-[#475569] mb-1">
            {inputLabel}
          </label>
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={maxLength}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\s+/g, ''));
              if (error) setError('');
            }}
            placeholder="••••"
            className="w-full h-11 px-4 bg-white border-2 border-[#CBD5E1] rounded-xl text-center text-lg font-mono font-black tracking-[0.4em] focus:border-[#2563EB] focus:outline-none"
          />
          {error && (
            <p className="text-xs font-bold text-[#DC2626] mt-1.5">{error}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold text-[#475569] bg-slate-100 hover:bg-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isChecking}
            className="px-4 py-2 rounded-lg text-xs font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] flex items-center gap-1.5 shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            {isChecking ? 'Verifying...' : 'Unlock'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

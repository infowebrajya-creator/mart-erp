import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { clsx } from 'clsx';

export interface IosBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  detent?: 'auto' | 'medium' | 'large';
  children: React.ReactNode;
}

export const IosBottomSheet: React.FC<IosBottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  detent = 'medium',
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const detentHeight =
    detent === 'large' ? 'max-h-[92dvh] min-h-[70dvh]' : detent === 'medium' ? 'max-h-[75dvh]' : 'max-h-[85dvh]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/25"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Sheet'}
        onClick={(e) => e.stopPropagation()}
        className={clsx(
          'ios-sheet w-full bg-[#F2F2F7] rounded-t-[32px] overflow-y-auto px-4 pt-2 pb-[max(20px,env(safe-area-inset-bottom))]',
          detentHeight
        )}
      >
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-3 mb-3 px-1">
            <div className="min-w-0">
              {title && (
                <h3 className="text-[20px] leading-[25px] font-semibold text-black truncate">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-[13px] text-[rgba(60,60,67,0.68)] mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full bg-[rgba(118,118,128,0.16)] text-[rgba(60,60,67,0.8)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
};

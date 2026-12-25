import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { clsx } from 'clsx';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
  fullScreenOnMobile?: boolean;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = '2xl',
  fullScreenOnMobile = false,
  footer
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '3xl': 'max-w-3xl',
    '4xl': 'max-w-4xl',
    '5xl': 'max-w-5xl'
  };

  return (
    <div
      className={clsx(
        'fixed inset-0 z-50 flex items-center justify-center bg-[#10213F]/50 backdrop-blur-xs animate-in fade-in duration-150',
        fullScreenOnMobile ? 'p-0 sm:p-4' : 'p-2.5 sm:p-4'
      )}
    >
      <div
        className={clsx(
          'w-full bg-white border-[#E2E8F0] shadow-xl overflow-hidden flex flex-col',
          fullScreenOnMobile
            ? 'h-[100dvh] max-h-[100dvh] rounded-none border-0 sm:h-auto sm:max-h-[90vh] sm:rounded-xl sm:border'
            : 'border rounded-xl max-h-[94vh] sm:max-h-[90vh]',
          maxWidthClasses[maxWidth]
        )}
      >
        <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] sticky top-0 z-10">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#10213F] flex items-center gap-2">{title}</h3>
            {subtitle && <p className="text-[11px] sm:text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#10213F] rounded-lg hover:bg-white transition-colors border border-transparent hover:border-[#E2E8F0] cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-6 overflow-y-auto flex-1 bg-white text-[#10213F]">
          {children}
        </div>

        {footer && (
          <div className="px-4 py-3 sm:px-6 border-t border-[#E2E8F0] bg-[#F8FAFC] sticky bottom-0 z-10">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

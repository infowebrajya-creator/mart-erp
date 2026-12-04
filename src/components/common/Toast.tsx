import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { clsx } from 'clsx';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[100] flex flex-col gap-3 w-[92vw] max-w-lg pointer-events-none">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
};

const ToastItem: React.FC<{ toast: ToastMessage; onDismiss: (id: string) => void }> = ({ toast, onDismiss }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss(toast.id);
    }, 2500);
    return () => clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const icons = {
    success: <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0" />,
    error: <AlertCircle className="w-7 h-7 text-red-600 shrink-0" />,
    warning: <AlertTriangle className="w-7 h-7 text-amber-600 shrink-0" />,
    info: <Info className="w-7 h-7 text-blue-600 shrink-0" />,
  };

  const borderStyles = {
    success: 'border-2 border-emerald-500 border-l-8 border-l-emerald-600',
    error: 'border-2 border-red-500 border-l-8 border-l-red-600',
    warning: 'border-2 border-amber-500 border-l-8 border-l-amber-600',
    info: 'border-2 border-blue-500 border-l-8 border-l-blue-600',
  };

  const badgeBg = {
    success: 'bg-emerald-100',
    error: 'bg-red-100',
    warning: 'bg-amber-100',
    info: 'bg-blue-100',
  };

  return (
    <div
      className={clsx(
        'pointer-events-auto flex items-start gap-4 p-5 rounded-2xl bg-white shadow-2xl shadow-slate-900/25 transition-all transform animate-in fade-in zoom-in-95 duration-200',
        borderStyles[toast.type]
      )}
    >
      <div className={clsx('p-2 rounded-xl shrink-0', badgeBg[toast.type])}>
        {icons[toast.type]}
      </div>
      <div className="flex-1 min-w-0 pr-1">
        <h4 className="text-lg font-black text-[#0F172A] leading-snug">{toast.title}</h4>
        {toast.description && (
          <p className="text-sm font-bold text-[#334155] mt-1 leading-snug break-words">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="text-[#64748B] hover:text-[#0F172A] p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
        title="Dismiss"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );
};

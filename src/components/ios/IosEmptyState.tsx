import React from 'react';

export interface IosEmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const IosEmptyState: React.FC<IosEmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="bg-white rounded-[20px] px-6 py-10 text-center space-y-2.5">
      {icon && (
        <div className="w-12 h-12 rounded-full bg-[rgba(118,118,128,0.12)] text-[rgba(60,60,67,0.68)] flex items-center justify-center mx-auto">
          {icon}
        </div>
      )}
      <div className="text-[17px] font-semibold text-black">{title}</div>
      {description && (
        <p className="text-[15px] text-[rgba(60,60,67,0.68)] max-w-[260px] mx-auto">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onAction}
            className="min-h-[44px] px-5 rounded-full bg-[#0066CC] text-white text-[15px] font-semibold cursor-pointer active:opacity-75"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { Search, X } from 'lucide-react';
import { clsx } from 'clsx';

export interface IosSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  trailingAction?: React.ReactNode;
  className?: string;
}

export const IosSearchField: React.FC<IosSearchFieldProps> = ({
  value,
  onChange,
  placeholder = 'Search',
  trailingAction,
  className,
}) => {
  return (
    <div
      className={clsx(
        'min-h-[44px] px-3 rounded-[14px] bg-[rgba(118,118,128,0.12)] flex items-center gap-2',
        className
      )}
    >
      <Search className="w-4 h-4 text-[rgba(60,60,67,0.6)] shrink-0" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent text-[17px] text-black placeholder-[rgba(60,60,67,0.5)] focus:outline-none"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="w-7 h-7 rounded-full bg-[rgba(60,60,67,0.22)] text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      {trailingAction && <div className="shrink-0">{trailingAction}</div>}
    </div>
  );
};

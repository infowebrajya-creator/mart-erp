import React from 'react';
import { clsx } from 'clsx';

export interface IosSegmentedOption<T extends string> {
  id: T;
  label: string;
}

export interface IosSegmentedControlProps<T extends string> {
  options: IosSegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function IosSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
}: IosSegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      className={clsx(
        'w-full p-1 rounded-[12px] bg-[rgba(118,118,128,0.12)] flex items-center gap-1',
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={clsx(
              'flex-1 min-h-[36px] px-2.5 py-1.5 rounded-[9px] text-[13px] leading-tight transition-colors truncate cursor-pointer',
              active
                ? 'bg-white text-black font-semibold'
                : 'text-[rgba(60,60,67,0.78)] font-medium'
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

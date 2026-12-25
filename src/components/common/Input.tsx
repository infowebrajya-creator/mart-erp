import React from 'react';
import { clsx } from 'clsx';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  inputSize?: 'sm' | 'md';
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      leftIcon,
      rightElement,
      inputSize = 'md',
      containerClassName,
      className,
      id,
      ...props
    },
    ref
  ) => {
    const inputId = id || (label ? label.toLowerCase().replace(/[^a-z0-9]+/g, '-') : undefined);

    return (
      <div className={clsx('w-full', containerClassName)}>
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium text-[#475569] mb-1"
          >
            {label}
          </label>
        )}
        <div
          className={clsx(
            'relative flex items-center bg-white border rounded-lg transition-colors focus-within:ring-2',
            error
              ? 'border-[#DC2626] focus-within:border-[#DC2626] focus-within:ring-[#DC2626]/15'
              : 'border-[#CBD5E1] focus-within:border-[#2161E8] focus-within:ring-[#2161E8]/15',
            inputSize === 'sm' ? 'h-8' : 'h-9'
          )}
        >
          {leftIcon && (
            <span className="pl-2.5 text-[#64748B] shrink-0 inline-flex items-center">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={clsx(
              'w-full min-w-0 bg-transparent text-[13px] font-normal text-[#10213F] placeholder-[#94A3B8] focus:outline-none',
              leftIcon ? 'pl-2' : 'pl-3',
              rightElement ? 'pr-2' : 'pr-3',
              className
            )}
            {...props}
          />
          {rightElement && (
            <span className="pr-2 shrink-0 inline-flex items-center">{rightElement}</span>
          )}
        </div>
        {error ? (
          <p className="mt-1 text-[11px] font-medium text-[#DC2626]">{error}</p>
        ) : hint ? (
          <p className="mt-1 text-[11px] text-[#64748B]">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';

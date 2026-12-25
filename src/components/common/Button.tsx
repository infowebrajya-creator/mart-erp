import React from 'react';
import { clsx } from 'clsx';

export type ButtonVariant =
  | 'primary'
  | 'navy'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'success';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2161E8] hover:bg-[#174FC5] text-white border border-transparent shadow-2xs',
  navy:
    'bg-[#10213F] hover:bg-[#192F56] text-white border border-transparent shadow-2xs',
  secondary:
    'bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#10213F] border border-[#E2E8F0]',
  outline:
    'bg-white hover:bg-[#F8FAFC] text-[#10213F] border border-[#CBD5E1]',
  ghost:
    'bg-transparent hover:bg-[#F1F5F9] text-[#475569] hover:text-[#10213F] border border-transparent',
  danger:
    'bg-[#DC2626] hover:bg-[#B91C1C] text-white border border-transparent shadow-2xs',
  success:
    'bg-[#159B55] hover:bg-[#128347] text-white border border-transparent shadow-2xs',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] rounded-md gap-1',
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-xs sm:text-[13px] rounded-lg gap-1.5',
  lg: 'h-10 px-4 text-sm rounded-xl gap-2',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'outline',
      size = 'md',
      leftIcon,
      rightIcon,
      loading = false,
      fullWidth = false,
      disabled,
      type = 'button',
      className,
      children,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={clsx(
          'inline-flex items-center justify-center font-medium transition-colors whitespace-nowrap cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none',
          variantClasses[variant],
          sizeClasses[size],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      >
        {leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>}
        {children}
        {rightIcon && <span className="shrink-0 inline-flex items-center">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';

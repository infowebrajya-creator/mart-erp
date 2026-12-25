import React from 'react';
import { clsx } from 'clsx';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hoverable?: boolean;
}

const paddingClasses = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-4 sm:p-5',
};

export const Card: React.FC<CardProps> = ({
  padding = 'md',
  hoverable = false,
  className,
  children,
  ...props
}) => {
  return (
    <div
      className={clsx(
        'bg-white border border-[#E2E8F0] rounded-xl',
        hoverable && 'transition-colors hover:border-[#CBD5E1] hover:bg-[#F8FAFC]',
        paddingClasses[padding],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

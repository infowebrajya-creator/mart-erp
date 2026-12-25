import React from 'react';
import { ChevronRight } from 'lucide-react';
import { clsx } from 'clsx';

export interface IosInsetGroupProps {
  header?: string;
  footer?: string;
  children: React.ReactNode;
  className?: string;
}

export const IosInsetGroup: React.FC<IosInsetGroupProps> = ({
  header,
  footer,
  children,
  className,
}) => {
  return (
    <section className={clsx('space-y-1.5', className)}>
      {header && (
        <div className="px-4 text-[13px] font-medium text-[rgba(60,60,67,0.68)]">
          {header}
        </div>
      )}
      <div className="bg-white rounded-[20px] overflow-hidden divide-y divide-[rgba(60,60,67,0.18)]">
        {children}
      </div>
      {footer && (
        <div className="px-4 text-[13px] text-[rgba(60,60,67,0.68)] leading-snug">
          {footer}
        </div>
      )}
    </section>
  );
};

export interface IosListRowProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  destructive?: boolean;
  onClick?: () => void;
  className?: string;
}

export const IosListRow: React.FC<IosListRowProps> = ({
  title,
  subtitle,
  leading,
  trailing,
  showChevron = false,
  destructive = false,
  onClick,
  className,
}) => {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={clsx(
        'w-full min-h-[48px] px-4 py-2.5 flex items-center gap-3 text-left transition-colors',
        onClick && 'active:bg-[rgba(118,118,128,0.12)] cursor-pointer',
        className
      )}
    >
      {leading && <div className="shrink-0 flex items-center">{leading}</div>}
      <div className="flex-1 min-w-0">
        <div
          className={clsx(
            'text-[17px] leading-[22px] font-normal truncate',
            destructive ? 'text-[#D70015]' : 'text-black'
          )}
        >
          {title}
        </div>
        {subtitle && (
          <div className="text-[13px] leading-[18px] text-[rgba(60,60,67,0.68)] truncate mt-0.5">
            {subtitle}
          </div>
        )}
      </div>
      {(trailing || showChevron) && (
        <div className="shrink-0 flex items-center gap-1.5">
          {trailing}
          {showChevron && <ChevronRight className="w-4 h-4 text-[#C4C4C7]" />}
        </div>
      )}
    </Wrapper>
  );
};

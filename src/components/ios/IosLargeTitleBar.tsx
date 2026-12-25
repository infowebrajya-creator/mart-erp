import React, { useEffect, useState } from 'react';
import { clsx } from 'clsx';

export interface IosLargeTitleBarProps {
  title: string;
  subtitle?: string;
  leadingAction?: React.ReactNode;
  trailingActions?: React.ReactNode;
  children?: React.ReactNode;
  scrollThreshold?: number;
}

/**
 * Native iOS-style Large Title navigation bar for mobile (< 768px).
 * Collapses smoothly on scroll into a frosted glass top toolbar.
 */
export const IosLargeTitleBar: React.FC<IosLargeTitleBarProps> = ({
  title,
  subtitle,
  leadingAction,
  trailingActions,
  children,
  scrollThreshold = 36,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setCollapsed(window.scrollY > scrollThreshold);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [scrollThreshold]);

  return (
    <>
      {/* Sticky Frosted Top Toolbar */}
      <div
        className={clsx(
          'md:hidden sticky top-0 z-30 -mx-2 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 transition-colors',
          collapsed
            ? 'bg-[rgba(250,250,252,0.82)] backdrop-blur-xl backdrop-saturate-180 border-b border-[rgba(60,60,67,0.18)]'
            : 'bg-[#F2F2F7] border-b border-transparent'
        )}
      >
        <div className="min-h-[44px] flex items-center justify-between gap-2">
          <div className="min-w-[44px] flex items-center justify-start">
            {leadingAction}
          </div>

          <div
            className={clsx(
              'text-[17px] font-semibold text-black truncate transition-opacity duration-150',
              collapsed ? 'opacity-100' : 'opacity-0 pointer-events-none'
            )}
          >
            {title}
          </div>

          <div className="min-w-[44px] flex items-center justify-end gap-1">
            {trailingActions}
          </div>
        </div>
      </div>

      {/* Large Title Header (scrolls with content) */}
      <div className="md:hidden px-2 pt-1 pb-2">
        <h1 className="text-[34px] leading-[41px] font-bold tracking-[-0.02em] text-black">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[15px] text-[rgba(60,60,67,0.68)] mt-0.5">
            {subtitle}
          </p>
        )}
        {children && <div className="mt-3 space-y-2.5">{children}</div>}
      </div>
    </>
  );
};

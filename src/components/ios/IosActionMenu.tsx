import React from 'react';
import { clsx } from 'clsx';
import { IosBottomSheet } from './IosBottomSheet';

export interface IosActionMenuItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface IosActionMenuProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  items: IosActionMenuItem[];
}

export const IosActionMenu: React.FC<IosActionMenuProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  items,
}) => {
  return (
    <IosBottomSheet isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle} detent="auto">
      <div className="space-y-3">
        <div className="bg-white rounded-[20px] overflow-hidden divide-y divide-[rgba(60,60,67,0.18)]">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => {
                onClose();
                item.onSelect();
              }}
              className={clsx(
                'w-full min-h-[52px] px-4 py-3 flex items-center gap-3.5 text-left active:bg-[rgba(118,118,128,0.12)] disabled:opacity-40 cursor-pointer',
                item.destructive ? 'text-[#D70015]' : 'text-black'
              )}
            >
              {item.icon && (
                <span className={clsx('shrink-0', item.destructive ? 'text-[#D70015]' : 'text-[#0066CC]')}>
                  {item.icon}
                </span>
              )}
              <span className="flex-1 min-w-0">
                <span className="block text-[17px] leading-[22px] font-normal truncate">
                  {item.label}
                </span>
                {item.subtitle && (
                  <span className="block text-[13px] text-[rgba(60,60,67,0.68)] truncate mt-0.5">
                    {item.subtitle}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[52px] rounded-[20px] bg-white text-[#0066CC] text-[17px] font-semibold active:bg-[rgba(118,118,128,0.12)] cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </IosBottomSheet>
  );
};

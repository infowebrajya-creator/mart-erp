import React from 'react';
import { Bell, CheckCheck, Sparkles, Wrench, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';
import { APP_NOTIFICATIONS, type AppNotification } from '../../data/notifications';

interface NotificationBoxModalProps {
  isOpen: boolean;
  onClose: () => void;
  lastSeenId: string;
  onMarkAllRead: () => void;
}

const TYPE_STYLES: Record<AppNotification['type'], { label: string; badge: string; icon: React.ReactNode }> = {
  update: {
    label: 'Update',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: <Sparkles className="w-3.5 h-3.5 text-blue-600" />,
  },
  fix: {
    label: 'Issue Fixed',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: <Wrench className="w-3.5 h-3.5 text-emerald-600" />,
  },
  security: {
    label: 'Security',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
    icon: <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />,
  },
};

export const NotificationBoxModal: React.FC<NotificationBoxModalProps> = ({
  isOpen,
  onClose,
  lastSeenId,
  onMarkAllRead,
}) => {
  const lastSeenIdx = APP_NOTIFICATIONS.findIndex((n) => n.id === lastSeenId);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Software Updates & Resolved Issues"
      subtitle="Latest fixes, improvements, and release notes for WebRajya Invoice POS"
      maxWidth="lg"
    >
      <div className="space-y-4 font-sans text-[#172B4D]">
        <div className="flex items-center justify-between bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#475569]">
            <Bell className="w-4 h-4 text-[#2563EB]" />
            <span>Current Version: <strong className="text-[#10213F]">{APP_NOTIFICATIONS[0]?.version}</strong></span>
          </div>
          <button
            type="button"
            onClick={onMarkAllRead}
            className="px-3 py-1 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark all as read
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto space-y-3 pr-1">
          {APP_NOTIFICATIONS.map((notif, idx) => {
            const isUnread = lastSeenIdx === -1 || idx < lastSeenIdx;
            const style = TYPE_STYLES[notif.type];

            return (
              <div
                key={notif.id}
                className={`p-4 rounded-xl border transition-colors ${
                  isUnread
                    ? 'bg-[#F5F9FF] border-[#93C5FD]'
                    : 'bg-white border-[#E2E8F0]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#10213F] text-white text-[11px] font-black">
                      {notif.version}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold flex items-center gap-1 ${style.badge}`}>
                      {style.icon}
                      {style.label}
                    </span>
                    {isUnread && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase">
                        New
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-[#64748B]">{notif.date}</span>
                </div>

                <h4 className="text-sm font-black text-[#10213F] mb-2">{notif.title}</h4>

                <ul className="space-y-1.5 text-xs text-[#334155]">
                  {notif.items.map((item, itemIdx) => (
                    <li key={itemIdx} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};

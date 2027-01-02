import React from 'react';
import { PinUnlockModal } from './PinUnlockModal';
import { verifySecuritySecret } from '../../lib/securityVerify';
import {
  DEVELOPER_PASSWORD_HASH,
  triggerDesktopDownload,
  type DesktopPlatformTarget,
} from '../../utils/constants';

interface DesktopDownloadGateModalProps {
  target: DesktopPlatformTarget | null;
  onClose: () => void;
}

export const DesktopDownloadGateModal: React.FC<DesktopDownloadGateModalProps> = ({
  target,
  onClose,
}) => {
  const label =
    target === 'mac-arm64'
      ? 'Mac (Apple Silicon .dmg)'
      : target === 'mac-x64'
      ? 'Mac (Intel .dmg)'
      : 'Windows (.exe)';

  return (
    <PinUnlockModal
      isOpen={target !== null}
      title="Developer Authorization Required"
      subtitle={`Downloading PRO MART ${label} requires the developer password`}
      description="Contact the software developer to obtain the unique download password."
      inputLabel="Developer Password"
      maxLength={20}
      expectedPinHash={DEVELOPER_PASSWORD_HASH}
      onVerifyAsync={(plain) => verifySecuritySecret('developer_password', plain, DEVELOPER_PASSWORD_HASH)}
      onClose={onClose}
      onSuccess={() => {
        const selected = target;
        onClose();
        if (selected) {
          triggerDesktopDownload(selected);
        }
      }}
    />
  );
};

import React, { useEffect, useState } from 'react';
import { Truck, Trash2 } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { usePurchaseStore } from '../../store/usePurchaseStore';
import type { Supplier } from '../../types';

interface VendorModalProps {
  isOpen: boolean;
  onClose: () => void;
  vendor?: Supplier | null;
  onSaved?: (saved: Supplier) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const VendorModal: React.FC<VendorModalProps> = ({
  isOpen,
  onClose,
  vendor,
  onSaved,
  onToast,
}) => {
  const { addSupplier, updateSupplier, deleteSupplier } = usePurchaseStore();

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [balancePayable, setBalancePayable] = useState<string>('0');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (vendor) {
      setName(vendor.name || '');
      setMobile(vendor.mobile || '');
      setGstin(vendor.gstin || '');
      setAddress(vendor.address || '');
      setContactPerson(vendor.contactPerson || '');
      setEmail(vendor.email || '');
      setBalancePayable(String(vendor.balancePayable ?? 0));
      setNotes(vendor.notes || '');
    } else {
      setName('');
      setMobile('');
      setGstin('');
      setAddress('');
      setContactPerson('');
      setEmail('');
      setBalancePayable('0');
      setNotes('');
    }
  }, [isOpen, vendor]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast('error', 'Vendor Name Required', 'Please enter the vendor / distributor name.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: name.trim(),
        mobile: mobile.trim() || undefined,
        gstin: gstin.trim().toUpperCase() || undefined,
        address: address.trim() || undefined,
        contactPerson: contactPerson.trim() || undefined,
        email: email.trim() || undefined,
        notes: notes.trim() || undefined,
        balancePayable: Number(balancePayable || 0),
      };

      const saved = vendor
        ? await updateSupplier(vendor.id, payload)
        : await addSupplier(payload);

      onToast(
        'success',
        vendor ? 'Vendor Updated' : 'Vendor Added',
        `"${saved.name}" saved to vendor master.`
      );
      onSaved?.(saved);
      onClose();
    } catch (err: any) {
      onToast('error', 'Save Failed', err?.message || 'Could not save vendor details.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!vendor) return;
    if (!window.confirm(`Delete vendor "${vendor.name}"?`)) return;
    setIsSaving(true);
    try {
      await deleteSupplier(vendor.id);
      onToast('info', 'Vendor Deleted', `"${vendor.name}" removed from vendor master.`);
      onClose();
    } catch (err: any) {
      onToast('error', 'Delete Failed', err?.message || 'Could not delete vendor.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={vendor ? 'Edit Vendor Details' : 'Add New Vendor'}
      subtitle="Manage supplier master info, GSTIN, contact details, and payable balance"
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Vendor / Distributor Name *"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Nonstop Distributors"
            leftIcon={<Truck className="w-4 h-4" />}
          />
          <Input
            label="Contact Person"
            type="text"
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
            placeholder="e.g. Rajesh Sharma"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Mobile / Phone"
            type="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="10-digit mobile number"
          />
          <Input
            label="GSTIN"
            type="text"
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            placeholder="e.g. 23AABCU9603R1ZM"
            className="uppercase font-mono"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="vendor@example.com"
          />
          <Input
            label="Balance Payable (₹)"
            type="number"
            step="0.01"
            min="0"
            value={balancePayable}
            onChange={(e) => setBalancePayable(e.target.value)}
            placeholder="0.00"
            className="font-mono"
          />
        </div>

        <Input
          label="Address"
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Shop / warehouse street, city, state"
        />

        <div>
          <label className="block text-xs font-medium text-[#475569] mb-1">
            Notes / Payment Terms (Optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. 15 days credit, bank details, delivery days..."
            className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-lg text-[13px] text-[#10213F] placeholder-[#94A3B8] focus:outline-none focus:border-[#2161E8]"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E2E8F0]">
          {vendor ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleDelete()}
              disabled={isSaving}
              leftIcon={<Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />}
              className="text-[#DC2626] border-[#FECACA] hover:bg-[#FEF2F2]"
            >
              Delete
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <Button variant="outline" size="md" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={isSaving}>
              {vendor ? 'Save Changes' : 'Add Vendor'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

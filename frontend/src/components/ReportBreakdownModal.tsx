import React, { useState } from 'react';
import { Wrench } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Asset } from '../types';
import { ErrorBanner } from './FeedbackStates';
import { Modal } from './Modal';

const PRESET_ISSUES = [
  'Accidental physical damage',
  'Hardware / power failure',
  'Display or keyboard fault',
  'OS crash / boot failure',
];

export function ReportBreakdownModal({
  asset,
  canSetCostAndVendor,
  onClose,
  onSubmitted,
}: {
  asset: Asset | null;
  canSetCostAndVendor: boolean;
  onClose: () => void;
  onSubmitted: (updatedAsset: Asset) => Promise<void> | void;
}) {
  const [title, setTitle] = useState('');
  const [cost, setCost] = useState('0');
  const [vendor, setVendor] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ asset: Asset }>(`/assets/${asset.id}/report-breakdown`, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          cost: canSetCostAndVendor ? Number(cost) || 0 : 0,
          vendor: canSetCostAndVendor ? vendor.trim() || null : null,
          notes: notes.trim() || null,
        }),
      });
      setTitle('');
      setCost('0');
      setVendor('');
      setNotes('');
      await onSubmitted(res.asset);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move asset into maintenance.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(asset)}
      onClose={() => !submitting && onClose()}
      title={`Put Asset in Maintenance (${asset?.asset_tag || ''})`}
      subtitle="Immediately sets status to In Maintenance, opens an active corrective repair ticket, and logs a lifecycle event."
      maxWidth="max-w-lg"
    >
      {asset && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <ErrorBanner message={error} />}

          <div className="rounded-md border border-[#E5D7C3] bg-[#FAF6F0] px-3 py-2 text-xs text-[#533416]">
            <strong>{asset.name}</strong> ({asset.manufacturer} {asset.model})
          </div>

          <div>
            <p className="label-text">Quick Incident Presets</p>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_ISSUES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTitle(preset)}
                  className={`rounded border px-2.5 py-1 text-[11px] transition-colors ${
                    title === preset
                      ? 'border-[#CE7F20] bg-[#EEDFC7]/80 font-semibold text-[#533416]'
                      : 'border-[#E5D7C3] bg-white text-[#6E5943] hover:bg-[#FAF6F0]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label-text">What happened? (Issue Summary) *</label>
            <input
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Laptop dropped — cracked display panel"
              className="input-field"
            />
          </div>

          {canSetCostAndVendor && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-text">Estimated Cost (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text">Repair Vendor</label>
                <input
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  placeholder="Dell ProSupport / Internal IT"
                  className="input-field"
                />
              </div>
            </div>
          )}

          <div>
            <label className="label-text">Incident Details</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describe symptoms, damage, or urgent user impact..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E5D7C3]">
            <button type="button" disabled={submitting} onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              <Wrench className="h-3.5 w-3.5" />
              {submitting ? 'Updating...' : 'Put in Maintenance Now'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

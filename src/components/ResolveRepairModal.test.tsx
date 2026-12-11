// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ResolveRepairModal } from './ResolveRepairModal';
import { shopHistoryFirebaseService } from '../services/shopHistoryFirebaseService';
import { equipmentServiceLogService } from '../services/equipmentServiceLogService';

vi.mock('../services/shopHistoryFirebaseService', () => ({
  shopHistoryFirebaseService: { addShopReport: vi.fn() }
}));
vi.mock('../services/equipmentServiceLogService', () => ({
  equipmentServiceLogService: { addEntry: vi.fn() }
}));

const target = { equipmentId: 'unit', equipmentName: 'Unit', itemIds: ['report_horn'], label: 'Horn', kind: 'repair' as const };
const user = { username: 'admin', role: 'admin' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(shopHistoryFirebaseService.addShopReport).mockResolvedValue('service-card');
  vi.mocked(equipmentServiceLogService.addEntry).mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('No Repair Needed', () => {
  it('saves an explicit service card and history entry before clearing the repair without a description', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ResolveRepairModal target={target} user={user} onCancel={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'No Repair Needed' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledOnce());
    expect(shopHistoryFirebaseService.addShopReport).toHaveBeenCalledWith(
      'unit', 'Unit', '', expect.objectContaining({ notes: 'No Repair Needed — Horn' }), user
    );
    expect(equipmentServiceLogService.addEntry).toHaveBeenCalledWith(expect.objectContaining({
      type: 'repair_resolved', description: 'Repair cleared — Horn: No Repair Needed', linkedReportId: 'service-card'
    }));
    expect(vi.mocked(shopHistoryFirebaseService.addShopReport).mock.invocationCallOrder[0]).toBeLessThan(onConfirm.mock.invocationCallOrder[0]);
  });

  it('includes an optional explanation', async () => {
    render(<ResolveRepairModal target={target} user={user} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Tested and working' } });
    fireEvent.click(screen.getByRole('button', { name: 'No Repair Needed' }));
    await waitFor(() => expect(equipmentServiceLogService.addEntry).toHaveBeenCalled());
    expect(shopHistoryFirebaseService.addShopReport).toHaveBeenCalledWith(
      'unit', 'Unit', '', expect.objectContaining({ notes: 'No Repair Needed — Horn\nTested and working' }), user
    );
  });

  it('does not clear the item when saving the card fails', async () => {
    vi.mocked(shopHistoryFirebaseService.addShopReport).mockRejectedValueOnce(new Error('Save failed'));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onConfirm = vi.fn();
    try {
      render(<ResolveRepairModal target={target} user={user} onCancel={vi.fn()} onConfirm={onConfirm} />);
      fireEvent.click(screen.getByRole('button', { name: 'No Repair Needed' }));
      await waitFor(() => expect(alert).toHaveBeenCalled());
      expect(onConfirm).not.toHaveBeenCalled();
    } finally {
      alert.mockRestore();
      error.mockRestore();
    }
  });
});

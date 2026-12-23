// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MobileProductList } from './MobileProductList';
import { Equipment } from '../types';

vi.mock('../services/serviceNotificationService', () => ({ mostUrgentPerEquipment: () => ({}) }));

const product: Equipment = {
  id: 'unit', name: 'Unit 1', category: 'heavy', description: 'Excavator', site: 'Main Site',
  equipmentType: 'heavy', repair: false, isActive: true, showInInventory: true,
  showInTimecard: true, createdAt: '', updatedAt: ''
};
const categories = [{ id: 'heavy', name: 'Heavy Equipment', description: '', color: '#000000' }];
afterEach(cleanup);

describe('mobile inventory cards', () => {
  it('opens a unit from the card details without a separate edit icon', () => {
    const onEdit = vi.fn();
    render(<MobileProductList products={[product]} categories={categories} onEdit={onEdit} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByTitle('Change Location')).toBeNull();
    fireEvent.click(screen.getByText('Main Site'));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(product);
  });

  it('opens uncategorized fallback cards in the same way', () => {
    const onEdit = vi.fn();
    const unmatched = { ...product, category: 'Unknown Category' };
    render(<MobileProductList products={[unmatched]} categories={categories} onEdit={onEdit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Unit 1' }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(unmatched);
  });

  it.each(['Enter', ' '])('supports keyboard activation with %s', key => {
    const onEdit = vi.fn();
    render(<MobileProductList products={[product]} categories={categories} onEdit={onEdit} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open Unit 1' }), { key });
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(product);
  });

  it('preserves the close action for a selected unit', () => {
    const onEdit = vi.fn();
    const onCancelEdit = vi.fn();
    render(<MobileProductList products={[product]} categories={categories} onEdit={onEdit} selectedEquipmentId="unit" onCancelEdit={onCancelEdit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close Unit 1' }));
    expect(onCancelEdit).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('does not intercept touch scrolling or open a card on touch-down', () => {
    const onEdit = vi.fn();
    render(<MobileProductList products={[product]} categories={categories} onEdit={onEdit} />);
    const card = screen.getByRole('button', { name: 'Open Unit 1' });
    expect(fireEvent.touchStart(card, { touches: [{ clientX: 50, clientY: 200 }] })).toBe(true);
    expect(fireEvent.touchMove(card, { touches: [{ clientX: 50, clientY: 50 }] })).toBe(true);
    fireEvent.touchEnd(card);
    expect(onEdit).not.toHaveBeenCalled();
  });
});

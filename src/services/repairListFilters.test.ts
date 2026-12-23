import { describe, expect, it } from 'vitest';
import { matchesRepairFilters, RepairFilterItem, RepairListFilters } from './repairListFilters';

const filters: RepairListFilters = { dateOrder: 'newest', reporter: '', category: '', frequency: 'all' };
const item: RepairFilterItem = {
  itemIds: ['first_horn', 'second_horn'], category: 'Backhoes',
  reports: [
    { createdAt: '2026-12-01T12:00:00', createdBy: 'Alice' },
    { createdAt: '2026-12-05T12:00:00', createdBy: 'Bob' }
  ]
};

describe('repair list filters', () => {
  it('matches all items without active filters', () => {
    expect(matchesRepairFilters(item, filters)).toBe(true);
  });

  it('matches any reporter in the group', () => {
    expect(matchesRepairFilters(item, { ...filters, reporter: 'Bob' })).toBe(true);
    expect(matchesRepairFilters(item, { ...filters, reporter: 'Alice' })).toBe(true);
    expect(matchesRepairFilters(item, { ...filters, reporter: 'Other' })).toBe(false);
  });

  it('does not exclude items when date order changes', () => {
    expect(matchesRepairFilters(item, { ...filters, dateOrder: 'oldest' })).toBe(true);
  });

  it('combines category and repeat-report filters', () => {
    expect(matchesRepairFilters(item, { ...filters, category: 'Backhoes', frequency: 'repeated' })).toBe(true);
    expect(matchesRepairFilters(item, { ...filters, category: 'Trucks' })).toBe(false);
    expect(matchesRepairFilters(item, { ...filters, frequency: 'once' })).toBe(false);
    const single = { ...item, itemIds: ['first_horn'] };
    expect(matchesRepairFilters(single, { ...filters, frequency: 'once' })).toBe(true);
    expect(matchesRepairFilters(single, { ...filters, frequency: 'repeated' })).toBe(false);
  });

  it('does not discard underlying repair IDs when filtering', () => {
    expect(matchesRepairFilters(item, { ...filters, reporter: 'Bob' })).toBe(true);
    expect(item.itemIds).toEqual(['first_horn', 'second_horn']);
  });
});

import { describe, expect, it } from 'vitest';
import { Category, Equipment } from '../types';
import { inventoryCategoryGroups, matchesInventoryCategory } from './inventoryCategoryGroups';

const categories = [
  { id: 'excavators', name: 'Excavators', managementGroup: 'heavy' },
  { id: 'loaders', name: 'Loaders', managementGroup: 'heavy' },
  { id: 'tools', name: 'Tools', managementGroup: 'field' },
  { id: 'trucks', name: 'Trucks' },
  { id: 'misc', name: 'Miscellaneous' }
] as Category[];
const getGroup = inventoryCategoryGroups([], [{ category: 'Trucks' } as Equipment]);

describe('inventory category group filters', () => {
  it('matches all categories in the selected group by ID or legacy name', () => {
    expect(matchesInventoryCategory('excavators', 'group:heavy', categories, getGroup)).toBe(true);
    expect(matchesInventoryCategory('Loaders', 'group:heavy', categories, getGroup)).toBe(true);
    expect(matchesInventoryCategory('tools', 'group:heavy', categories, getGroup)).toBe(false);
  });
  it('infers legacy fleet groups and supports Other', () => {
    expect(matchesInventoryCategory('trucks', 'group:fleet', categories, getGroup)).toBe(true);
    expect(matchesInventoryCategory('misc', 'group:other', categories, getGroup)).toBe(true);
    expect(matchesInventoryCategory('', 'group:other', categories, getGroup)).toBe(true);
  });
  it('retains all and individual category filtering', () => {
    expect(matchesInventoryCategory('tools', 'all', categories, getGroup)).toBe(true);
    expect(matchesInventoryCategory('Tools', 'tools', categories, getGroup)).toBe(true);
    expect(matchesInventoryCategory('trucks', 'tools', categories, getGroup)).toBe(false);
  });
  it('prefers explicit groups over equipment type inference', () => {
    const infer = inventoryCategoryGroups([{ category: 'tools', equipmentType: 'heavy' } as Equipment], []);
    expect(infer(categories[2])).toBe('field');
  });
});

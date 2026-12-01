import { Category, Equipment } from '../types';

export const inventoryGroupLabels: Record<string, string> = {
  heavy: 'Heavy Equipment', field: 'Field Tools', fleet: 'Fleet', other: 'Other'
};

export function inventoryCategoryGroups(products: Equipment[], fleetProducts: Equipment[]) {
  const heavy = new Set(products.filter(p => p.equipmentType === 'heavy').map(p => p.category));
  const field = new Set(products.filter(p => p.equipmentType !== 'heavy').map(p => p.category));
  const fleet = new Set(fleetProducts.map(p => p.category));
  return (category: Category): string => {
    if (category.managementGroup) return category.managementGroup;
    if (heavy.has(category.id) || heavy.has(category.name)) return 'heavy';
    if (field.has(category.id) || field.has(category.name)) return 'field';
    if (fleet.has(category.id) || fleet.has(category.name)) return 'fleet';
    return 'other';
  };
}

export function matchesInventoryCategory(categoryKey: string, selected: string, categories: Category[], getGroup: (category: Category) => string) {
  if (selected === 'all') return true;
  const category = categories.find(c => c.id === categoryKey || c.name === categoryKey);
  return selected.startsWith('group:')
    ? (category ? getGroup(category) : 'other') === selected.slice(6)
    : categoryKey === selected || category?.id === selected;
}

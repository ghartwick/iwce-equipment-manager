export interface RepairListFilters {
  dateOrder: 'newest' | 'oldest';
  reporter: string;
  category: string;
  frequency: 'all' | 'repeated' | 'once';
}

export interface RepairFilterItem {
  itemIds: string[];
  category: string;
  reports: { createdAt: string; createdBy: string }[];
}

export function matchesRepairFilters(item: RepairFilterItem, filters: RepairListFilters): boolean {
  if (filters.category && item.category !== filters.category) return false;
  if (filters.frequency === 'repeated' && item.itemIds.length < 2) return false;
  if (filters.frequency === 'once' && item.itemIds.length !== 1) return false;
  return !filters.reporter || item.reports.some(report => report.createdBy === filters.reporter);
}

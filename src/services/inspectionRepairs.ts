import { EquipmentMaintenance } from '../types';
import { DEFAULT_MAINTENANCE_CATEGORIES } from './maintenanceCategoriesService';
import type { MaintenanceReport } from './maintenanceHistoryFirebaseService';

export function inspectionItems(maintenance: EquipmentMaintenance) {
  return Object.entries(maintenance)
    .filter(([key, value]) => !['notes', 'generalNotes'].includes(key) && ['OK', 'Repair', 'NA'].includes(value))
    .map(([key, status]) => ({
      key,
      label: DEFAULT_MAINTENANCE_CATEGORIES.find(item => item.key === key)?.label || key.replace(/^custom:/, ''),
      status: status as 'OK' | 'Repair' | 'NA',
      description: maintenance.repairNotes?.[key]?.trim() || ''
    }));
}

export function inspectionRepairs(maintenance: EquipmentMaintenance) {
  return inspectionItems(maintenance).filter(item => item.status === 'Repair');
}

export function prepareInspection(maintenance: EquipmentMaintenance): EquipmentMaintenance {
  const repairNotes = Object.fromEntries(inspectionRepairs(maintenance).map(item => [item.key, item.description]));
  const missing = inspectionRepairs(maintenance).find(item => !item.description);
  if (missing) throw new Error(`Please describe the repair needed for ${missing.label}.`);
  return {
    ...Object.fromEntries(Object.entries(maintenance).filter(([, value]) => value !== undefined)),
    generalNotes: maintenance.generalNotes?.trim() || '',
    notes: maintenance.notes?.trim() || '',
    repairNotes
  };
}

export function pendingInspectionRepairs(reports: MaintenanceReport[], checked: Record<string, unknown>) {
  const grouped = new Map<string, { key: string; label: string; description: string; itemIds: string[]; createdBy: string; createdAt: string }>();
  [...reports].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach(report => {
    inspectionRepairs(report.maintenance).forEach(item => {
      const itemId = `${report.id}_${item.key}`;
      if (checked[itemId]) return;
      const existing = grouped.get(item.key);
      const description = item.description || report.maintenance.notes?.trim() || '';
      if (existing) {
        existing.itemIds.push(itemId);
        if (!existing.description && description) existing.description = description;
      } else {
        grouped.set(item.key, { ...item, description, itemIds: [itemId], createdBy: report.createdBy, createdAt: report.createdAt });
      }
    });
  });
  return [...grouped.values()];
}

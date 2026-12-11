import { EquipmentMaintenance } from '../types';
import { inspectionRepairs } from '../services/inspectionRepairs';

export function InspectionNotes({ maintenance }: { maintenance: EquipmentMaintenance }) {
  return <div className="space-y-2 text-xs text-gray-700 dark:text-gray-300">
    {inspectionRepairs(maintenance).filter(item => item.description).map(item => (
      <p key={item.key} className="whitespace-pre-wrap break-words"><strong>{item.label} repair:</strong> {item.description}</p>
    ))}
    {maintenance.generalNotes?.trim() && <p className="whitespace-pre-wrap break-words"><strong>General Note:</strong> {maintenance.generalNotes}</p>}
    {maintenance.notes?.trim() && <p className="whitespace-pre-wrap break-words"><strong>Repair (Other):</strong> {maintenance.notes}</p>}
  </div>;
}

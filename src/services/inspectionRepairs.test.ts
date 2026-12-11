import { describe, expect, it } from 'vitest';
import { inspectionRepairs, pendingInspectionRepairs, prepareInspection } from './inspectionRepairs';
import type { MaintenanceReport } from './maintenanceHistoryFirebaseService';

const report = (id: string, maintenance: MaintenanceReport['maintenance'], createdAt = '2026-11-18T12:00:00Z'): MaintenanceReport => ({
  id, equipmentId: 'unit', equipmentName: 'Unit', maintenance, createdAt, createdBy: id, createdByRole: 'field'
});

describe('inspection repairs', () => {
  it('requires descriptions for newly flagged items, including whitespace-only descriptions', () => {
    expect(() => prepareInspection({ horn: 'Repair' })).toThrow('Horn');
    expect(() => prepareInspection({ horn: 'Repair', repairNotes: { horn: '  ' } })).toThrow('Horn');
  });

  it('stores repair descriptions separately from general notes and Repair (Other)', () => {
    const result = prepareInspection({
      horn: 'Repair', repairNotes: { horn: ' Horn is silent ' },
      generalNotes: ' Washed the unit ', notes: ' Door latch is broken '
    });
    expect(result).toMatchObject({ repairNotes: { horn: 'Horn is silent' }, generalNotes: 'Washed the unit', notes: 'Door latch is broken' });
  });

  it('does not turn a general note into a repair flag, even when the note says Repair', () => {
    const result = prepareInspection({ generalNotes: 'Repair' });
    expect(inspectionRepairs(result)).toEqual([]);
    expect(result.notes).toBe('');
    expect(result.generalNotes).toBe('Repair');
  });

  it('drops descriptions for items no longer selected for repair and omits undefined values', () => {
    const result = prepareInspection({ horn: 'OK', bucket: undefined, repairNotes: { horn: 'Old issue' } });
    expect(result.repairNotes).toEqual({});
    expect(result).not.toHaveProperty('bucket');
  });

  it('supports custom inspection items', () => {
    const maintenance = { 'custom:Door latch': 'Repair', repairNotes: { 'custom:Door latch': 'Does not close' } } as MaintenanceReport['maintenance'];
    expect(inspectionRepairs(prepareInspection(maintenance))).toEqual([
      { key: 'custom:Door latch', label: 'Door latch', status: 'Repair', description: 'Does not close' }
    ]);
  });

  it('carries forward the original pending description and groups repeated flags', () => {
    const original = report('first', { horn: 'Repair', repairNotes: { horn: 'Horn is silent' } });
    const repeated = report('second', { horn: 'Repair' }, '2026-11-19T12:00:00Z');
    const [pending] = pendingInspectionRepairs([repeated, original], {});
    expect(pending).toMatchObject({ key: 'horn', description: 'Horn is silent', itemIds: ['first_horn', 'second_horn'], createdBy: 'first' });
    expect(() => prepareInspection({ horn: 'Repair', repairNotes: { horn: pending.description } })).not.toThrow();
  });

  it('does not inherit resolved repairs or their old descriptions', () => {
    const old = report('old', { horn: 'Repair', repairNotes: { horn: 'Resolved issue' } });
    expect(pendingInspectionRepairs([old], { old_horn: {} })).toEqual([]);
    const fresh = report('new', { horn: 'Repair', repairNotes: { horn: 'New issue' } });
    expect(pendingInspectionRepairs([old, fresh], { old_horn: {} })[0].description).toBe('New issue');
  });

  it('keeps legacy repair flags visible and reuses their existing inspection note', () => {
    const legacy = report('legacy', { horn: 'Repair', notes: 'Horn needs replacement' });
    expect(pendingInspectionRepairs([legacy], {})[0].description).toBe('Horn needs replacement');
    expect(inspectionRepairs(legacy.maintenance)[0].key).toBe('horn');
    expect(legacy.maintenance.notes).toBe('Horn needs replacement');
  });
});

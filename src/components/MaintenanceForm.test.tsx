import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MaintenanceForm } from './MaintenanceForm';
import { InspectionNotes } from './InspectionNotes';

const props = { equipmentId: 'unit', equipmentName: 'Unit', onClose: vi.fn(), onSubmit: vi.fn().mockResolvedValue(undefined) };

describe('inspection note fields', () => {
  it('replaces the main note area with General Note and Repair (Other)', () => {
    const html = renderToStaticMarkup(<MaintenanceForm {...props} />);
    expect(html).toContain('Add a General Note');
    expect(html).toContain('Repair (Other)');
    expect(html).toContain('this does not flag a repair');
    expect(html.match(/<textarea/g)).toHaveLength(2);
  });

  it('shows a required description for a repair selection without an existing note', () => {
    const html = renderToStaticMarkup(<MaintenanceForm {...props} categoryMaintenanceItems={['horn']} pendingRepairKeys={['horn']} />);
    expect(html).toMatch(/aria-label="Horn repair description"[^>]*required/);
  });

  it('prefills existing descriptions so users do not have to describe pending repairs again', () => {
    const html = renderToStaticMarkup(<MaintenanceForm {...props} categoryMaintenanceItems={['horn']} pendingRepairKeys={['horn']} pendingRepairNotes={{ horn: 'Does not sound' }} />);
    expect(html).toMatch(/<textarea[^>]*aria-label="Horn repair description"[^>]*>Does not sound<\/textarea>/);
    expect(html).toContain('existing description has been carried forward');
  });

  it('keeps pending repair items visible when category settings have changed', () => {
    const html = renderToStaticMarkup(<MaintenanceForm {...props} categoryMaintenanceItems={['bucket']} pendingRepairKeys={['horn']} pendingRepairNotes={{ horn: 'Does not sound' }} />);
    expect(html).toContain('Horn repair description');
  });

  it('displays existing other repairs without pre-entering them as a new repair', () => {
    const html = renderToStaticMarkup(<MaintenanceForm {...props} pendingOtherRepairs={['Broken door']} />);
    expect(html).toContain('Broken door');
    expect(html).toMatch(/<textarea[^>]*id="inspection-other-repair"[^>]*><\/textarea>/);
  });

  it('labels and displays all note types in inspection history', () => {
    const html = renderToStaticMarkup(<InspectionNotes maintenance={{ horn: 'Repair', repairNotes: { horn: 'Silent horn' }, generalNotes: 'Washed unit', notes: 'Broken door' }} />);
    expect(html).toContain('Horn repair:');
    expect(html).toContain('Silent horn');
    expect(html).toContain('General Note:');
    expect(html).toContain('Washed unit');
    expect(html).toContain('Repair (Other):');
    expect(html).toContain('Broken door');
  });
});

import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { EquipmentNotes } from './EquipmentNotes';
import { EquipmentNote } from '../types';

const notes: EquipmentNote[] = [
  { id: 'new', text: 'Current note', createdAt: '2026-11-18T15:00:00Z', createdBy: 'Jordan', createdByRole: 'field' },
  { id: 'old', text: 'Older note', createdAt: '2026-11-17T15:00:00Z', createdBy: 'Alex', createdByRole: 'field' }
];

describe('EquipmentNotes', () => {
  it('shows the latest note with author and date and collapses previous notes', () => {
    const html = renderToStaticMarkup(<EquipmentNotes notes={notes} />);
    const [current, history] = html.split('<details');
    expect(current).toContain('Current note');
    expect(current).toContain('Jordan');
    expect(current).toContain(new Date(notes[0].createdAt).toLocaleString());
    expect(current).not.toContain('Older note');
    expect(history).toContain('Older note');
    expect(history).toContain('Previous notes (1)');
    expect(history).not.toMatch(/\bopen(?:=|>)/);
  });

  it('does not render a history toggle for a single note', () => {
    expect(renderToStaticMarkup(<EquipmentNotes notes={[notes[0]]} />)).not.toContain('<details');
  });

  it('preserves original indexes for edit and delete callbacks after sorting', () => {
    const indexes: number[] = [];
    renderToStaticMarkup(<EquipmentNotes notes={[notes[1], notes[0]]} renderNote={(note, index) => {
      indexes.push(index);
      return <span>{note.text}</span>;
    }} />);
    expect(indexes).toEqual([1, 0]);
  });

  it('renders nothing for no notes', () => {
    expect(renderToStaticMarkup(<EquipmentNotes notes={[]} />)).toBe('');
  });
});

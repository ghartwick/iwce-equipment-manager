import { ReactNode } from 'react';
import { EquipmentNote } from '../types';

interface EquipmentNotesProps {
  notes: EquipmentNote[];
  renderNote?: (note: EquipmentNote, index: number) => ReactNode;
}

export function EquipmentNotes({ notes, renderNote }: EquipmentNotesProps) {
  const sorted = notes.map((note, index) => ({ note, index })).sort((a, b) =>
    (Date.parse(b.note.createdAt) || 0) - (Date.parse(a.note.createdAt) || 0) || b.index - a.index
  );
  const render = ({ note, index }: typeof sorted[number]) => {
    const date = new Date(note.createdAt);
    return <div key={note.id} className="space-y-1">
      {renderNote ? renderNote(note, index) : <p className="whitespace-pre-wrap break-words">{note.text || 'Empty note'}</p>}
      <p className="text-xs text-gray-500 dark:text-gray-400 not-italic">
        {note.createdBy || 'Unknown author'} · {Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString()}
      </p>
    </div>;
  };
  if (!sorted.length) return null;
  return <div className="space-y-2">
    {render(sorted[0])}
    {sorted.length > 1 && <details onClick={event => event.stopPropagation()}>
      <summary className="cursor-pointer text-xs text-yellow-700 dark:text-yellow-400">Previous notes ({sorted.length - 1})</summary>
      <div className="space-y-3 mt-2">{sorted.slice(1).map(render)}</div>
    </details>}
  </div>;
}

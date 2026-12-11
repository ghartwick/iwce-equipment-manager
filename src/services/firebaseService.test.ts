import { describe, expect, it, vi } from 'vitest';
import { getDocs } from 'firebase/firestore';
import { getCategories } from './firebaseService';

vi.mock('../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), getDocs: vi.fn(), addDoc: vi.fn(), updateDoc: vi.fn(),
  deleteDoc: vi.fn(), doc: vi.fn(), query: vi.fn(), orderBy: vi.fn()
}));

describe('getCategories', () => {
  it('keeps the document ID authoritative when stored data contains an old ID', async () => {
    vi.mocked(getDocs).mockResolvedValue({ docs: [
      { id: 'category-document', data: () => ({ id: 'old-id', name: 'Backhoes' }) }
    ] } as any);
    const categories = await getCategories();
    expect(categories[0]).toEqual({ id: 'category-document', name: 'Backhoes' });
  });
});

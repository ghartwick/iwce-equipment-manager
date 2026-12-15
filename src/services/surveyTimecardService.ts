import { collection, addDoc, updateDoc, deleteDoc, doc, getDoc, getDocs, query, where, Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { UserManagementService } from './userManagementService';
import { notificationDispatchService } from './notificationDispatchService';

export interface SurveyExpenseLine {
  expenseId: string;
  name: string;
  dollarValue: number;
  quantity: number;
}

export interface SurveyWorkEntry {
  id: string;
  roleName: string;
  roleCostPerHour: number;
  hours: number;
  expenses: SurveyExpenseLine[];
  notes?: string;
}

export interface SurveyTimeEntry {
  id?: string;
  userId: string;
  date: Date;
  clientId: string;
  clientName: string;
  site: string;
  roleName: string;
  roleCostPerHour: number;
  hours: number;
  travelHours: number;
  notes?: string;
  expenses: SurveyExpenseLine[];
  workEntries?: SurveyWorkEntry[];
  status: 'draft' | 'submitted' | 'rejected';
  submittedAt?: Date;
  submittedBy?: string;
  lastEditedBy?: string;
  lastEditedAt?: Date;
  isLocked: boolean;
  invoiceId?: string;
  invoiceNumber?: string;
  invoiceShelved?: boolean;
  invoicedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

// Minimal user shape for permission checks (matches timecardService.User)
export interface SurveyUser {
  id: string;
  username: string;
  role: 'admin' | 'supervisor' | 'field';
  name: string;
}

class SurveyTimecardService {
  private readonly collection = 'surveyTimeEntries';
  private userManagementService = new UserManagementService();

  private normalizeDate(raw: any): Date {
    const d = raw?.toDate ? raw.toDate() : (raw instanceof Date ? raw : new Date(raw));
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12, 0, 0);
  }

  private mapDoc(id: string, data: any): SurveyTimeEntry {
    return {
      id,
      userId: data.userId,
      date: this.normalizeDate(data.date),
      clientId: data.clientId || '',
      clientName: data.clientName || '',
      site: data.site || '',
      roleName: data.roleName || '',
      roleCostPerHour: typeof data.roleCostPerHour === 'number' ? data.roleCostPerHour : parseFloat(data.roleCostPerHour) || 0,
      hours: typeof data.hours === 'number' ? data.hours : parseFloat(data.hours) || 0,
      travelHours: typeof data.travelHours === 'number' ? data.travelHours : parseFloat(data.travelHours) || 0,
      notes: data.notes || '',
      expenses: (data.expenses || []).map((e: any) => ({
        expenseId: e.expenseId || '',
        name: e.name || '',
        dollarValue: typeof e.dollarValue === 'number' ? e.dollarValue : parseFloat(e.dollarValue) || 0,
        quantity: typeof e.quantity === 'number' ? e.quantity : parseFloat(e.quantity) || 0,
      })),
      workEntries: (data.workEntries || []).map((we: any) => ({
        id: we.id || '',
        roleName: we.roleName || '',
        roleCostPerHour: typeof we.roleCostPerHour === 'number' ? we.roleCostPerHour : parseFloat(we.roleCostPerHour) || 0,
        hours: typeof we.hours === 'number' ? we.hours : parseFloat(we.hours) || 0,
        expenses: (we.expenses || []).map((e: any) => ({
          expenseId: e.expenseId || '',
          name: e.name || '',
          dollarValue: typeof e.dollarValue === 'number' ? e.dollarValue : parseFloat(e.dollarValue) || 0,
          quantity: typeof e.quantity === 'number' ? e.quantity : parseFloat(e.quantity) || 0,
        })),
        notes: we.notes || '',
      })),
      status: data.status || 'draft',
      submittedAt: data.submittedAt?.toDate ? data.submittedAt.toDate() : (data.submittedAt ? new Date(data.submittedAt) : undefined),
      submittedBy: data.submittedBy,
      lastEditedBy: data.lastEditedBy,
      lastEditedAt: data.lastEditedAt?.toDate ? data.lastEditedAt.toDate() : undefined,
      isLocked: data.isLocked ?? false,
      invoiceId: data.invoiceId || undefined,
      invoiceNumber: data.invoiceNumber || undefined,
      invoiceShelved: data.invoiceShelved === true,
      invoicedAt: data.invoicedAt?.toDate ? data.invoicedAt.toDate() : (data.invoicedAt ? new Date(data.invoicedAt) : undefined),
      createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.createdAt),
      updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt),
    };
  }

  async createEntry(entry: Omit<SurveyTimeEntry, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
    // Final back-stop duplicate check in case two submit calls race to the service
    if (entry.userId && entry.date && entry.clientId && entry.site) {
      const existing = await this.findDuplicateEntry(entry.userId, entry.date as Date, entry.clientId, entry.site);
      if (existing) {
        throw new Error(`A survey time card for ${entry.clientName || entry.clientId} / ${entry.site} already exists on this date.`);
      }
    }
    const cleanEntry = Object.fromEntries(
      Object.entries(entry).filter(([_, v]) => v !== undefined)
    );
    const docRef = await addDoc(collection(db, this.collection), {
      ...cleanEntry,
      date: Timestamp.fromDate(entry.date),
      submittedAt: entry.submittedAt ? Timestamp.fromDate(entry.submittedAt) : null,
      createdAt: Timestamp.fromDate(new Date()),
      updatedAt: Timestamp.fromDate(new Date()),
    });
    return docRef.id;
  }

  async updateEntry(id: string, updates: Partial<SurveyTimeEntry>, editedBy?: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    const filteredUpdates = Object.fromEntries(
      Object.entries(updates).filter(([_, v]) => v !== undefined)
    );
    const updateData: any = {
      ...filteredUpdates,
      updatedAt: Timestamp.fromDate(new Date()),
    };
    if (editedBy) {
      updateData.lastEditedBy = editedBy;
      updateData.lastEditedAt = Timestamp.fromDate(new Date());
    }
    if (updates.date) {
      const date = (updates.date as any).toDate ? (updates.date as any).toDate() : updates.date;
      updateData.date = Timestamp.fromDate(date as Date);
    }
    if (updates.submittedAt) {
      const submittedAt = (updates.submittedAt as any).toDate ? (updates.submittedAt as any).toDate() : updates.submittedAt;
      updateData.submittedAt = Timestamp.fromDate(submittedAt as Date);
    }
    if (updates.invoicedAt) {
      const invoicedAt = (updates.invoicedAt as any).toDate ? (updates.invoicedAt as any).toDate() : updates.invoicedAt;
      updateData.invoicedAt = Timestamp.fromDate(invoicedAt as Date);
    }
    await updateDoc(docRef, updateData);
  }

  async deleteEntry(id: string): Promise<void> {
    await deleteDoc(doc(db, this.collection, id));
  }

  async getEntry(id: string): Promise<SurveyTimeEntry> {
    const snapshot = await getDoc(doc(db, this.collection, id));
    if (!snapshot.exists()) throw new Error('Survey time entry not found');
    return this.mapDoc(snapshot.id, snapshot.data());
  }

  private sortEntries(entries: SurveyTimeEntry[]): SurveyTimeEntry[] {
    return entries.sort((a, b) => {
      const createDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (createDiff !== 0) return createDiff;
      return a.date.getTime() - b.date.getTime();
    });
  }

  async getUserEntries(userId: string): Promise<SurveyTimeEntry[]> {
    const q = query(collection(db, this.collection), where('userId', '==', userId));
    const snapshot = await getDocs(q);
    return this.sortEntries(snapshot.docs.map(d => this.mapDoc(d.id, d.data())));
  }

  async getAllEntries(): Promise<SurveyTimeEntry[]> {
    const snapshot = await getDocs(collection(db, this.collection));
    return this.sortEntries(snapshot.docs.map(d => this.mapDoc(d.id, d.data())));
  }

  async getSupervisorEntries(supervisorId: string): Promise<SurveyTimeEntry[]> {
    const allUsers = await this.userManagementService.getAllUsers();
    const supervisorUserIds = new Set(allUsers.filter(u => u.role === 'supervisor').map(u => u.id));
    const snapshot = await getDocs(collection(db, this.collection));
    const entries = snapshot.docs.map(d => this.mapDoc(d.id, d.data()));
    const filtered = entries.filter(entry => {
      if (entry.userId === supervisorId) return true;
      if (entry.status === 'submitted' && !supervisorUserIds.has(entry.userId)) return true;
      return false;
    });
    return this.sortEntries(filtered);
  }

  async findDuplicateEntry(userId: string, date: Date, clientId: string, site: string): Promise<SurveyTimeEntry | null> {
    const q = query(
      collection(db, this.collection),
      where('userId', '==', userId),
      where('clientId', '==', clientId),
      where('site', '==', site)
    );
    const snapshot = await getDocs(q);
    for (const docSnap of snapshot.docs) {
      const data = docSnap.data();
      const entryDate = data.date?.toDate ? data.date.toDate() : new Date(data.date);
      if (
        entryDate.getFullYear() === date.getFullYear() &&
        entryDate.getMonth() === date.getMonth() &&
        entryDate.getDate() === date.getDate()
      ) {
        return this.mapDoc(docSnap.id, data);
      }
    }
    return null;
  }

  // Push a site task (role) rename/rate change onto every uninvoiced entry at
  // that site that uses the task. Invoiced entries are left untouched.
  // Returns the number of entries updated.
  async applyRoleChangeToUninvoiced(
    siteName: string,
    oldRoleName: string,
    newRoleName: string,
    newCostPerHour: number
  ): Promise<number> {
    const q = query(collection(db, this.collection), where('site', '==', siteName));
    const snapshot = await getDocs(q);
    const updates: Promise<void>[] = [];
    snapshot.docs.forEach(docSnap => {
      const data = docSnap.data();
      if (data.invoiceId) return;
      const patch: Record<string, any> = {};
      if (data.roleName === oldRoleName) {
        patch.roleName = newRoleName;
        patch.roleCostPerHour = newCostPerHour;
      }
      const workEntries = data.workEntries || [];
      if (workEntries.some((we: any) => we.roleName === oldRoleName)) {
        patch.workEntries = workEntries.map((we: any) =>
          we.roleName === oldRoleName ? { ...we, roleName: newRoleName, roleCostPerHour: newCostPerHour } : we
        );
      }
      if (Object.keys(patch).length === 0) return;
      patch.updatedAt = Timestamp.fromDate(new Date());
      updates.push(updateDoc(doc(db, this.collection, docSnap.id), patch));
    });
    await Promise.all(updates);
    return updates.length;
  }

  // Stamp a set of entries as invoiced (called when an invoice is generated).
  async markEntriesInvoiced(entryIds: string[], invoiceId: string, invoiceNumber: string): Promise<void> {
    const invoicedAt = Timestamp.fromDate(new Date());
    await Promise.all(
      entryIds.map(id =>
        updateDoc(doc(db, this.collection, id), {
          invoiceId,
          invoiceNumber,
          invoicedAt,
          updatedAt: Timestamp.fromDate(new Date()),
        })
      )
    );
  }

  // Clear invoice stamps so the entries return to the uninvoiced pool
  // (used when an invoice is deleted).
  async unmarkEntriesInvoiced(entryIds: string[]): Promise<void> {
    await Promise.all(
      entryIds.map(id =>
        updateDoc(doc(db, this.collection, id), {
          invoiceId: null,
          invoiceNumber: null,
          invoicedAt: null,
          updatedAt: Timestamp.fromDate(new Date()),
        })
      )
    );
  }

  async setEntriesInvoiceShelved(entryIds: string[], invoiceShelved: boolean): Promise<void> {
    await Promise.all(entryIds.map(id => updateDoc(doc(db, this.collection, id), {
      invoiceShelved,
      updatedAt: Timestamp.fromDate(new Date()),
    })));
  }

  async submitEntry(id: string, userId?: string): Promise<void> {
    const entry = await this.getEntry(id);
    await this.updateEntry(id, {
      status: 'submitted',
      isLocked: true,
      submittedAt: new Date(),
      submittedBy: userId || entry.userId,
    });

    await this.notifySubmitted(entry, userId);
  }

  /**
   * Fans the submission out to anyone subscribed to timecard submissions.
   * Best-effort: a notification failure must not undo a submitted timecard.
   */
  private async notifySubmitted(entry: SurveyTimeEntry, actorUserId?: string): Promise<void> {
    try {
      const users = await this.userManagementService.getAllUsers();
      const owner = users.find(u => u.id === entry.userId);
      const ownerName = owner?.name || 'A user';
      const dateLabel = entry.date instanceof Date ? entry.date.toLocaleDateString() : '';

      await notificationDispatchService.emit({
        eventType: 'timecard_submitted',
        title: `${ownerName} submitted a survey timecard`,
        body: [entry.clientName, entry.site, dateLabel].filter(Boolean).join(' — '),
        url: entry.id ? `/survey-timecard/edit/${entry.id}` : '/survey-timecard',
        siteName: entry.site,
        subjectUserId: entry.userId,
        actorUserId: actorUserId || entry.userId
      });
    } catch (err) {
      console.error('Failed to notify survey timecard submission:', err);
    }
  }

  // Permission helpers (mirror timecardService semantics)
  canEditEntry = (entry: SurveyTimeEntry, user: SurveyUser): boolean => {
    if (user.role === 'admin' || user.role === 'supervisor') return true;
    const isDraft = !entry.status || entry.status === 'draft';
    return user.role === 'field' && entry.userId === user.id && isDraft && !entry.isLocked;
  };

  canViewEntry = (entry: SurveyTimeEntry, user: SurveyUser): boolean => {
    if (user.role === 'admin' || user.role === 'supervisor') return true;
    const isDraftOrUnsaved = !entry.status || entry.status === 'draft';
    return user.role === 'field' && entry.userId === user.id && isDraftOrUnsaved && !entry.isLocked;
  };

  canSeeEntry = (entry: SurveyTimeEntry, user: SurveyUser, supervisorUserIds?: Set<string>): boolean => {
    if (user.role === 'admin') return true;
    if (user.role === 'supervisor') {
      if (entry.userId === user.id) return true;
      if (supervisorUserIds && supervisorUserIds.has(entry.userId)) return false;
      return true;
    }
    return user.role === 'field' && entry.userId === user.id;
  };

  entryTotalCost(entry: SurveyTimeEntry): number {
    if (entry.workEntries && entry.workEntries.length > 0) {
      const labour = entry.workEntries.reduce((sum, we) => sum + we.hours * we.roleCostPerHour, 0);
      const travelRate = entry.workEntries[0]?.roleCostPerHour || 0;
      const travelCost = entry.travelHours * travelRate;
      const expenses = entry.workEntries.reduce((sum, we) =>
        sum + we.expenses.reduce((s, e) => s + e.dollarValue * e.quantity, 0), 0);
      return Math.round((labour + travelCost + expenses) * 100) / 100;
    }
    const labour = (entry.hours + entry.travelHours) * entry.roleCostPerHour;
    const expenses = entry.expenses.reduce((sum, e) => sum + e.dollarValue * e.quantity, 0);
    return Math.round((labour + expenses) * 100) / 100;
  }
}

export const surveyTimecardService = new SurveyTimecardService();

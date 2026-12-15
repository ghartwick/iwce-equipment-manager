// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SurveyInvoiceModal } from './SurveyInvoiceModal';
import { invoiceService, buildInvoiceLineItems } from '../services/invoiceService';
import { generateInvoicePdf } from '../utils/invoicePdf';
import { surveyTimecardService, SurveyTimeEntry } from '../services/surveyTimecardService';

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../services/surveyTimecardService', () => ({ surveyTimecardService: { setEntriesInvoiceShelved: vi.fn(), markEntriesInvoiced: vi.fn() } }));
vi.mock('../services/invoiceService', () => ({
  invoiceService: { getStartNumber: vi.fn().mockResolvedValue(1), getAllInvoices: vi.fn().mockResolvedValue([]), getNextInvoiceNumber: vi.fn(), createInvoice: vi.fn() },
  buildInvoiceLineItems: vi.fn()
}));
vi.mock('../utils/invoicePdf', () => ({ generateInvoicePdf: vi.fn() }));

const entry = (id: string, invoiceShelved = false): SurveyTimeEntry => ({
  id, invoiceShelved, userId: 'worker', date: new Date('2026-12-01T12:00:00'),
  clientId: 'client', clientName: 'Client One', site: 'Site One', roleName: 'Surveyor',
  roleCostPerHour: 100, hours: 8, travelHours: 0, expenses: [], status: 'submitted',
  isLocked: true, createdAt: new Date(), updatedAt: new Date()
});
const props = {
  open: true, onClose: vi.fn(), user: { id: 'admin', username: 'admin', name: 'Admin', role: 'admin' },
  clientFilter: '', siteFilter: '', entryTotalCost: () => 800, onInvoiced: vi.fn()
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.mocked(surveyTimecardService.setEntriesInvoiceShelved).mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('client-wide invoice generation', () => {
  it('creates one sequential invoice per site without a preview and excludes shelved and other client time', async () => {
    vi.mocked(invoiceService.getNextInvoiceNumber)
      .mockResolvedValueOnce({ seq: 10, invoiceNumber: '10' })
      .mockResolvedValueOnce({ seq: 11, invoiceNumber: '11' });
    vi.mocked(invoiceService.createInvoice).mockResolvedValueOnce('invoice-10').mockResolvedValueOnce('invoice-11');
    vi.mocked(buildInvoiceLineItems).mockReturnValue([]);
    render(<SurveyInvoiceModal {...props} visibleEntries={[
      entry('first'), { ...entry('second'), site: 'Site Two' }, entry('shelved', true),
      { ...entry('other'), clientId: 'other', clientName: 'Other Client' }
    ]} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Client One/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice all' }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    expect(invoiceService.createInvoice).toHaveBeenCalledTimes(2);
    expect(invoiceService.createInvoice).toHaveBeenNthCalledWith(1, expect.objectContaining({ invoiceNumber: '10', site: 'Site One', entryIds: ['first'] }));
    expect(invoiceService.createInvoice).toHaveBeenNthCalledWith(2, expect.objectContaining({ invoiceNumber: '11', site: 'Site Two', entryIds: ['second'] }));
    expect(surveyTimecardService.markEntriesInvoiced).toHaveBeenCalledWith(['first'], 'invoice-10', '10');
    expect(surveyTimecardService.markEntriesInvoiced).toHaveBeenCalledWith(['second'], 'invoice-11', '11');
    expect(generateInvoicePdf).toHaveBeenCalledTimes(2);
  });

  it('stops on failure and reports the completed count', async () => {
    vi.mocked(invoiceService.getNextInvoiceNumber).mockResolvedValue({ seq: 12, invoiceNumber: '12' });
    vi.mocked(invoiceService.createInvoice).mockResolvedValueOnce('invoice-12').mockRejectedValueOnce(new Error('Failed'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<SurveyInvoiceModal {...props} visibleEntries={[entry('first'), { ...entry('second'), site: 'Site Two' }]} />);
      fireEvent.click(screen.getAllByRole('button', { name: /Client One/ })[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Invoice all' }));
      await waitFor(() => expect(screen.getByText(/Generated 1 invoice before an error/)).toBeTruthy());
      expect(props.onClose).not.toHaveBeenCalled();
      expect(props.onInvoiced).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe('shelved invoice time', () => {
  it('shelves only selected time cards from a site', async () => {
    render(<SurveyInvoiceModal {...props} visibleEntries={[entry('first'), entry('second')]} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Client One/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Site One/ }));
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Shelve Time' }));
    await waitFor(() => expect(props.onInvoiced).toHaveBeenCalled());
    expect(surveyTimecardService.setEntriesInvoiceShelved).toHaveBeenCalledWith(['first'], true);
  });

  it('keeps shelved entries out of the queue and restores them from the shelved section', async () => {
    render(<SurveyInvoiceModal {...props} visibleEntries={[entry('shelved', true)]} />);
    const section = screen.getByRole('heading', { name: 'Shelved Time (1)' }).closest('section')!;
    expect(screen.getAllByRole('button', { name: /Client One/ })).toHaveLength(1);
    fireEvent.click(within(section).getByRole('button', { name: /Client One/ }));
    fireEvent.click(within(section).getByRole('button', { name: /Site One/ }));
    fireEvent.click(within(section).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(surveyTimecardService.setEntriesInvoiceShelved).toHaveBeenCalledWith(['shelved'], false));
  });

  it('groups cards by client and site with client totals', () => {
    render(<SurveyInvoiceModal {...props} visibleEntries={[
      entry('first', true), entry('second', true),
      { ...entry('third', true), clientId: 'other', clientName: 'Client Two' }
    ]} />);
    const section = screen.getByRole('heading', { name: 'Shelved Time (3)' }).closest('section')!;
    expect(within(section).getByRole('button', { name: /Client One.*2 cards.*1,?600\.00/ })).toBeTruthy();
    expect(within(section).getByRole('button', { name: /Client Two.*1 card.*800\.00/ })).toBeTruthy();
    fireEvent.click(within(section).getByRole('button', { name: /Client One/ }));
    expect(within(section).getAllByRole('button', { name: /Site One.*2 cards/ })).toHaveLength(1);
    expect(within(section).queryByRole('button', { name: /Client Two/, expanded: true })).toBeNull();
  });

  it('does not show shelved time outside the current client filter', () => {
    render(<SurveyInvoiceModal {...props} clientFilter="Other Client" visibleEntries={[entry('shelved', true)]} />);
    expect(screen.getByRole('heading', { name: 'Shelved Time (0)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
  });
});

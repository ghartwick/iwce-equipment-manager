import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Wrench, MoreVertical, Pencil, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { repairListService, RepairListCheckedItem } from '../services/repairListService';
import { matchesRepairFilters, RepairListFilters, RepairFilterItem } from '../services/repairListFilters';
import { ResolveRepairModal, ResolveRepairTarget } from '../components/ResolveRepairModal';
import { ServiceScheduleBars } from '../components/ServiceScheduleBars';
import { InspectionNotes } from '../components/InspectionNotes';
import { inspectionItems, inspectionRepairs } from '../services/inspectionRepairs';
import { computeUnitSchedule } from '../services/serviceScheduleMigration';
import { ServiceDueState, compareUnitServiceUrgency } from '../services/serviceScheduleService';
import { serviceNotificationService, ServiceNotificationItem } from '../services/serviceNotificationService';
import { AlertPanel } from '../components/AlertPanel';
import { alertsFirebaseService } from '../services/alertsFirebaseService';
import { maintenanceHistoryFirebaseService, MaintenanceReport } from '../services/maintenanceHistoryFirebaseService';
import { shopHistoryFirebaseService, ShopReport } from '../services/shopHistoryFirebaseService';
import { equipmentManagementService } from '../services/equipmentManagementService';
import { fleetManagementService } from '../services/fleetManagementService';
import { getCategories } from '../services/firebaseService';
import { UserManagementService, AppUser } from '../services/userManagementService';
import { Category, Equipment, StockAlert } from '../types';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  eachDayOfInterval, 
  isSameMonth, 
  isSameDay, 
  addMonths, 
  subMonths,
  isToday
} from 'date-fns';

export default function ReportsPage() {
  // Persist state across navigation
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [lastSelectedDate, setLastSelectedDate] = useState<Date | null>(null);
  const [siteFilter, setSiteFilter] = useState<string>('');
  const [userFilter, setUserFilter] = useState<string>('');
  const [maintenanceReports, setMaintenanceReports] = useState<MaintenanceReport[]>([]);
  const [shopReports, setShopReports] = useState<ShopReport[]>([]);
  const [allMaintenanceReports, setAllMaintenanceReports] = useState<MaintenanceReport[]>([]);
  const [allShopReports, setAllShopReports] = useState<ShopReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [maintenanceCounts, setMaintenanceCounts] = useState<Record<string, number>>({});
  const [shopCounts, setShopCounts] = useState<Record<string, number>>({});
  const [repairNoteCounts, setRepairNoteCounts] = useState<Record<string, number>>({});
  const [equipmentData, setEquipmentData] = useState<Record<string, Equipment>>({});
  const [users, setUsers] = useState<AppUser[]>([]);
  const [userManagementService] = useState(() => new UserManagementService());
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [analysisResults, setAnalysisResults] = useState<any>(null);
  const [expandedReport, setExpandedReport] = useState<string | null>(null);
  const [expandedShopReport, setExpandedShopReport] = useState<string | null>(null);
  const [maintenanceListCollapsed, setMaintenanceListCollapsed] = useState(false);
  const [repairsListCollapsed, setRepairsListCollapsed] = useState(false);
  const [shopListCollapsed, setShopListCollapsed] = useState(false);
  const [repairAlerts, setRepairAlerts] = useState<StockAlert[]>([]);
  const [showRepairAlerts, setShowRepairAlerts] = useState(false);
  const alertPanelRef = useRef<HTMLDivElement>(null);
  const [serviceNotifications, setServiceNotifications] = useState<ServiceNotificationItem[]>([]);
  const [showMenu, setShowMenu] = useState(false);
  const [showServiceView, setShowServiceView] = useState(false);
  const [heavyEquipmentList, setHeavyEquipmentList] = useState<Equipment[]>([]);
  const [fleetEquipmentList, setFleetEquipmentList] = useState<Equipment[]>([]);
  const [scheduleStates, setScheduleStates] = useState<Record<string, ServiceDueState[]>>({});
  const [serviceCategories, setServiceCategories] = useState<Category[]>([]);
  const [serviceLoading, setServiceLoading] = useState(false);
  const [serviceSort, setServiceSort] = useState<'urgency' | 'category'>('urgency');
  const menuRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [showRepairList, setShowRepairList] = useState(false);
  const [repairFilters, setRepairFilters] = useState<RepairListFilters>({ dateOrder: 'newest', reporter: '', category: '', frequency: 'all' });
  type RepairListItem = RepairFilterItem & { id: string; itemIds: string[]; equipmentId: string; equipmentName: string; site?: string; field: string; type: 'repair' | 'note'; createdBy: string; createdAt: string; };
  const [repairListItems, setRepairListItems] = useState<RepairListItem[]>([]);
  const [checkedRepairItems, setCheckedRepairItems] = useState<Record<string, RepairListCheckedItem>>({});
  const [repairListLoading, setRepairListLoading] = useState(false);
  const [showResolvedRepairs, setShowResolvedRepairs] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<ResolveRepairTarget | null>(null);

  useEffect(() => {
    alertsFirebaseService.getAllRepairAlerts().then(setRepairAlerts).catch(console.error);
    serviceNotificationService.getServiceStatuses().then(setServiceNotifications).catch(console.error);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadRepairList = async () => {
    setRepairListLoading(true);
    try {
      const [allMaintenance, checked, heavy, fleet, categories] = await Promise.all([
        maintenanceHistoryFirebaseService.getAllMaintenanceHistory(),
        repairListService.getCheckedItems(),
        equipmentManagementService.getAllEquipment(),
        fleetManagementService.getAllEquipment(),
        getCategories(),
      ]);
      const categoryByEquipment = new Map([...heavy, ...fleet].map(equipment => [
        equipment.id,
        categories.find(category => category.id === equipment.category || category.name === equipment.category)?.name || equipment.category || 'Uncategorized',
      ]));
      const checkedMap: Record<string, RepairListCheckedItem> = {};
      checked.forEach(c => { checkedMap[c.itemId] = c; });
      setCheckedRepairItems(checkedMap);

      // Group repeated "Repair" flags for the same equipment+field into a single entry.
      // allMaintenance is ordered newest-first, so overwriting on each match leaves the
      // oldest (original) occurrence's date/reporter as the displayed info, while every
      // underlying itemId is tracked so resolving the entry clears all of them at once.
      const repairGroups = new Map<string, RepairListItem>();
      const noteItems: RepairListItem[] = [];
      allMaintenance.forEach(report => {
        const m = report.maintenance;
        const category = categoryByEquipment.get(report.equipmentId) || 'Uncategorized';
        const reports = [{ createdBy: report.createdBy, createdAt: report.createdAt }];
        inspectionRepairs(m).forEach(f => {
          if ((m as any)[f.key] === 'Repair') {
            const itemId = `${report.id}_${f.key}`;
            const groupKey = `${report.equipmentId}__${f.key}__${checkedMap[itemId] ? 'resolved' : 'pending'}`;
            const field = `${f.label}${f.description ? `: ${f.description}` : ''}`;
            const existing = repairGroups.get(groupKey);
            if (!existing) {
              repairGroups.set(groupKey, { category, reports: [...reports], id: itemId, itemIds: [itemId], equipmentId: report.equipmentId, equipmentName: report.equipmentName, site: report.site, field, type: 'repair', createdBy: report.createdBy, createdAt: report.createdAt });
            } else {
              existing.itemIds.push(itemId);
              existing.reports.push(...reports);
              existing.id = itemId;
              if (f.description || !existing.field.includes(': ')) existing.field = field;
              existing.createdBy = report.createdBy;
              existing.createdAt = report.createdAt;
            }
          }
        });
        if (m.notes?.trim()) {
          const itemId = `${report.id}_note`;
          noteItems.push({ category, reports, id: itemId, itemIds: [itemId], equipmentId: report.equipmentId, equipmentName: report.equipmentName, site: report.site, field: m.notes.trim(), type: 'note', createdBy: report.createdBy, createdAt: report.createdAt });
        }
      });
      const items = [...repairGroups.values(), ...noteItems];
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setRepairListItems(items);
    } catch (err) {
      console.error('Error loading repair list:', err);
    } finally {
      setRepairListLoading(false);
    }
  };

  const handleToggleRepairItem = async (item: RepairListItem) => {
    if (!user) return;
    const itemIds = item.itemIds;
    const allChecked = itemIds.every(id => checkedRepairItems[id]);
    if (allChecked) {
      await Promise.all(itemIds.map(id => repairListService.uncheckItem(id)));
      setCheckedRepairItems(prev => {
        const next = { ...prev };
        itemIds.forEach(id => delete next[id]);
        return next;
      });
      return;
    }
    // Clearing an item always prompts for a service card so the unit keeps a
    // full record of what was actually repaired.
    setResolveTarget({
      equipmentId: item.equipmentId,
      equipmentName: item.equipmentName,
      site: item.site,
      itemIds,
      label: item.field,
      kind: item.type,
    });
  };

  const handleResolveConfirmed = async () => {
    if (!user || !resolveTarget) return;
    const itemIds = resolveTarget.itemIds;
    await Promise.all(itemIds.map(id => repairListService.checkItem(id, user.username)));
    setCheckedRepairItems(prev => {
      const next = { ...prev };
      itemIds.forEach(id => {
        next[id] = { itemId: id, checkedBy: user.username, checkedAt: new Date().toISOString() };
      });
      return next;
    });
    setResolveTarget(null);
  };

  // Interval id -> display name, reused by the shop history cards. Sourced from
  // the notifications already loaded on mount, so no extra fetches.
  const intervalNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const n of serviceNotifications) map[n.intervalId] = n.intervalName;
    return map;
  }, [serviceNotifications]);

  // Shop reports now record which intervals they satisfied; legacy rows only
  // have the old minor/major flag.
  const serviceLabel = (report: ShopReport): string | null => {
    if (report.intervalIds && report.intervalIds.length > 0) {
      return report.intervalIds.map(id => intervalNames[id] ?? 'Service').join(', ');
    }
    if (report.serviceType) {
      return report.serviceType === 'major' ? 'Major Service' : 'Minor Service';
    }
    return null;
  };

  const renderServiceGroups = (equipment: Equipment[]) => {
    const groups = new Map<string, Equipment[]>();
    equipment.forEach(eq => {
      const category = serviceCategories.find(c => c.id === eq.category || c.name === eq.category);
      const name = serviceSort === 'urgency' ? 'Service urgency' : category?.name || 'Uncategorized';
      groups.set(name, [...(groups.get(name) || []), eq]);
    });
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([name, units]) => (
        <section key={name} className="space-y-3">
          <h4 className="text-sm font-semibold text-yellow-600 dark:text-yellow-400 tracking-wide">{name}</h4>
          {units.sort((a, b) =>
            (serviceSort === 'urgency' ? compareUnitServiceUrgency(scheduleStates[a.id] ?? [], scheduleStates[b.id] ?? []) : 0)
            || a.name.localeCompare(b.name, undefined, { numeric: true })
          ).map(eq => (
            <div key={eq.id} className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => navigate(`/inventory/equipment/${eq.id}`)}
                className="text-sm font-medium text-yellow-700 dark:text-yellow-300 underline hover:text-yellow-500 dark:hover:text-yellow-100 self-center text-left"
              >{eq.name}</button>
              <div className="flex-1">
                <ServiceScheduleBars states={scheduleStates[eq.id] ?? []} compact />
              </div>
            </div>
          ))}
        </section>
      ));
  };

  const loadServiceData = async () => {
    setServiceLoading(true);
    try {
      const [heavy, fleet, allMaintenance, allShop, cats] = await Promise.all([
        equipmentManagementService.getAllEquipment(),
        fleetManagementService.getAllEquipment(),
        maintenanceHistoryFirebaseService.getAllMaintenanceHistory(),
        shopHistoryFirebaseService.getAllShopHistory(),
        getCategories(),
      ]);

      // One shared engine call per unit; no page-local schedule math.
      const states: Record<string, ServiceDueState[]> = {};
      [...heavy, ...fleet].forEach(eq => {
        const cat = cats.find(c => c.id === eq.category) ?? null;
        states[eq.id] = computeUnitSchedule(
          eq,
          cat,
          allShop.filter(r => r.equipmentId === eq.id),
          allMaintenance.filter(r => r.equipmentId === eq.id)
        );
      });

      setServiceCategories(cats);
      setScheduleStates(states);
      setHeavyEquipmentList(heavy.filter(e => (states[e.id]?.length ?? 0) > 0));
      setFleetEquipmentList(fleet.filter(e => (states[e.id]?.length ?? 0) > 0));
    } catch (err) {
      console.error('Error loading service data:', err);
    } finally {
      setServiceLoading(false);
    }
  };

  useEffect(() => {
    const handleToggleAlerts = () => {
      setShowRepairAlerts(v => !v);
    };
    window.addEventListener('toggleAlerts', handleToggleAlerts);
    return () => window.removeEventListener('toggleAlerts', handleToggleAlerts);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (alertPanelRef.current && !alertPanelRef.current.contains(event.target as Node)) {
        setShowRepairAlerts(false);
      }
    };

    if (showRepairAlerts) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showRepairAlerts]);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 1 }); // Monday
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 }); // Sunday

  const days = eachDayOfInterval({ start: startDate, end: endDate });
  const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const formatDateKey = (date: Date) => format(date, 'yyyy-MM-dd');

  const handlePreviousMonth = () => {
    setCurrentMonth(subMonths(currentMonth, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(addMonths(currentMonth, 1));
  };

  const handleGenerateReport = async () => {
    // Check if a filter is selected
    if (!siteFilter && !userFilter) {
      alert('Please select a filter (Site or User) to generate an analysis');
      return;
    }
    
    try {
      setLoading(true);
      const [maintenance, shop] = await Promise.all([
        maintenanceHistoryFirebaseService.getAllMaintenanceHistory(),
        shopHistoryFirebaseService.getAllShopHistory()
      ]);

      const selectedDateKeys = selectedDates.map(d => formatDateKey(d));

      const filteredMaintenance = maintenance.filter(report => {
        const reportDate = format(new Date(report.createdAt), 'yyyy-MM-dd');
        if (!selectedDateKeys.includes(reportDate)) return false;
        
        const equipment = equipmentData[report.equipmentId];
        
        // If siteFilter is 'all', don't filter by site
        if (siteFilter && siteFilter !== '' && siteFilter !== 'all' && equipment?.site !== siteFilter) return false;
        
        // If userFilter is 'all', don't filter by user
        if (userFilter && userFilter !== '' && userFilter !== 'all') {
          const selectedUser = users.find(u => u.id === userFilter);
          if (selectedUser && report.createdBy !== selectedUser.username) return false;
        }
        
        return true;
      });

      const filteredShop = shop.filter(report => {
        const reportDate = format(new Date(report.createdAt), 'yyyy-MM-dd');
        if (!selectedDateKeys.includes(reportDate)) return false;
        
        const equipment = equipmentData[report.equipmentId];
        
        // If siteFilter is 'all', don't filter by site
        if (siteFilter && siteFilter !== '' && siteFilter !== 'all' && equipment?.site !== siteFilter) return false;
        
        // If userFilter is 'all', don't filter by user
        if (userFilter && userFilter !== '' && userFilter !== 'all') {
          const selectedUser = users.find(u => u.id === userFilter);
          if (selectedUser && report.createdBy !== selectedUser.username) return false;
        }
        
        return true;
      });

      // Analyze maintenance reports by user
      const reportsByUser: Record<string, number> = {};
      filteredMaintenance.forEach(report => {
        reportsByUser[report.createdBy] = (reportsByUser[report.createdBy] || 0) + 1;
      });

      // Analyze by equipment
      const reportsByEquipment: Record<string, number> = {};
      filteredMaintenance.forEach(report => {
        const equipmentName = report.equipmentName || report.equipmentId;
        reportsByEquipment[equipmentName] = (reportsByEquipment[equipmentName] || 0) + 1;
      });

      // Analyze by repair items (from maintenance fields marked as 'Repair')
      const repairItems: Record<string, number> = {};
      filteredMaintenance.forEach(report => {
        const m = report.maintenance;
        if (m.stepsHandRails === 'Repair') repairItems['Steps/Hand Rails'] = (repairItems['Steps/Hand Rails'] || 0) + 1;
        if (m.tiresTracks === 'Repair') repairItems['Tires/Tracks'] = (repairItems['Tires/Tracks'] || 0) + 1;
        if (m.bucket === 'Repair') repairItems['Bucket'] = (repairItems['Bucket'] || 0) + 1;
        if (m.cuttingEdgeTeeth === 'Repair') repairItems['Cutting Edge/Teeth'] = (repairItems['Cutting Edge/Teeth'] || 0) + 1;
        if (m.hoses === 'Repair') repairItems['Hoses'] = (repairItems['Hoses'] || 0) + 1;
        if (m.batteryCableBeltHosesFilterGuards === 'Repair') repairItems['Battery/Cable/Belt/Hoses/Filter/Guards'] = (repairItems['Battery/Cable/Belt/Hoses/Filter/Guards'] || 0) + 1;
        if (m.backupAlarm === 'Repair') repairItems['Backup Alarm'] = (repairItems['Backup Alarm'] || 0) + 1;
        if (m.fireExtinguisher === 'Repair') repairItems['Fire Extinguisher'] = (repairItems['Fire Extinguisher'] || 0) + 1;
        if (m.gauges === 'Repair') repairItems['Gauges'] = (repairItems['Gauges'] || 0) + 1;
        if (m.horn === 'Repair') repairItems['Horn'] = (repairItems['Horn'] || 0) + 1;
        if (m.spillKit === 'Repair') repairItems['Spill Kit'] = (repairItems['Spill Kit'] || 0) + 1;
        if (m.glass === 'Repair') repairItems['Glass'] = (repairItems['Glass'] || 0) + 1;
        if (m.mirror === 'Repair') repairItems['Mirror'] = (repairItems['Mirror'] || 0) + 1;
        if (m.rollOverProtection === 'Repair') repairItems['Roll Over Protection'] = (repairItems['Roll Over Protection'] || 0) + 1;
        if (m.seatBeltSeat === 'Repair') repairItems['Seat Belt/Seat'] = (repairItems['Seat Belt/Seat'] || 0) + 1;
        if (m.allFluidsLevel === 'Repair') repairItems['All Fluids Level'] = (repairItems['All Fluids Level'] || 0) + 1;
      });

      // Extract units with repairs or notes
      const unitsWithRepairsOrNotes: Array<{ equipment: string; item: string; type: 'repair' | 'note'; date: string; user: string }> = [];
      filteredMaintenance.forEach(report => {
        const m = report.maintenance;
        // Check for repairs
        const repairFields = [
          { key: 'stepsHandRails', label: 'Steps/Hand Rails' },
          { key: 'tiresTracks', label: 'Tires/Tracks' },
          { key: 'bucket', label: 'Bucket' },
          { key: 'cuttingEdgeTeeth', label: 'Cutting Edge/Teeth' },
          { key: 'hoses', label: 'Hoses' },
          { key: 'batteryCableBeltHosesFilterGuards', label: 'Battery Cable, Belt, Hoses, Filter, Guards' },
          { key: 'backupAlarm', label: 'Backup Alarm' },
          { key: 'fireExtinguisher', label: 'Fire Extinguisher' },
          { key: 'gauges', label: 'Gauges' },
          { key: 'horn', label: 'Horn' },
          { key: 'spillKit', label: 'Spill Kit' },
          { key: 'glass', label: 'Glass (all sides)' },
          { key: 'mirror', label: 'Mirror' },
          { key: 'rollOverProtection', label: 'Roll Over Protection' },
          { key: 'seatBeltSeat', label: 'Seat Belt/Seat' },
          { key: 'allFluidsLevel', label: 'All Fluids Level' },
        ];
        repairFields.forEach(field => {
          if ((m as any)[field.key] === 'Repair') {
            unitsWithRepairsOrNotes.push({ 
              equipment: report.equipmentName, 
              item: field.label, 
              type: 'repair',
              date: format(new Date(report.createdAt), 'MMM d'),
              user: report.createdBy
            });
          }
        });
        // Check for notes
        if (m.notes && m.notes.trim().length > 0) {
          unitsWithRepairsOrNotes.push({ 
            equipment: report.equipmentName, 
            item: m.notes, 
            type: 'note',
            date: format(new Date(report.createdAt), 'MMM d'),
            user: report.createdBy
          });
        }
      });

      // Group by equipment
      const groupedByEquipment: Record<string, Array<{ item: string; type: 'repair' | 'note'; date: string; user: string }>> = {};
      unitsWithRepairsOrNotes.forEach(item => {
        if (!groupedByEquipment[item.equipment]) {
          groupedByEquipment[item.equipment] = [];
        }
        groupedByEquipment[item.equipment].push({ item: item.item, type: item.type, date: item.date, user: item.user });
      });

      const analysis = {
        totalMaintenanceReports: filteredMaintenance.length,
        totalShopReports: filteredShop.length,
        reportsByUser,
        reportsByEquipment,
        repairItems,
        unitsWithRepairsOrNotes,
        groupedByEquipment,
        totalRepairsAndNotes: unitsWithRepairsOrNotes.length,
        dateRange: `${format(selectedDates[0], 'MMM d')} - ${format(selectedDates[selectedDates.length - 1], 'MMM d')}`,
        uniqueUsers: Object.keys(reportsByUser).length,
        uniqueEquipment: Object.keys(reportsByEquipment).length
      };

      setAnalysisResults(analysis);
      setShowAnalysis(true);
    } catch (error) {
      console.error('Error generating report:', error);
      alert('Error generating report');
    } finally {
      setLoading(false);
    }
  };

  const handleDateClick = (date: Date, event: React.MouseEvent<HTMLButtonElement>) => {
    const isAdditive = event.ctrlKey || event.metaKey;
    const isRange = event.shiftKey && lastSelectedDate;

    let nextSelectedDates: Date[] = [];

    if (isRange && lastSelectedDate) {
      const rangeStart = lastSelectedDate < date ? lastSelectedDate : date;
      const rangeEnd = lastSelectedDate < date ? date : lastSelectedDate;
      const rangeDates = eachDayOfInterval({ start: rangeStart, end: rangeEnd });

      if (isAdditive) {
        const existing = selectedDates.filter(selected =>
          !rangeDates.some(rangeDate => isSameDay(rangeDate, selected))
        );
        nextSelectedDates = [...existing, ...rangeDates];
      } else {
        nextSelectedDates = rangeDates;
      }
    } else if (isAdditive) {
      const alreadySelected = selectedDates.some(selected => isSameDay(selected, date));
      if (alreadySelected) {
        nextSelectedDates = selectedDates.filter(selected => !isSameDay(selected, date));
      } else {
        nextSelectedDates = [...selectedDates, date];
      }
    } else {
      nextSelectedDates = [date];
    }

    setSelectedDates(nextSelectedDates);
    setLastSelectedDate(date);

    // Load reports for the dates to populate user filter dropdown
    if (nextSelectedDates.length > 0) {
      loadReportsForDate(nextSelectedDates);
    }
  };

  const loadReportsForDate = async (dates: Date[]) => {
    setLoading(true);
    try {
      const [maintenance, shop] = await Promise.all([
        maintenanceHistoryFirebaseService.getAllMaintenanceHistory(),
        shopHistoryFirebaseService.getAllShopHistory()
      ]);

      const dateKeys = dates.map(d => formatDateKey(d));

      const filteredMaintenance = maintenance.filter(report => {
        const reportDate = format(new Date(report.createdAt), 'yyyy-MM-dd');
        if (!dateKeys.includes(reportDate)) return false;
        
        // Use stored site from report, fall back to current equipment site
        const site = report.site || equipmentData[report.equipmentId]?.site;
        
        // If siteFilter is 'all', don't filter by site
        // If siteFilter is set but report has no site, include the report (for backward compatibility)
        if (siteFilter && siteFilter !== '' && siteFilter !== 'all' && site && site !== siteFilter) return false;
        
        // If userFilter is 'all', don't filter by user
        if (userFilter && userFilter !== '' && userFilter !== 'all') {
          const selectedUser = users.find(u => u.id === userFilter);
          if (selectedUser && report.createdBy !== selectedUser.username) return false;
        }
        
        return true;
      });

      const filteredShop = shop.filter(report => {
        const reportDate = format(new Date(report.createdAt), 'yyyy-MM-dd');
        if (!dateKeys.includes(reportDate)) return false;
        
        // Use stored site from report, fall back to current equipment site
        const site = report.site || equipmentData[report.equipmentId]?.site;
        
        // If siteFilter is 'all', don't filter by site
        // If siteFilter is set but report has no site, include the report (for backward compatibility)
        if (siteFilter && siteFilter !== '' && siteFilter !== 'all' && site && site !== siteFilter) return false;
        
        // If userFilter is 'all', don't filter by user
        if (userFilter && userFilter !== '' && userFilter !== 'all') {
          const selectedUser = users.find(u => u.id === userFilter);
          if (selectedUser && report.createdBy !== selectedUser.username) return false;
        }
        
        return true;
      });

      // Store unfiltered (date-only) for dropdown option derivation
      const allDateMaintenance = maintenance.filter(r => dateKeys.includes(format(new Date(r.createdAt), 'yyyy-MM-dd')));
      const allDateShop = shop.filter(r => dateKeys.includes(format(new Date(r.createdAt), 'yyyy-MM-dd')));
      setAllMaintenanceReports(allDateMaintenance);
      setAllShopReports(allDateShop);
      // Store filtered for display
      setMaintenanceReports(filteredMaintenance);
      setShopReports(filteredShop);
    } catch (error) {
      console.error('Error loading reports:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadReportsForMonth = async () => {
    try {
      const [maintenance, shop] = await Promise.all([
        maintenanceHistoryFirebaseService.getAllMaintenanceHistory(),
        shopHistoryFirebaseService.getAllShopHistory()
      ]);

      const maintCounts: Record<string, number> = {};
      const shopCounts: Record<string, number> = {};
      const repairNoteCounts: Record<string, number> = {};

      maintenance.forEach(report => {
        // Use stored site from report, fall back to current equipment site
        const site = report.site || equipmentData[report.equipmentId]?.site;

        // If siteFilter is 'all', don't filter by site
        // If siteFilter is set but report has no site, include the report (for backward compatibility)
        if (siteFilter && siteFilter !== '' && siteFilter !== 'all' && site && site !== siteFilter) return;

        // If userFilter is 'all', don't filter by user
        if (userFilter && userFilter !== '' && userFilter !== 'all') {
          const selectedUser = users.find(u => u.id === userFilter);
          if (selectedUser && report.createdBy !== selectedUser.username) return;
        }

        const reportDate = format(new Date(report.createdAt), 'yyyy-MM-dd');
        maintCounts[reportDate] = (maintCounts[reportDate] || 0) + 1;

        // Count each repair flag and each note as an individual item so a unit
        // with multiple repairs contributes multiple to the bubble count.
        const m = report.maintenance;
        const repairCount = inspectionRepairs(m).length;
        const noteCount = m.notes && m.notes.trim().length > 0 ? 1 : 0;
        const itemCount = repairCount + noteCount;
        if (itemCount > 0) {
          repairNoteCounts[reportDate] = (repairNoteCounts[reportDate] || 0) + itemCount;
        }
      });

      shop.forEach(report => {
        // Use stored site from report, fall back to current equipment site
        const site = report.site || equipmentData[report.equipmentId]?.site;

        // If siteFilter is 'all', don't filter by site
        // If siteFilter is set but report has no site, include the report (for backward compatibility)
        if (siteFilter && siteFilter !== '' && siteFilter !== 'all' && site && site !== siteFilter) return;

        // If userFilter is 'all', don't filter by user
        if (userFilter && userFilter !== '' && userFilter !== 'all') {
          const selectedUser = users.find(u => u.id === userFilter);
          if (selectedUser && report.createdBy !== selectedUser.username) return;
        }

        const reportDate = format(new Date(report.createdAt), 'yyyy-MM-dd');
        shopCounts[reportDate] = (shopCounts[reportDate] || 0) + 1;
      });

      setMaintenanceCounts(maintCounts);
      setShopCounts(shopCounts);
      setRepairNoteCounts(repairNoteCounts);
    } catch (error) {
      console.error('Error loading reports for month:', error);
    }
  };

  useEffect(() => {
    loadReportsForMonth();
  }, [currentMonth, siteFilter, userFilter]);

  useEffect(() => {
    if (selectedDates.length > 0) {
      loadReportsForDate(selectedDates);
    }
  }, [siteFilter, userFilter]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [equipment, fleetEquipment, allUsers] = await Promise.all([
          equipmentManagementService.getAllEquipment(),
          fleetManagementService.getAllEquipment(),
          userManagementService.getAllUsers()
        ]);
        
        const equipmentMap: Record<string, Equipment> = {};
        equipment.forEach(eq => {
          equipmentMap[eq.id] = eq;
        });
        fleetEquipment.forEach(eq => {
          equipmentMap[eq.id] = eq;
        });
        setEquipmentData(equipmentMap);
        setUsers(allUsers);
      } catch (error) {
        console.error('Error loading data:', error);
      }
    };
    loadData();
  }, []);

  const selectedDateLabel = selectedDates.length === 1
    ? format(selectedDates[0], 'MMM d, yyyy')
    : `${selectedDates.length} dates selected`;

  // Get unique sites from equipment that have reports for the selected date
  const getUniqueSites = () => {
    const siteSet = new Set<string>();
    [...allMaintenanceReports, ...allShopReports].forEach(report => {
      // Use the site stored in the report (at creation time), fall back to current equipment site
      const site = report.site || (equipmentData[report.equipmentId]?.site);
      if (site) {
        siteSet.add(site);
      }
    });
    return Array.from(siteSet).sort();
  };

  // Get unique users who created reports
  const getUniqueUsers = () => {
    const userSet = new Set<string>();
    [...allMaintenanceReports, ...allShopReports].forEach(report => {
      userSet.add(report.createdBy);
    });
    return users.filter(u => userSet.has(u.username)).sort((a, b) => a.name.localeCompare(b.name));
  };

  const renderMaintenanceCard = (report: MaintenanceReport) => {
    const m = report.maintenance;
    const repairItems = inspectionRepairs(m).map(item => item.label);
    const noteText = m.notes?.trim() || '';
    const isExpanded = expandedReport === report.id;
    const eq = equipmentData[report.equipmentId];
    const allocation = report.site || eq?.site || eq?.employee || '';

    return (
      <div key={report.id} className="border-b border-yellow-200 dark:border-yellow-800 last:border-b-0">
        {/* Compressed header — always visible */}
        <button
          type="button"
          onClick={() => setExpandedReport(isExpanded ? null : report.id)}
          className="w-full px-1 py-2 flex items-start justify-between text-left"
        >
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); navigate(`/inventory/equipment/${report.equipmentId}`); }}
                className="text-sm font-medium text-yellow-700 dark:text-yellow-300 hover:text-yellow-500 dark:hover:text-yellow-100"
              >{report.equipmentName}</button>
              <span className="text-xs text-yellow-600 dark:text-yellow-400">{new Date(report.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span className="text-xs text-yellow-600 dark:text-yellow-400">by {report.createdBy}</span>
              {allocation && <span className="text-xs text-blue-600 dark:text-blue-400">{allocation}</span>}
            </div>
            {(m.hours != null || (m.lastServiceHours != null && m.serviceInterval != null)) && (
              <div className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 flex gap-3">
                {m.hours != null && <span><strong>Hours/KM:</strong> {m.hours.toLocaleString()}</span>}
                {m.lastServiceHours != null && m.serviceInterval != null && (
                  <span><strong>Next Service:</strong> {(m.lastServiceHours + m.serviceInterval).toLocaleString()}</span>
                )}
              </div>
            )}
            {repairItems.length > 0 && (
              <div className="text-xs text-red-700 dark:text-red-300 mt-0.5"><strong>Repairs:</strong> {repairItems.join(', ')}</div>
            )}
            {m.generalNotes?.trim() && <div className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"><strong>General Note:</strong> {m.generalNotes}</div>}
            {noteText && (
              <div className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"><strong>Repair (Other):</strong> {noteText}</div>
            )}
          </div>
          {isExpanded ? <ChevronUp className="h-4 w-4 shrink-0 mt-0.5 text-yellow-600 dark:text-yellow-400" /> : <ChevronDown className="h-4 w-4 shrink-0 mt-0.5 text-yellow-600 dark:text-yellow-400" />}
        </button>
        {/* Expanded — full card */}
        {isExpanded && (
          <div className="px-1 pb-2 pt-0">
            <div className="grid grid-cols-2 gap-2 mt-2 text-xs text-gray-700 dark:text-gray-300">
              <div><strong>Hours/KM:</strong> {m.hours || 'N/A'}</div>
              <div><strong>Time:</strong> {new Date(report.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
              {m.lastServicedDate && <div><strong>Last Serviced:</strong> {m.lastServicedDate}</div>}
              {m.lastServiceHours != null && <div><strong>Last Service Hours:</strong> {m.lastServiceHours}</div>}
              {inspectionItems(m).map(f => {
                const val = (m as any)[f.key];
                if (!val || val === 'NA') return null;
                return <div key={f.key} className={val === 'Repair' ? 'text-red-700 dark:text-red-300' : ''}><strong>{f.label}:</strong> {val}</div>;
              })}
            </div>
            <div className="mt-2 pt-2 border-t border-yellow-200 dark:border-yellow-800">
              <InspectionNotes maintenance={m} />
            </div>
          </div>
        )}
      </div>
    );
  };

  const reportHasRepairsOrNotes = (report: MaintenanceReport): boolean => {
    const m = report.maintenance;
    const hasRepairs = inspectionRepairs(m).length > 0;
    return hasRepairs || !!m.notes?.trim();
  };

  // Number of individual repair flags plus notes on a report, so the section
  // header counts repairs rather than units/reports.
  const reportRepairNoteItemCount = (report: MaintenanceReport): number => {
    const m = report.maintenance;
    const repairCount = inspectionRepairs(m).length;
    const noteCount = m.notes && m.notes.trim().length > 0 ? 1 : 0;
    return repairCount + noteCount;
  };

  return (
    <div className="min-h-screen bg-yellow-100 dark:bg-black text-gray-900 dark:text-yellow-100 px-2 sm:px-4 py-4 -mx-2 sm:-mx-4 lg:mx-0 lg:p-2">
      <div className="max-w-5xl mx-auto">
        <div className="grid grid-cols-1 gap-2">
          {/* Repair Alerts Panel */}
          {showRepairAlerts && (
            <div ref={alertPanelRef}>
              <AlertPanel
                alerts={repairAlerts}
                products={Object.values(equipmentData)}
                serviceNotifications={serviceNotifications}
              />
            </div>
          )}

          {/* Calendar */}
          <div className="bg-yellow-200 dark:bg-black border border-yellow-600 rounded-lg shadow-xl dark:shadow-yellow-900/20 dark:shadow-2xl p-2">
            {/* Calendar Header */}
            <div className="flex items-center justify-between mb-6">
              <button
                onClick={handlePreviousMonth}
                className="p-2 text-yellow-600 dark:text-yellow-400 hover:bg-yellow-100 dark:hover:bg-yellow-900 dark:hover:bg-opacity-30 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <h2 className="text-xl font-semibold text-yellow-700 dark:text-yellow-300">
                {format(currentMonth, 'MMMM yyyy')}
              </h2>
              <button
                onClick={handleNextMonth}
                className="p-2 text-yellow-600 dark:text-yellow-400 hover:bg-yellow-100 dark:hover:bg-yellow-900 dark:hover:bg-opacity-30 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* Week Days */}
            <div className="grid grid-cols-7 gap-2 mb-2">
              {weekDays.map(day => (
                <div key={day} className="text-center text-xs font-medium text-yellow-700 dark:text-yellow-600 py-2">
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Days */}
            <div className="grid grid-cols-7 gap-2">
              {days.map((day, index) => {
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const isSelected = selectedDates.some(d => isSameDay(day, d));
                const isTodayDate = isToday(day);
                const dateKey = formatDateKey(day);
                const maintCount = maintenanceCounts[dateKey] || 0;
                const shopCount = shopCounts[dateKey] || 0;
                const repairNoteCount = repairNoteCounts[dateKey] || 0;

                return (
                  <button
                    key={index}
                    onClick={(event) => handleDateClick(day, event)}
                    className={`
                      relative p-2 text-sm rounded-lg border transition-all
                      ${isCurrentMonth ? 'text-gray-800 dark:text-yellow-100' : 'text-yellow-600 dark:text-yellow-700'}
                      ${!isCurrentMonth ? 'opacity-50' : ''}
                      ${isTodayDate && !isSelected ? 'border-yellow-500 dark:border-yellow-400' : (!isTodayDate && !isSelected ? 'border-yellow-600 dark:border-yellow-800' : '')}
                      ${isSelected ? 'bg-green-200 dark:bg-green-900 dark:bg-opacity-50 border-green-500' : 'hover:bg-yellow-100 dark:hover:bg-yellow-900 dark:hover:bg-opacity-30'}
                    `}
                  >
                    <div className="text-center relative">
                      {format(day, 'd')}
                      {maintCount > 0 && (
                        <div className="absolute -top-1 -left-1 bg-orange-600 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                          {maintCount}
                        </div>
                      )}
                      {shopCount > 0 && (
                        <div className="absolute -top-1 left-1/2 transform -translate-x-1/2 bg-blue-600 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                          {shopCount}
                        </div>
                      )}
                      {repairNoteCount > 0 && (
                        <div className="absolute -top-1 -right-1 bg-red-600 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                          {repairNoteCount}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reports section — always visible, menu button matches timesheet style */}
          <div className="bg-yellow-200 dark:bg-black border border-yellow-600 rounded-lg shadow-xl dark:shadow-yellow-900/20 dark:shadow-2xl p-2">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-lg font-semibold text-yellow-700 dark:text-yellow-300">
                  {selectedDates.length > 0 ? `Shop Reports for ${selectedDateLabel}` : 'Shop Reports'}
                </h3>
                <div className="relative" ref={menuRef}>
                  <button
                    onClick={() => setShowMenu(v => !v)}
                    className="p-1.5 rounded-lg bg-yellow-300 dark:bg-yellow-800 text-yellow-900 dark:text-yellow-100 hover:bg-yellow-400 dark:hover:bg-yellow-700 transition-colors"
                    title="More actions"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                  {showMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                      <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-gray-900 border border-yellow-300 dark:border-yellow-700 rounded-lg shadow-lg z-50 py-1">
                        <button
                          onClick={() => {
                            setShowMenu(false);
                            if (!showServiceView) loadServiceData();
                            setShowServiceView(v => !v);
                            setShowAnalysis(false);
                            // Clear highlighted day and filters when showing the service view
                            if (!showServiceView) {
                              setSelectedDates([]);
                              setLastSelectedDate(null);
                              setSiteFilter('');
                              setUserFilter('');
                            }
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-gray-800 dark:text-yellow-100 hover:bg-yellow-50 dark:hover:bg-yellow-900/40"
                        >
                          {showServiceView ? 'Close Service' : 'Service'}
                        </button>
                        <button
                          onClick={() => {
                            setShowMenu(false);
                            if (showAnalysis) { setShowAnalysis(false); } else { handleGenerateReport(); }
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-gray-800 dark:text-yellow-100 hover:bg-yellow-50 dark:hover:bg-yellow-900/40"
                        >
                          {showAnalysis ? 'Close Analysis' : 'Analysis'}
                        </button>
                        <button
                          onClick={() => {
                            setShowMenu(false);
                            if (!showRepairList) loadRepairList();
                            setShowRepairList(v => !v);
                            setShowServiceView(false);
                            setShowAnalysis(false);
                            // Clear highlighted day and filters when showing the repair list
                            if (!showRepairList) {
                              setSelectedDates([]);
                              setLastSelectedDate(null);
                              setSiteFilter('');
                              setUserFilter('');
                            }
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-gray-800 dark:text-yellow-100 hover:bg-yellow-50 dark:hover:bg-yellow-900/40"
                        >
                          {showRepairList ? 'Close Repair List' : 'Repair List'}
                        </button>
                        <button
                          onClick={() => {
                            setShowMenu(false);
                            setSelectedDates([]);
                            setMaintenanceReports([]);
                            setShopReports([]);
                            setShowAnalysis(false);
                            setAnalysisResults(null);
                            setShowServiceView(false);
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-gray-800 dark:text-yellow-100 hover:bg-yellow-50 dark:hover:bg-yellow-900/40"
                        >
                          Clear Selection
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
              {selectedDates.length === 0 && (
                <p className="text-yellow-700 dark:text-yellow-600">Click on a date in the calendar to view reports.</p>
              )}
          {selectedDates.length > 0 && (
            <div>

              {/* Filter Dropdowns */}
              <div className="grid grid-cols-2 gap-2 mb-6">
                <div>
                  <label className="block text-sm font-medium text-yellow-700 dark:text-yellow-600 mb-2">
                    Site
                  </label>
                  <select
                    value={siteFilter}
                    onChange={(e) => {
                      setSiteFilter(e.target.value);
                      setUserFilter('');
                    }}
                    className="w-full px-3 py-2 bg-yellow-200 dark:bg-black border border-yellow-400 dark:border-yellow-700 rounded-lg text-gray-900 dark:text-yellow-100 focus:outline-none focus:border-yellow-400"
                  >
                    <option value="">None</option>
                    <option value="all">All</option>
                    {getUniqueSites().map(site => (
                      <option key={site} value={site}>{site}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-yellow-700 dark:text-yellow-600 mb-2">
                    User
                  </label>
                  <select
                    value={userFilter}
                    onChange={(e) => {
                      setUserFilter(e.target.value);
                      setSiteFilter('');
                    }}
                    className="w-full px-3 py-2 bg-yellow-200 dark:bg-black border border-yellow-400 dark:border-yellow-700 rounded-lg text-gray-900 dark:text-yellow-100 focus:outline-none focus:border-yellow-400"
                  >
                    <option value="">None</option>
                    <option value="all">All</option>
                    {getUniqueUsers().map(user => (
                      <option key={user.id} value={user.id}>{user.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Analysis Results */}
              {showAnalysis && analysisResults && (
                <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-300 dark:border-blue-700 rounded-lg p-4 mb-6">
                  <div className="flex items-start justify-between mb-4">
                    <h4 className="text-lg font-semibold text-blue-800 dark:text-blue-300">
                      Analysis for {analysisResults.dateRange}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowAnalysis(false)}
                      className="text-blue-800 dark:text-blue-300 hover:text-blue-600 dark:hover:text-blue-100 p-0.5"
                      aria-label="Close analysis"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-800 dark:text-blue-300">{analysisResults.totalMaintenanceReports}</div>
                      <div className="text-sm text-blue-600 dark:text-blue-400">Total Inspection Reports</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-800 dark:text-blue-300">{analysisResults.totalShopReports}</div>
                      <div className="text-sm text-blue-600 dark:text-blue-400">Total Shop Reports</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-800 dark:text-blue-300">{analysisResults.totalRepairsAndNotes}</div>
                      <div className="text-sm text-blue-600 dark:text-blue-400">Repairs & Notes</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-blue-800 dark:text-blue-300">{Object.keys(analysisResults.groupedByEquipment || {}).length}</div>
                      <div className="text-sm text-blue-600 dark:text-blue-400">Units with Issues</div>
                    </div>
                  </div>

                  {analysisResults.groupedByEquipment && Object.keys(analysisResults.groupedByEquipment).length > 0 && (
                    <div className="mb-4">
                      <h5 className="font-semibold text-blue-700 dark:text-blue-400 mb-2">Units with Repairs & Notes ({Object.keys(analysisResults.groupedByEquipment).length})</h5>
                      <div className="space-y-2">
                        {Object.entries(analysisResults.groupedByEquipment).map(([equipment, items]) => (
                          <div key={equipment} className="text-sm">
                            <div className="font-medium text-gray-900 dark:text-yellow-100 mb-1">{equipment}</div>
                            <ul className="ml-4 space-y-1">
                              {(items as Array<{ item: string; type: 'repair' | 'note'; date: string; user: string }>).map((item, index) => (
                                <li key={index} className="text-gray-700 dark:text-gray-300">
                                  {item.type === 'repair' ? 'Repair: ' : 'Note: '}{item.item} <span className="italic text-gray-400 dark:text-gray-500">({item.date} by {item.user})</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mb-4">
                    <h5 className="font-semibold text-blue-700 dark:text-blue-400 mb-2">Reports by Equipment</h5>
                    <div className="space-y-1">
                      {Object.entries(analysisResults.reportsByEquipment).map(([equipment, count]) => (
                        <div key={equipment} className="flex justify-between text-sm text-gray-700 dark:text-gray-300">
                          <span>{equipment}</span>
                          <span>{String(count)} report(s)</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h5 className="font-semibold text-blue-700 dark:text-blue-400 mb-2">Reports by User</h5>
                    <div className="space-y-1">
                      {Object.entries(analysisResults.reportsByUser).map(([user, count]) => (
                        <div key={user} className="flex justify-between text-sm text-gray-700 dark:text-gray-300">
                          <span>{user}</span>
                          <span>{String(count)} report(s)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {loading ? (
                <div className="text-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-yellow-600 dark:border-yellow-400 mx-auto mb-4"></div>
                  <div className="text-sm text-yellow-600 dark:text-yellow-400">Loading reports...</div>
                </div>
              ) : (
                <>
                  {/* Maintenance Reports — inspections with no repairs or notes */}
                  {(() => {
                    const cleanReports = maintenanceReports.filter(r => !reportHasRepairsOrNotes(r));
                    const flaggedReports = maintenanceReports.filter(r => reportHasRepairsOrNotes(r));
                    return (
                      <>
                        {cleanReports.length > 0 && (siteFilter || userFilter) && (
                          <div className="mb-6">
                            <button
                              type="button"
                              onClick={() => setMaintenanceListCollapsed(v => !v)}
                              className="w-full flex items-center justify-between mb-3 pb-2 border-b border-yellow-300 dark:border-yellow-700 text-left"
                            >
                              <h4 className="text-base font-semibold text-yellow-700 dark:text-yellow-300 flex items-center gap-2">
                                <Wrench className="h-4 w-4" />
                                Inspection Reports ({cleanReports.length})
                              </h4>
                              {maintenanceListCollapsed ? <ChevronDown className="h-4 w-4 text-yellow-600 dark:text-yellow-400" /> : <ChevronUp className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />}
                            </button>
                            {!maintenanceListCollapsed && (
                              <div>
                                {cleanReports.map(renderMaintenanceCard)}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Inspections with repairs or notes */}
                        {flaggedReports.length > 0 && (siteFilter || userFilter) && (
                          <div className="mb-6 pt-4 border-t border-yellow-300 dark:border-yellow-700">
                            <button
                              type="button"
                              onClick={() => setRepairsListCollapsed(v => !v)}
                              className="w-full flex items-center justify-between mb-3 pb-2 border-b border-red-300 dark:border-red-800 text-left"
                            >
                              <h4 className="text-base font-semibold text-red-700 dark:text-red-400 flex items-center gap-2">
                                <Wrench className="h-4 w-4" />
                                Repairs &amp; Notes ({flaggedReports.reduce((sum, r) => sum + reportRepairNoteItemCount(r), 0)})
                              </h4>
                              {repairsListCollapsed ? <ChevronDown className="h-4 w-4 text-red-600 dark:text-red-400" /> : <ChevronUp className="h-4 w-4 text-red-600 dark:text-red-400" />}
                            </button>
                            {!repairsListCollapsed && (
                              <div>
                                {flaggedReports.map(renderMaintenanceCard)}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* Shop Reports */}
                  {shopReports.length > 0 && (siteFilter || userFilter) && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShopListCollapsed(v => !v)}
                        className="w-full flex items-center justify-between mb-3 pb-2 border-b border-yellow-300 dark:border-yellow-700 text-left"
                      >
                        <h4 className="text-base font-semibold text-yellow-700 dark:text-yellow-300 flex items-center gap-2">
                          <FileText className="h-4 w-4" />
                          Shop Reports ({shopReports.length})
                        </h4>
                        {shopListCollapsed ? <ChevronDown className="h-4 w-4 text-yellow-600 dark:text-yellow-400" /> : <ChevronUp className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />}
                      </button>
                      {!shopListCollapsed && (
                      <div>
                        {shopReports.map(report => {
                          const isExpanded = expandedShopReport === report.id;
                          return (
                          <div key={report.id} className="border-b border-yellow-200 dark:border-yellow-800 last:border-b-0">
                            {/* Compressed header */}
                            <button
                              type="button"
                              onClick={() => setExpandedShopReport(isExpanded ? null : (report.id ?? null))}
                              className="w-full px-1 py-2 flex items-start justify-between text-left"
                            >
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); navigate(`/inventory/equipment/${report.equipmentId}`); }}
                                    className="text-sm font-medium text-yellow-700 dark:text-yellow-300 hover:text-yellow-500 dark:hover:text-yellow-100"
                                  >{report.equipmentName}</button>
                                  <span className="text-xs text-yellow-600 dark:text-yellow-400">{new Date(report.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                  <span className="text-xs text-yellow-600 dark:text-yellow-400">by {report.createdBy}</span>
                                  {report.site && <span className="text-xs text-blue-600 dark:text-blue-400">{report.site}</span>}
                                </div>
                                {serviceLabel(report) && (
                                  <div className="text-xs mt-0.5 text-gray-600 dark:text-gray-400">
                                    {serviceLabel(report)}
                                  </div>
                                )}
                                {(report.servicedAt != null || report.nextServiceAt != null) && (
                                  <div className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 flex gap-3">
                                    {report.servicedAt != null && <span><strong>Serviced At:</strong> {report.servicedAt.toLocaleString()}</span>}
                                    {report.nextServiceAt != null && <span><strong>Next Service:</strong> {report.nextServiceAt.toLocaleString()}</span>}
                                  </div>
                                )}
                                {report.notes && (
                                  <div className="text-xs text-gray-600 dark:text-gray-400 mt-0.5"><strong>Note:</strong> {report.notes}</div>
                                )}
                              </div>
                              {isExpanded ? <ChevronUp className="h-4 w-4 shrink-0 mt-0.5 text-yellow-600 dark:text-yellow-400" /> : <ChevronDown className="h-4 w-4 shrink-0 mt-0.5 text-yellow-600 dark:text-yellow-400" />}
                            </button>
                            {/* Expanded full card */}
                            {isExpanded && (
                              <div className="px-1 pb-2 pt-0">
                                <div className="grid grid-cols-2 gap-2 mt-2 text-xs text-gray-700 dark:text-gray-300">
                                  <div><strong>Serviced Date:</strong> {report.lastServicedDate || 'N/A'}</div>
                                  <div><strong>Serviced At:</strong> {report.servicedAt?.toLocaleString() ?? report.lastServiceHours ?? 'N/A'}</div>
                                  {report.nextServiceAt != null && (
                                    <div>
                                      <strong>Next Service:</strong> {report.nextServiceAt.toLocaleString()} hrs
                                    </div>
                                  )}
                                  {serviceLabel(report) && (
                                    <div>
                                      <strong>Serviced:</strong> {serviceLabel(report)}
                                    </div>
                                  )}
                                </div>
                                {report.notes && (
                                  <div className="mt-2 pt-2 border-t border-yellow-200 dark:border-yellow-800 text-xs text-gray-700 dark:text-gray-300">
                                    <strong>Notes:</strong> {report.notes}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          );
                        })}
                      </div>
                      )}
                    </div>
                  )}

                  {maintenanceReports.length === 0 && shopReports.length === 0 && null}
                </>
              )}
            </div>
          )}
          </div>

          {/* Repair List Panel */}
          {showRepairList && (
            <div className="bg-yellow-200 dark:bg-black border border-yellow-600 rounded-lg shadow-xl dark:shadow-yellow-900/20 dark:shadow-2xl p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-yellow-700 dark:text-yellow-300">Repair List</h3>
                <div className="flex items-center gap-3">
                  <button onClick={() => loadRepairList()} className="text-xs text-yellow-600 dark:text-yellow-400 hover:underline">Refresh</button>
                  <button
                    type="button"
                    onClick={() => setShowRepairList(false)}
                    className="text-yellow-700 dark:text-yellow-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    aria-label="Close repair list"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4 text-xs text-yellow-700 dark:text-yellow-300">
                <label className="space-y-1">
                  <span>Date order</span>
                  <select value={repairFilters.dateOrder} onChange={event => setRepairFilters(prev => ({ ...prev, dateOrder: event.target.value as RepairListFilters['dateOrder'] }))} className="block w-full rounded border border-yellow-600 bg-yellow-100 dark:bg-black px-2 py-1.5">
                    <option value="newest">Newest to oldest</option>
                    <option value="oldest">Oldest to newest</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span>Reported by</span>
                  <select value={repairFilters.reporter} onChange={event => setRepairFilters(prev => ({ ...prev, reporter: event.target.value }))} className="block w-full rounded border border-yellow-600 bg-yellow-100 dark:bg-black px-2 py-1.5">
                    <option value="">All users</option>
                    {[...new Set(repairListItems.flatMap(item => item.reports.map(report => report.createdBy)))].sort().map(reporter => <option key={reporter} value={reporter}>{reporter}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span>Category</span>
                  <select value={repairFilters.category} onChange={event => setRepairFilters(prev => ({ ...prev, category: event.target.value }))} className="block w-full rounded border border-yellow-600 bg-yellow-100 dark:bg-black px-2 py-1.5">
                    <option value="">All categories</option>
                    {[...new Set(repairListItems.map(item => item.category))].sort().map(category => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span>Report frequency</span>
                  <select value={repairFilters.frequency} onChange={event => setRepairFilters(prev => ({ ...prev, frequency: event.target.value as RepairListFilters['frequency'] }))} className="block w-full rounded border border-yellow-600 bg-yellow-100 dark:bg-black px-2 py-1.5">
                    <option value="all">All repairs</option>
                    <option value="repeated">Reported multiple times</option>
                    <option value="once">Reported once</option>
                  </select>
                </label>
              </div>
              <button type="button" onClick={() => setRepairFilters({ dateOrder: 'newest', reporter: '', category: '', frequency: 'all' })} className="mb-4 text-xs text-yellow-700 dark:text-yellow-300 hover:underline">Clear filters</button>
              <hr className="mb-4 border-yellow-600 dark:border-yellow-800" />
              {repairListLoading ? (
                <div className="text-center py-6"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-yellow-600 dark:border-yellow-400 mx-auto"></div></div>
              ) : repairListItems.length === 0 ? (
                <p className="text-xs text-yellow-600 dark:text-yellow-400">No repair items or notes found.</p>
              ) : (() => {
                const isItemChecked = (item: RepairListItem) => item.itemIds.every(id => checkedRepairItems[id]);
                const matching = repairListItems.filter(item => matchesRepairFilters(item, repairFilters))
                  .sort((a, b) => (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * (repairFilters.dateOrder === 'oldest' ? 1 : -1));
                const unchecked = matching.filter(item => !isItemChecked(item));
                const checked = matching.filter(item => isItemChecked(item));
                const renderItem = (item: RepairListItem, isChecked: boolean) => (
                  <div
                    key={item.id}
                    onClick={() => handleToggleRepairItem(item)}
                    className={`flex items-start gap-3 py-2.5 cursor-pointer rounded-md px-1 -mx-1 transition-colors hover:bg-yellow-100 dark:hover:bg-yellow-900/30 ${isChecked ? 'opacity-50' : ''}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); navigate(`/inventory/equipment/${item.equipmentId}`); }}
                          className={`text-sm font-medium bg-transparent border-0 p-0 m-0 cursor-pointer text-left truncate ${
                            isChecked
                              ? 'line-through text-gray-500 dark:text-gray-500'
                              : 'text-yellow-700 dark:text-yellow-300 hover:text-yellow-500 dark:hover:text-yellow-100'
                          }`}
                        >
                          {item.equipmentName}
                        </button>
                        <span className="text-xs text-yellow-600 dark:text-yellow-400">{new Date(item.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                        <span className="text-xs text-yellow-600 dark:text-yellow-400">by {item.createdBy}</span>
                        {item.site && <span className="text-xs text-blue-600 dark:text-blue-400">{item.site}</span>}
                        <span className="text-xs text-gray-500 dark:text-gray-400">{item.category}</span>
                      </div>
                      <div className={`text-sm mt-0.5 ${isChecked ? 'text-gray-500 line-through' : 'text-gray-700 dark:text-gray-300'}`}>
                        {item.type === 'note' && <span className="font-medium">Repair (Other): </span>}
                        {item.field}
                        {item.itemIds.length > 1 && (
                          <span className="ml-1.5 text-xs text-gray-500 dark:text-gray-400">×{item.itemIds.length}</span>
                        )}
                        {isChecked && checkedRepairItems[item.id] && (
                          <span className="ml-2 text-xs italic text-gray-500 dark:text-gray-500">resolved by {checkedRepairItems[item.id].checkedBy}</span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleToggleRepairItem(item); }}
                      className="mt-0.5 flex-shrink-0 p-1 text-yellow-600 dark:text-yellow-400 hover:text-yellow-500 sm:hidden"
                      title={isChecked ? 'Mark as unresolved' : 'Resolve'}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                );
                return (
                  <div>
                    {unchecked.length === 0 && (
                      <p className="text-sm text-yellow-700 dark:text-yellow-300 italic">{matching.length === 0 ? 'No repair items match these filters.' : 'No pending repairs match these filters. Matching resolved repairs are below.'}</p>
                    )}
                    <div className="divide-y divide-yellow-300 dark:divide-yellow-900">
                      {unchecked.map(item => renderItem(item, false))}
                    </div>
                    {checked.length > 0 && (
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={() => setShowResolvedRepairs(v => !v)}
                          className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                        >
                          {showResolvedRepairs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          Resolved ({checked.length})
                        </button>
                        {showResolvedRepairs && (
                          <div className="divide-y divide-yellow-300 dark:divide-yellow-900 mt-1">
                            {checked.map(item => renderItem(item, true))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Service View Panel */}
          {showServiceView && (
            <div className="bg-yellow-200 dark:bg-black border border-yellow-600 rounded-lg shadow-xl dark:shadow-yellow-900/20 dark:shadow-2xl p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-yellow-700 dark:text-yellow-300">Service List</h3>
                <button
                  type="button"
                  onClick={() => setShowServiceView(false)}
                  className="text-yellow-700 dark:text-yellow-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                  aria-label="Close service list"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <label className="flex items-center gap-2 mb-4 text-sm text-yellow-700 dark:text-yellow-300">
                Sort by
                <select
                  value={serviceSort}
                  onChange={event => setServiceSort(event.target.value as 'urgency' | 'category')}
                  className="rounded border border-yellow-600 bg-yellow-100 dark:bg-black px-2 py-1"
                >
                  <option value="urgency">Service urgency</option>
                  <option value="category">Category / unit name</option>
                </select>
              </label>
              {serviceSort === 'urgency' && <p className="mb-3 text-xs text-gray-500 dark:text-gray-400">Overdue first, then due soon, then least percentage of the interval remaining. Units without a baseline appear last.</p>}
              {serviceLoading ? (
                <p className="text-xs text-yellow-600 dark:text-yellow-400">Loading service data...</p>
              ) : (
                <>
                  {serviceSort === 'urgency' && renderServiceGroups([...heavyEquipmentList, ...fleetEquipmentList])}
                  {/* Heavy Equipment */}
                  {serviceSort === 'category' && heavyEquipmentList.length > 0 && (
                    <div className="mb-6">
                      <div className="space-y-3">
                        {renderServiceGroups(heavyEquipmentList)}
                      </div>
                    </div>
                  )}
                  {/* Fleet */}
                  {serviceSort === 'category' && fleetEquipmentList.length > 0 && (
                    <div>
                      <div className="space-y-3">
                        {renderServiceGroups(fleetEquipmentList)}
                      </div>
                    </div>
                  )}
                  {heavyEquipmentList.length === 0 && fleetEquipmentList.length === 0 && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">No equipment with service intervals configured.</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Service card prompt shown whenever a repair or note is cleared */}
      {resolveTarget && user && (
        <ResolveRepairModal
          target={resolveTarget}
          user={user}
          onCancel={() => setResolveTarget(null)}
          onConfirm={handleResolveConfirmed}
        />
      )}
    </div>
  );
}

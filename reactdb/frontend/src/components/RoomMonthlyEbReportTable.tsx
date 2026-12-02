import { useEffect, useMemo, useState } from 'react';
import { apiService } from '../api';
import './RoomMonthlyEbReportTable.css';

interface RoomOption {
  id: number;
  number: string;
}

interface TenantSplit {
  tenantChargeId: number;
  tenantId: number;
  tenantName: string;
  tenantPhone: string;
  splitUnits: number;
  splitPercentage: number;
  splitCharge: number;
  checkInDate: string | null;
  checkOutDate: string | null;
  occupancyDaysInMonth: number;
  totalDaysInMonth: number;
  status: string;
}

interface RoomMonthlyEbRecord {
  serviceConsumptionId: number;
  serviceAllocId: number;
  roomId: number;
  roomNumber: string;
  beds?: number;
  roomType?: string;
  serviceId: number;
  serviceName: string;
  meterNo: string;
  readingTakenDate: string;
  startingReading: number;
  endingReading: string;
  unitsConsumed: number;
  unitRate: number;
  totalAmount: number;
  activeTenants?: string[];
  tenants: TenantSplit[];
}

interface Props {
  selectedMonth: string;
  roomOptions: RoomOption[];
  refreshKey?: number;
}

export default function RoomMonthlyEbReportTable({ selectedMonth, roomOptions, refreshKey = 0 }: Props): JSX.Element {
  const [selectedRoomId, setSelectedRoomId] = useState<number>(0);
  const [records, setRecords] = useState<RoomMonthlyEbRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRoomIds, setExpandedRoomIds] = useState<Record<number, boolean>>({});
  const [collapsedCategories, setCollapsedCategories] = useState<{ shop: boolean; residential: boolean }>({
    shop: true,
    residential: true
  });

  const parsedMonth = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    return { year, month };
  }, [selectedMonth]);

  const fetchReport = async () => {
    if (!parsedMonth.year || !parsedMonth.month) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const response = await apiService.getRoomMonthlyEbReport(
        parsedMonth.year,
        parsedMonth.month,
        selectedRoomId || undefined
      );

      setRecords(response.data?.data || []);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to load room monthly EB report';
      setError(errorMsg);
      console.error('Error loading room monthly EB report:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedRoomId(0);
  }, [parsedMonth.year, parsedMonth.month]);

  useEffect(() => {
    if (selectedRoomId !== 0 && !roomOptions.some((room) => room.id === selectedRoomId)) {
      setSelectedRoomId(0);
    }
  }, [roomOptions, selectedRoomId]);

  useEffect(() => {
    fetchReport();
  }, [parsedMonth.year, parsedMonth.month, selectedRoomId, refreshKey]);

  const getActiveTenants = (tenants: TenantSplit[]): string => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeNames = tenants
      .filter((tenant) => {
        if (tenant.tenantId <= 0 || tenant.status?.toLowerCase() === 'consumption') {
          return false;
        }

        if (!tenant.checkOutDate) {
          return true;
        }

        const checkOut = new Date(tenant.checkOutDate);
        if (Number.isNaN(checkOut.getTime())) {
          return false;
        }

        checkOut.setHours(0, 0, 0, 0);
        return checkOut >= today;
      })
      .map((tenant) => tenant.tenantName)
      .filter(Boolean);

    return activeNames.join(', ');
  };

  const getRoomCategory = (record: RoomMonthlyEbRecord): 'shop' | 'residential' => {
    if (typeof record.beds === 'number') {
      return record.beds === 0 ? 'shop' : 'residential';
    }

    return (record.roomType || '').toLowerCase() === 'shop' ? 'shop' : 'residential';
  };

  const categorizedRecords = useMemo(() => {
    return records.reduce(
      (acc, record) => {
        const category = getRoomCategory(record);
        acc[category].push(record);
        return acc;
      },
      {
        shop: [] as RoomMonthlyEbRecord[],
        residential: [] as RoomMonthlyEbRecord[]
      }
    );
  }, [records]);

  const toggleCategory = (category: 'shop' | 'residential') => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [category]: !prev[category]
    }));
  };

  const toggleRoomDetails = (roomId: number) => {
    setExpandedRoomIds((prev) => ({
      ...prev,
      [roomId]: !prev[roomId]
    }));
  };

  const renderRecordCard = (record: RoomMonthlyEbRecord, isShop: boolean): JSX.Element => {
    const tenantDetails = record.tenants.filter(
      (tenant) => tenant.tenantId > 0 && tenant.status?.toLowerCase() !== 'consumption'
    );
    const activeTenants = record.activeTenants
      ? record.activeTenants.join(', ')
      : getActiveTenants(tenantDetails);
    const hasConsumptionCharge = Number(record.totalAmount || 0) > 0;
    const activeTenantLabel = activeTenants || (hasConsumptionCharge ? 'No active tenant' : 'Vacant');
    const isVacant = !activeTenants && !hasConsumptionCharge;
    const isExpanded = Boolean(expandedRoomIds[record.serviceConsumptionId]);

    return (
      <div
        key={record.serviceConsumptionId}
        className={`eb-report-card ${isShop ? 'eb-report-card-shop' : 'eb-report-card-residential'} ${isVacant ? 'eb-report-card-vacant' : ''} ${isExpanded ? 'eb-report-card-expanded' : 'eb-report-card-collapsed'}`}
        onClick={() => toggleRoomDetails(record.serviceConsumptionId)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            toggleRoomDetails(record.serviceConsumptionId);
          }
        }}
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
      >
        <div className="eb-report-card-head">
          <div className="eb-report-room-summary">
            <div className="eb-report-room-title">
              <span className="eb-report-room-label">Room</span>
              <strong>{record.roomNumber}</strong>
            </div>
            <span className={`eb-report-category-badge ${isShop ? 'eb-report-category-shop' : 'eb-report-category-residential'}`}>
              {isShop ? 'Shop' : 'Residential'}
            </span>
            <span className="eb-report-service-name">{record.serviceName}</span>
            <div className={`eb-report-active-tenant ${activeTenants ? 'has-active-tenant' : 'no-active-tenant'}`}>
              <span>Active Tenant</span>
              <strong>{activeTenantLabel}</strong>
            </div>
            <div className="eb-report-total">
              <span>Total</span>
              <strong>₹{Number(record.totalAmount || 0).toFixed(2)}</strong>
            </div>
            {record.tenants.length === 0 && (
              <span className="eb-report-vacant-badge">Vacant</span>
            )}
          </div>
          <div className="eb-report-card-toggle">
            <span className="eb-report-meter">
              <span>Meter</span>
              <strong>{record.meterNo}</strong>
            </span>
            <span className="eb-report-card-expand-indicator">
              {isExpanded ? 'Hide details' : 'View details'}
              <span aria-hidden="true">{isExpanded ? '⌃' : '⌄'}</span>
            </span>
          </div>
        </div>

        {isExpanded && (
          <>
            <div className="eb-report-metrics">
              <span className="eb-report-metric">
                <span className="eb-report-metric-label">Reading Date:</span>
                <strong className="eb-report-metric-value">{new Date(record.readingTakenDate).toLocaleDateString()}</strong>
              </span>
              <span className="eb-report-metric">
                <span className="eb-report-metric-label">Start:</span>
                <strong className="eb-report-metric-value">{record.startingReading}</strong>
              </span>
              <span className="eb-report-metric">
                <span className="eb-report-metric-label">End:</span>
                <strong className="eb-report-metric-value">{String(record.endingReading).trim()}</strong>
              </span>
              <span className="eb-report-metric">
                <span className="eb-report-metric-label">Units:</span>
                <strong className="eb-report-metric-value">{record.unitsConsumed}</strong>
              </span>
              <span className="eb-report-metric">
                <span className="eb-report-metric-label">Rate:</span>
                <strong className="eb-report-metric-value">₹{Number(record.unitRate || 0).toFixed(2)}/unit</strong>
              </span>
            </div>

          </>
        )}
      </div>
    );
  };

  return (
    <div className="eb-report-section">
      <div className="eb-report-header">
        <h3>Room-Wise Monthly EB Report</h3>
        <div className="eb-report-filters">
          <label>Room:</label>
          <select
            value={selectedRoomId}
            onChange={(e) => setSelectedRoomId(parseInt(e.target.value, 10) || 0)}
          >
            <option value={0}>All Rooms</option>
            {roomOptions.map((room) => (
              <option key={room.id} value={room.id}>
                Room {room.number}
              </option>
            ))}
          </select>
          <button type="button" onClick={fetchReport} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div className="message error">{error}</div>}

      {loading ? (
        <div className="eb-report-loading">Loading monthly report...</div>
      ) : records.length === 0 ? (
        <div className="eb-report-empty">No monthly EB records found for this selection.</div>
      ) : (
        <div className="eb-report-list">
          {categorizedRecords.shop.length > 0 && (
            <div className="eb-report-category-section">
              <button
                type="button"
                className="eb-report-category-header eb-report-category-header-shop"
                onClick={() => toggleCategory('shop')}
                aria-expanded={!collapsedCategories.shop}
              >
                <span>{collapsedCategories.shop ? '▶' : '▼'} Shop Rooms ({categorizedRecords.shop.length})</span>
              </button>
              {!collapsedCategories.shop && (
                <div className="eb-report-category-list">
                  {categorizedRecords.shop.map((record) => renderRecordCard(record, true))}
                </div>
              )}
            </div>
          )}

          {categorizedRecords.residential.length > 0 && (
            <div className="eb-report-category-section">
              <button
                type="button"
                className="eb-report-category-header eb-report-category-header-residential"
                onClick={() => toggleCategory('residential')}
                aria-expanded={!collapsedCategories.residential}
              >
                <span>{collapsedCategories.residential ? '▶' : '▼'} Residential Rooms ({categorizedRecords.residential.length})</span>
              </button>
              {!collapsedCategories.residential && (
                <div className="eb-report-category-list">
                  {categorizedRecords.residential.map((record) => renderRecordCard(record, false))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useState, useEffect } from 'react';
import { apiService, getRentalPaymentProofUrl } from '../api';
import { useAuth } from './AuthContext';
import LoadingSpinner from './LoadingSpinner';
import TransactionManagement from './TransactionManagement';
import PaymentTracking from './PaymentTracking';
import './RentalCollectionDetails.css';

interface OccupancyInfo {
  occupancyId: number;
  tenantId: number;
  tenantName: string;
  roomNumber: string;
  rentFixed: number;
  proRataRent: number;
  totalRentReceived: number;
  totalCharges: number;
  paymentRecordsCount: number;
  lastPaymentDate: string | null;
  checkInDate: string;
  checkOutDate: string | null;
}

interface MonthlyPaymentStatus {
  occupancyId: number;
  tenantId: number;
  tenantName: string;
  tenantPhone: string | null;
  roomNumber: string;
  rentFixed: number;
  rentReceivedOn: string | null;
  rentReceived: number;
  charges: number;
  receivedCharges: number;
  month: number;
  year: number;
  checkInDate: string;
  checkOutDate: string | null;
  screenshotUrl: string | null;
  folder: string | null;
  modeOfPayment?: string | null;
  paymentStatus: 'paid' | 'partial' | 'pending' | 'merged';
  proRataRent: number;
  rentBalance: number;
  occupancyDays: number;
  reviewDecision: TenantReviewDecision;
  reviewComment: string | null;
  reviewVerifiedBy: string | null;
  reviewVerifiedOn: string | null;
}

type TenantReviewDecision = 'approved' | 'rejected' | null;
type PaymentStatusFilter = 'paid' | 'pending' | 'partial' | 'merged' | 'approved' | 'rejected' | null;

interface TenantReviewState {
  decision: TenantReviewDecision;
  comment: string;
}

interface RentalRecord {
  id: number;
  occupancyId: number;
  tenantId: number;
  tenantName: string;
  roomNumber: string;
  rentFixed: number;
  rentReceivedOn: string;
  rentReceived: number;
  charges: number;
  rentBalance: number;
  modeOfPayment: string | null;
  screenshotUrl: string | null;
  folder: string | null;
  createdDate: string;
  updatedDate: string | null;
}

interface OccupancyOption {
  id: number;
  label: string;
  roomNumber: string;
}

interface FormData {
  rentFixed: string;
  rentReceived: string;
  charges: string;
  modeOfPayment: string;
  rentReceivedOn: string;
  screenshot: File | null;
}

interface DailyRoomCollection {
  occupancyId: number;
  tenantName: string;
  roomNumber: string;
  paymentDate: string;
  collectedAmount: number;
}

function getDefaultMonthValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function MonthlyRoomCollectionTable({
  balances,
  collections,
  selectedOccupancyId
}: {
  balances: MonthlyPaymentStatus[];
  collections: DailyRoomCollection[];
  selectedOccupancyId: string;
}) {
  const filteredBalances = selectedOccupancyId === 'all'
    ? balances
    : balances.filter((payment) => String(payment.occupancyId) === selectedOccupancyId);
  const filteredCollections = selectedOccupancyId === 'all'
    ? collections
    : collections.filter((collection) => String(collection.occupancyId) === selectedOccupancyId);
  const balancesByOccupancy = new Map(filteredBalances.map((payment) => [payment.occupancyId, payment]));
  const collectionOccupancyIds = new Set(filteredCollections.map((collection) => collection.occupancyId));
  const rows = [
    ...filteredCollections.map((collection) => {
      const payment = balancesByOccupancy.get(collection.occupancyId);
      return {
        ...collection,
        rentAmount: Number(payment?.rentFixed) || 0,
        rentReceived: Number(payment?.rentReceived) || 0,
        paymentStatus: payment?.paymentStatus ?? 'pending' as const,
        outstanding: Number(payment?.rentBalance) || 0
      };
    }),
    ...filteredBalances
      .filter((payment) => !collectionOccupancyIds.has(payment.occupancyId))
      .map((payment) => ({
        occupancyId: payment.occupancyId,
        tenantName: payment.tenantName,
        roomNumber: String(payment.roomNumber),
        paymentDate: '',
        collectedAmount: 0,
        rentAmount: Number(payment.rentFixed) || 0,
        rentReceived: Number(payment.rentReceived) || 0,
        paymentStatus: payment.paymentStatus,
        outstanding: Number(payment.rentBalance) || 0
      }))
  ].sort((first, second) => {
    const outstandingDifference = second.outstanding - first.outstanding;
    if (outstandingDifference !== 0) return outstandingDifference;
    if (!first.paymentDate && second.paymentDate) return 1;
    if (first.paymentDate && !second.paymentDate) return -1;
    return first.paymentDate.localeCompare(second.paymentDate)
      || String(first.roomNumber).localeCompare(String(second.roomNumber), undefined, { numeric: true, sensitivity: 'base' });
  });
  const formatCurrency = (value: number) => `₹ ${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  if (rows.length === 0) {
    return <div className="empty-state compact"><p>No room-wise rental data is available for this month.</p></div>;
  }

  return (
    <section className="rental-monthly-room-balance-section">
      <div className="rental-monthly-room-balance-heading">
        <div>
          <h4>Monthly room rent summary</h4>
          <p>Collections, rent received, payment status, and month-end balance by room.</p>
        </div>
        <span>{new Set(rows.map((row) => String(row.roomNumber))).size} rooms</span>
      </div>
      <div className="rental-monthly-room-table-wrap rental-monthly-room-balance-wrap">
        <table className="rental-monthly-room-table rental-monthly-room-balance-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Room</th>
              <th scope="col">Tenant</th>
              <th scope="col">Collected on date</th>
              <th scope="col">Rent amount</th>
              <th scope="col">Rent received</th>
              <th scope="col">Rent status</th>
              <th scope="col">Outstanding at month end</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.occupancyId}-${row.paymentDate || 'no-payment'}`}>
                <td className={row.paymentDate ? 'rental-room-balance-date' : 'rental-room-balance-no-payment'}>
                  {row.paymentDate
                    ? new Date(`${row.paymentDate.split('T')[0]}T00:00:00`).toLocaleDateString('en-IN')
                    : 'No payment'}
                </td>
                <td><span className="rental-room-balance-room">Room {row.roomNumber}</span></td>
                <td className="rental-room-balance-tenant">{row.tenantName}</td>
                <td className="collected rental-room-balance-amount">{formatCurrency(row.collectedAmount)}</td>
                <td className="rental-room-balance-amount rental-room-balance-rent">{formatCurrency(row.rentAmount)}</td>
                <td className="rental-room-balance-amount">{formatCurrency(row.rentReceived)}</td>
                <td>
                  <span className={`rental-rent-status rental-rent-status--${row.paymentStatus}`}>
                    {row.paymentStatus === 'merged' ? 'No rent due' : row.paymentStatus}
                  </span>
                </td>
                <td className="outstanding rental-room-balance-amount">{formatCurrency(row.outstanding)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DailyRoomCollectionByDateTable({
  month,
  balances,
  collections,
  selectedOccupancyId
}: {
  month: string;
  balances: MonthlyPaymentStatus[];
  collections: DailyRoomCollection[];
  selectedOccupancyId: string;
}) {
  const selectedBalances = selectedOccupancyId === 'all'
    ? balances
    : balances.filter((payment) => String(payment.occupancyId) === selectedOccupancyId);
  const selectedOccupancyIds = new Set(selectedBalances.map((payment) => payment.occupancyId));
  const filteredCollections = collections.filter((collection) =>
    selectedOccupancyIds.has(collection.occupancyId)
      && collection.paymentDate.split('T')[0].startsWith(`${month}-`)
  );
  const groups = filteredCollections.reduce<Record<string, DailyRoomCollection[]>>((byDate, collection) => {
    const date = collection.paymentDate.split('T')[0];
    (byDate[date] ||= []).push(collection);
    return byDate;
  }, {});
  const monthlyOutstanding = selectedBalances.reduce((sum, payment) => sum + (Number(payment.rentBalance) || 0), 0);
  const monthlyExpected = selectedBalances.reduce(
    (sum, payment) => sum + (Number(payment.proRataRent) || 0) + (Number(payment.charges) || 0),
    0
  );
  const collectionsByDate = filteredCollections.reduce<Record<string, number>>((totals, collection) => {
    const date = collection.paymentDate.split('T')[0];
    totals[date] = (totals[date] || 0) + collection.collectedAmount;
    return totals;
  }, {});
  const sortedDates = Object.keys(groups).sort((first, second) => first.localeCompare(second));
  const pendingByDate = new Map<string, number>();
  let futureCollectionTotal = 0;
  for (let index = sortedDates.length - 1; index >= 0; index -= 1) {
    const date = sortedDates[index];
    pendingByDate.set(date, Math.max(0, monthlyOutstanding + futureCollectionTotal));
    futureCollectionTotal += collectionsByDate[date] || 0;
  }
  const maxPending = Math.max(0, ...pendingByDate.values());
  const pendingScale = monthlyExpected > 0 ? monthlyExpected : maxPending;
  const formatCurrency = (value: number) => `₹ ${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  return (
    <section className="rental-daily-room-collection">
      <div className="rental-daily-room-collection-heading">
        <h4>Date-wise room collection</h4>
        <p>Daily totals are grouped by payment date; pending rent is estimated from month-end balances and later collections.</p>
      </div>
      {Object.keys(groups).length === 0 ? (
        <div className="empty-state compact">
          <p>No dated collections are available for this month and room filter.</p>
        </div>
      ) : (
        <div className="rental-monthly-room-table-wrap">
          <table className="rental-monthly-room-table rental-daily-room-collection-table">
            <thead>
              <tr>
                <th scope="col">Room</th>
                <th scope="col">Tenant</th>
                <th scope="col">Collection on date</th>
              </tr>
            </thead>
            {Object.entries(groups)
              .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate))
              .map(([date, dateCollections]) => {
                const total = dateCollections.reduce((sum, collection) => sum + collection.collectedAmount, 0);
                const pendingRent = pendingByDate.get(date) ?? 0;
                const pendingPercentage = pendingScale > 0
                  ? Math.min(100, Math.max(0, (pendingRent / pendingScale) * 100))
                  : 0;
                const formattedDate = new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric'
                });
                return (
                  <tbody key={date}>
                    <tr className="rental-daily-room-date-group">
                      <th colSpan={3} scope="rowgroup">
                        <div className="rental-daily-room-date-summary">
                          <div className="rental-daily-room-date-title">
                            <span>{formattedDate}</span>
                            <small>{dateCollections.length} {dateCollections.length === 1 ? 'payment' : 'payments'}</small>
                          </div>
                          <strong className="rental-daily-room-date-total">
                            <small>Daily total</small>
                            {formatCurrency(total)}
                          </strong>
                        </div>
                        <div className="rental-daily-room-pending">
                          <div className="rental-daily-room-pending-label">
                            <span>Estimated pending rent after date</span>
                            <strong>
                              {formatCurrency(pendingRent)}
                              <small>{pendingPercentage.toLocaleString('en-IN', { maximumFractionDigits: 0 })}%</small>
                            </strong>
                          </div>
                          <div
                            className="rental-daily-room-pending-track"
                            role="progressbar"
                            aria-label={`Estimated pending rent after ${formattedDate}`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={pendingPercentage}
                            aria-valuetext={`${formatCurrency(pendingRent)} pending`}
                          >
                            <span style={{ width: `${pendingPercentage}%` }} />
                          </div>
                        </div>
                      </th>
                    </tr>
                    {dateCollections
                      .sort((first, second) =>
                        String(first.roomNumber).localeCompare(String(second.roomNumber), undefined, {
                          numeric: true,
                          sensitivity: 'base'
                        })
                      )
                      .map((collection) => (
                        <tr key={collection.occupancyId}>
                          <td><span className="rental-daily-room-number">Room {collection.roomNumber}</span></td>
                          <td>{collection.tenantName}</td>
                          <td className="collected rental-daily-room-amount">{formatCurrency(collection.collectedAmount)}</td>
                        </tr>
                      ))}
                  </tbody>
                );
              })}
          </table>
        </div>
      )}
    </section>
  );
}

function MonthlyRoomDailyChart({
  month,
  balances,
  collections,
  selectedOccupancyId
}: {
  month: string;
  balances: MonthlyPaymentStatus[];
  collections: DailyRoomCollection[];
  selectedOccupancyId: string;
}) {
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [yearValue, monthValue] = month.split('-').map(Number);
  const daysInMonth = new Date(yearValue, monthValue, 0).getDate();
  const selectedBalances = selectedOccupancyId === 'all'
    ? balances
    : balances.filter((payment) => String(payment.occupancyId) === selectedOccupancyId);
  const selectedIds = new Set(selectedBalances.map((payment) => payment.occupancyId));
  const selectedCollections = collections.filter((collection) => selectedIds.has(collection.occupancyId));
  const collectionsByDate = selectedCollections.reduce<Record<string, { amount: number; roomNumbers: Set<string> }>>((totals, collection) => {
    const date = collection.paymentDate.split('T')[0];
    const dailyCollection = totals[date] ?? { amount: 0, roomNumbers: new Set<string>() };
    dailyCollection.amount += collection.collectedAmount;
    dailyCollection.roomNumbers.add(collection.roomNumber);
    totals[date] = dailyCollection;
    return totals;
  }, {});
  const dates = Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const dailyCollection = collectionsByDate[date];
    return {
      day,
      date,
      collection: dailyCollection?.amount ?? 0,
      roomNumbers: dailyCollection
        ? Array.from(dailyCollection.roomNumbers).sort((first, second) =>
          first.localeCompare(second, undefined, { numeric: true, sensitivity: 'base' })
        )
        : []
    };
  });
  const chart = { width: 1100, height: 390, left: 24, right: 1076, top: 28, bottom: 330 };
  const maxCollection = Math.max(0, ...dates.map((point) => point.collection));
  const collectionMax = maxCollection > 0 ? maxCollection * 1.12 : 1;
  const plotWidth = chart.right - chart.left;
  const xForIndex = (index: number) => chart.left + (index + 0.5) / dates.length * plotWidth;
  const yForCollection = (value: number) => chart.bottom - value / collectionMax * (chart.bottom - chart.top);
  const barWidth = Math.min(24, plotWidth / dates.length * 0.68);
  const formatCurrency = (value: number) => `₹ ${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const monthTitle = new Date(yearValue, monthValue - 1, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });
  const selectedLabel = selectedOccupancyId === 'all'
    ? 'Multiple Rooms'
    : selectedBalances[0]
      ? `Room ${selectedBalances[0].roomNumber}`
      : 'Selected Room';

  return (
    <div className="rental-daily-chart-wrap">
      <h4 className="rental-daily-chart-title">{monthTitle} Daily Collection ({selectedLabel})</h4>
      <svg
        className="rental-daily-chart"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        role="img"
        aria-label={`Daily rental collection for ${selectedLabel} in ${month}`}
      >
        <line x1={chart.left} y1={chart.bottom} x2={chart.right} y2={chart.bottom} className="rental-daily-chart-baseline" />
        {dates.map((point, index) => {
          const x = xForIndex(index);
          const y = yForCollection(point.collection);
          return (
            <g key={point.date}>
              <rect
                x={x - barWidth / 2}
                y={y}
                width={barWidth}
                height={Math.max(0, chart.bottom - y)}
                rx="3"
                className="rental-daily-chart-bar"
                tabIndex={point.collection > 0 ? 0 : undefined}
                aria-label={`${point.date}: ${formatCurrency(point.collection)} collected from rooms ${point.roomNumbers.join(', ') || 'none'}`}
                onMouseEnter={() => setActiveDate(point.date)}
                onMouseLeave={() => setActiveDate(null)}
                onFocus={() => setActiveDate(point.date)}
                onBlur={() => setActiveDate(null)}
              >
                <title>{`${point.date}: Collected ${formatCurrency(point.collection)}\nRooms: ${point.roomNumbers.join(', ') || 'None'}`}</title>
              </rect>
              {(point.day === 1 || point.day % 5 === 0 || point.day === daysInMonth) && (
                <text x={x} y={chart.bottom + 25} textAnchor="middle" className="rental-daily-chart-axis-label">
                  {point.day}
                </text>
              )}
            </g>
          );
        })}
        {activeDate && (() => {
          const pointIndex = dates.findIndex((point) => point.date === activeDate);
          const point = dates[pointIndex];
          if (!point) return null;

          const tooltipWidth = 250;
          const tooltipHeight = 54;
          const tooltipX = Math.max(
            chart.left,
            Math.min(xForIndex(pointIndex) - tooltipWidth / 2, chart.right - tooltipWidth)
          );
          const tooltipY = Math.max(chart.top, yForCollection(point.collection) - tooltipHeight - 8);
          const visibleRooms = point.roomNumbers.slice(0, 7).join(', ');
          const hiddenRoomCount = point.roomNumbers.length - 7;
          const roomLabel = point.roomNumbers.length === 0
            ? 'No rooms recorded'
            : `Rooms: ${visibleRooms}${hiddenRoomCount > 0 ? ` + ${hiddenRoomCount} more` : ''}`;

          return (
            <g className="rental-daily-chart-tooltip" pointerEvents="none">
              <rect
                x={tooltipX}
                y={tooltipY}
                width={tooltipWidth}
                height={tooltipHeight}
                rx="7"
                className="rental-daily-chart-tooltip-box"
              />
              <text x={tooltipX + 11} y={tooltipY + 20} className="rental-daily-chart-tooltip-primary">
                {point.date} | {formatCurrency(point.collection)}
              </text>
              <text x={tooltipX + 11} y={tooltipY + 40} className="rental-daily-chart-tooltip-secondary">
                {roomLabel}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}

function MonthlyRoomCollectionSummary({
  month,
  balances,
  collections,
  selectedOccupancyId
}: {
  month: string;
  balances: MonthlyPaymentStatus[];
  collections: DailyRoomCollection[];
  selectedOccupancyId: string;
}) {
  const [activeRoomTooltip, setActiveRoomTooltip] = useState<string | null>(null);
  const selectedBalances = selectedOccupancyId === 'all'
    ? balances
    : balances.filter((payment) => String(payment.occupancyId) === selectedOccupancyId);
  const selectedOccupancyIds = new Set(selectedBalances.map((payment) => payment.occupancyId));
  const selectedCollections = collections.filter((collection) =>
    selectedOccupancyIds.has(collection.occupancyId)
      && collection.paymentDate.split('T')[0].startsWith(`${month}-`)
  );
  const dailyTotals = selectedCollections.reduce<Record<string, { amount: number; roomNumbers: Set<string> }>>((totals, collection) => {
    const date = collection.paymentDate.split('T')[0];
    const dailyTotal = totals[date] ?? { amount: 0, roomNumbers: new Set<string>() };
    dailyTotal.amount += collection.collectedAmount;
    dailyTotal.roomNumbers.add(collection.roomNumber);
    totals[date] = dailyTotal;
    return totals;
  }, {});
  const highestCollection = Object.entries(dailyTotals)
    .sort(([firstDate, first], [secondDate, second]) =>
      second.amount - first.amount || firstDate.localeCompare(secondDate)
    )[0];
  const statuses: Array<{ key: MonthlyPaymentStatus['paymentStatus']; label: string }> = [
    { key: 'paid', label: 'Paid' },
    { key: 'partial', label: 'Partial' },
    { key: 'pending', label: 'Pending' },
    { key: 'merged', label: 'No rent due' }
  ];
  const formatCurrency = (value: number) => `₹ ${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const expectedRent = selectedBalances.reduce((total, payment) => total + (Number(payment.proRataRent) || 0), 0);
  const collectedRent = selectedBalances.reduce((total, payment) => total + (Number(payment.rentReceived) || 0), 0);
  const progressPercent = expectedRent > 0 ? (collectedRent / expectedRent) * 100 : 0;
  const progressValue = Math.min(100, Math.max(0, progressPercent));
  const highestDateLabel = highestCollection
    ? new Date(`${highestCollection[0]}T00:00:00`).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short'
    })
    : null;
  const highestRooms = highestCollection
    ? Array.from(highestCollection[1].roomNumbers).sort((first, second) =>
      first.localeCompare(second, undefined, { numeric: true, sensitivity: 'base' })
    )
    : [];

  return (
    <div className="rental-monthly-collection-summary">
      <section className="rental-monthly-rent-progress" aria-label="Monthly rent collection progress">
        <div className="rental-monthly-rent-progress-heading">
          <div>
            <h4>Rent collection progress</h4>
            <p>For the selected month and room filter</p>
          </div>
          <strong>{progressPercent.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%</strong>
        </div>
        <div className="rental-monthly-rent-progress-metrics">
          <div>
            <span>Expected rent to collect</span>
            <strong>{formatCurrency(expectedRent)}</strong>
          </div>
          <div>
            <span>Rent collected so far</span>
            <strong>{formatCurrency(collectedRent)}</strong>
          </div>
        </div>
        <div
          className="rental-monthly-rent-progress-track"
          role="progressbar"
          aria-label="Rent collection progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressValue}
          aria-valuetext={`${progressPercent.toLocaleString('en-IN', { maximumFractionDigits: 1 })}% collected`}
        >
          <span style={{ width: `${progressValue}%` }} />
        </div>
      </section>
      <section className="rental-monthly-summary-card rental-monthly-highest-card">
        <h4>Highest Collection Day</h4>
        {highestCollection ? (
          <>
            <strong className="rental-monthly-highest-date">{highestDateLabel}</strong>
            <p>{formatCurrency(highestCollection[1].amount)} collected from rooms {highestRooms.join(', ')}</p>
          </>
        ) : (
          <p>No collection has been recorded for this month and room filter.</p>
        )}
      </section>
      <section className="rental-monthly-summary-card rental-monthly-status-card">
        <div className="rental-room-status-header">
          <h4>Room Rent Status</h4>
          <span>
            {new Set(selectedBalances.map((payment) => String(payment.roomNumber))).size} rooms
          </span>
        </div>
        <ul>
          {statuses.map(({ key, label }) => {
            const roomsByNumber = new Map<string, MonthlyPaymentStatus>();
            selectedBalances
              .filter((payment) => payment.paymentStatus === key)
              .forEach((payment) => {
                const roomNumber = String(payment.roomNumber);
                const existing = roomsByNumber.get(roomNumber);
                if (!existing || Number(payment.rentFixed) > Number(existing.rentFixed)) {
                  roomsByNumber.set(roomNumber, payment);
                }
              });
            const rooms = Array.from(roomsByNumber.entries())
              .sort(([first], [second]) => first.localeCompare(second, undefined, {
                numeric: true,
                sensitivity: 'base'
              }));
            const totalRent = rooms.reduce(
              (total, [, payment]) => total + (Number(payment.rentFixed) || 0),
              0
            );
            const pendingRent = key === 'partial'
              ? rooms.reduce(
                (total, [, payment]) =>
                  total + Math.max(
                    0,
                    (Number(payment.proRataRent) || 0) - (Number(payment.rentReceived) || 0)
                  ),
                0
              )
              : 0;
            return (
              <li key={key} className={`rental-room-status-item rental-room-status-item--${key}`}>
                <div className="rental-room-status-summary">
                  <span className="rental-room-status-name">
                    <i className="rental-room-status-dot" aria-hidden="true" />
                    {label}
                  </span>
                  <span className="rental-room-status-value">
                    {key === 'partial' && (
                      <>
                        <strong className="rental-room-status-pending">
                          {formatCurrency(pendingRent)}
                          <span className="rental-room-status-actual-rent">
                            {' '}({formatCurrency(totalRent)})
                          </span>
                        </strong>
                        <small>Pending rent</small>
                      </>
                    )}
                    {key !== 'partial' && <strong>{formatCurrency(totalRent)}</strong>}
                    <small>{rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}</small>
                  </span>
                </div>
                <div className="rental-room-status-rooms" aria-label={`${label} rooms`}>
                  {rooms.length > 0
                    ? rooms.map(([roomNumber, payment]) => (
                      <button
                        type="button"
                        key={roomNumber}
                        className="rental-room-status-room-button"
                        onClick={() => setActiveRoomTooltip(
                          activeRoomTooltip === `${key}-${roomNumber}`
                            ? null
                            : `${key}-${roomNumber}`
                        )}
                        onBlur={() => setActiveRoomTooltip(null)}
                        aria-expanded={activeRoomTooltip === `${key}-${roomNumber}`}
                      >
                        Room {roomNumber} ·{' '}
                        {key === 'partial' ? (
                          <>
                            <span className="rental-room-status-room-pending">
                              {formatCurrency(
                                Math.max(
                                  0,
                                  (Number(payment.proRataRent) || 0) - (Number(payment.rentReceived) || 0)
                                )
                              )}
                            </span>
                            {' '}
                            <span className="rental-room-status-room-rent">
                              ({formatCurrency(Number(payment.rentFixed) || 0)})
                            </span>
                          </>
                        ) : (
                          formatCurrency(Number(payment.rentFixed) || 0)
                        )}
                        {activeRoomTooltip === `${key}-${roomNumber}` && (
                          <span className="rental-room-status-tooltip" role="tooltip">
                            <strong>{payment.tenantName}</strong>
                            {payment.tenantPhone?.trim() ? (
                              <a
                                className="rental-room-status-phone"
                                href={`tel:${payment.tenantPhone.replace(/[^\d+]/g, '')}`}
                                aria-label={`Call ${payment.tenantName} at ${payment.tenantPhone}`}
                              >
                                <span aria-hidden="true">☎</span>
                                <span>{payment.tenantPhone}</span>
                              </a>
                            ) : (
                              <span>Phone not available</span>
                            )}
                          </span>
                        )}
                      </button>
                    ))
                    : <span className="rental-room-status-empty">No rooms</span>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

const getPreviousMonthValue = (monthValue?: string): string => {
  if (!monthValue) {
    return '';
  }

  const [yearText, monthText] = monthValue.split('-');
  const year = Number(yearText);
  const month = Number(monthText);

  if (!year || !month) {
    return '';
  }

  let previousYear = year;
  let previousMonth = month - 1;

  if (previousMonth === 0) {
    previousMonth = 12;
    previousYear -= 1;
  }

  return `${previousYear}-${String(previousMonth).padStart(2, '0')}`;
};

const isDailyRoomCollection = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const row = value as Record<string, unknown>;
  return Number.isInteger(Number(row.occupancyId))
    && typeof row.tenantName === 'string'
    && row.roomNumber !== null
    && row.roomNumber !== undefined
    && typeof row.paymentDate === 'string'
    && Number.isFinite(Number(row.collectedAmount));
};

export default function RentalCollectionDetails() {
  const { hasRole, hasAnyRole } = useAuth();
  const [activeTab, setActiveTab] = useState<'collection' | 'trends' | 'tracking'>('collection');
  const [occupancyOptions, setOccupancyOptions] = useState<OccupancyOption[]>([]);
  const [activeOccupancyIds, setActiveOccupancyIds] = useState<Set<number>>(new Set());
  const [selectedRoomNumber, setSelectedRoomNumber] = useState<string>('');
  const [selectedOccupancyId, setSelectedOccupancyId] = useState<number | null>(null);
  const [occupancyInfo, setOccupancyInfo] = useState<OccupancyInfo | null>(null);
  const [rentalRecords, setRentalRecords] = useState<RentalRecord[]>([]);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [proofPreview, setProofPreview] = useState<{ url: string; alt: string } | null>(null);
  const [editingRecord, setEditingRecord] = useState<RentalRecord | null>(null);
  const [editFormData, setEditFormData] = useState<Partial<RentalRecord & { screenshot: File | null }>>({})
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>(getDefaultMonthValue());
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('all');
  const [editPreviewUrl, setEditPreviewUrl] = useState<string | null>(null);
  
  const [formData, setFormData] = useState<FormData>({
    rentFixed: '',
    rentReceived: '',
    charges: '',
    modeOfPayment: 'cash',
    rentReceivedOn: new Date().toISOString().split('T')[0],
    screenshot: null
  });
  const [currentMonthPayments, setCurrentMonthPayments] = useState<MonthlyPaymentStatus[]>([]);
  const [currentMonthLoading, setCurrentMonthLoading] = useState(false);
  const [currentMonthError, setCurrentMonthError] = useState<string | null>(null);
  const [selectedTrendsMonth, setSelectedTrendsMonth] = useState(getDefaultMonthValue);
  const [monthlyRoomStatuses, setMonthlyRoomStatuses] = useState<MonthlyPaymentStatus[]>([]);
  const [dailyRoomCollections, setDailyRoomCollections] = useState<DailyRoomCollection[]>([]);
  const [dailyCollectionsLoading, setDailyCollectionsLoading] = useState(false);
  const [dailyCollectionsError, setDailyCollectionsError] = useState<string | null>(null);
  const [dailyCollectionsRetry, setDailyCollectionsRetry] = useState(0);
  const [selectedTrendsOccupancyId, setSelectedTrendsOccupancyId] = useState('all');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<PaymentStatusFilter>(null);
  const [tenantReviews, setTenantReviews] = useState<Record<number, TenantReviewState>>({});
  const [expandedReviewRows, setExpandedReviewRows] = useState<Record<number, boolean>>({});
  const [savingReviewRows, setSavingReviewRows] = useState<Record<number, boolean>>({});
  const [showIncomeTransactions, setShowIncomeTransactions] = useState(false);
  const [selectedIncomeRoom, setSelectedIncomeRoom] = useState<string | null>(null);
  const [selectedIncomeOccupancyId, setSelectedIncomeOccupancyId] = useState<number | null>(null);
  const [tenantInfoPopup, setTenantInfoPopup] = useState<{
    open: boolean;
    tenantId: number;
    tenantName: string;
    checkInDate: string;
    rentFixed: number | null;
    phoneNumber: string;
    advancePaid: number | null;
    x: number;
    y: number;
  }>({
    open: false,
    tenantId: 0,
    tenantName: '',
    checkInDate: '',
    rentFixed: null,
    phoneNumber: '',
    advancePaid: null,
    x: 0,
    y: 0
  });
  const [paymentHistoryPopup, setPaymentHistoryPopup] = useState<{
    open: boolean;
    occupancyId: number | null;
    tenantName: string;
    roomNumber: string;
    loading: boolean;
    error: string | null;
    records: RentalRecord[];
  }>({
    open: false,
    occupancyId: null,
    tenantName: '',
    roomNumber: '',
    loading: false,
    error: null,
    records: []
  });
  const [occupancyDetailMap, setOccupancyDetailMap] = useState<Record<number, {
    checkInDate: string;
    rentFixed: number;
    phoneNumber: string;
    advanceCollected: number;
  }>>({});
  const [ebDetailsPopup, setEbDetailsPopup] = useState<{
    open: boolean;
    roomNumber: string;
    monthLabel: string;
    loading: boolean;
    error: string | null;
    records: any[];
  }>({
    open: false,
    roomNumber: '',
    monthLabel: '',
    loading: false,
    error: null,
    records: []
  });

  const currentMonthYear = selectedMonthFilter;
  const isCurrentMonthSelected = selectedMonthFilter === getDefaultMonthValue();
  const isDateInCurrentMonth = (date: string | null): boolean => {
    const dateMonth = date?.match(/^(\d{4}-\d{2})/);
    return dateMonth?.[1] === getDefaultMonthValue();
  };

  const compareRoomNumbers = (left: string | number | null | undefined, right: string | number | null | undefined): number => {
    const leftValue = String(left ?? '').trim();
    const rightValue = String(right ?? '').trim();
    return leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
  };

  const roomOptions = Array.from(
    new Map(
      occupancyOptions
        .filter((option) => Boolean(option.roomNumber))
        .map((option) => [String(option.roomNumber).trim(), String(option.roomNumber).trim()])
    ).keys()
  ).sort((left, right) => compareRoomNumbers(left, right));

  const roomTenantOptions = occupancyOptions.filter((option) => {
    if (!selectedRoomNumber) {
      return false;
    }

    return String(option.roomNumber ?? '').trim() === selectedRoomNumber;
  });

  const getDefaultOccupancyForRoom = (roomNumber: string): number | null => {
    if (!roomNumber) {
      return null;
    }

    const roomOccupancyOptions = occupancyOptions.filter((option) => String(option.roomNumber ?? '').trim() === roomNumber);
    const activeOccupancyId = roomOccupancyOptions.find((option) => activeOccupancyIds.has(option.id))?.id ?? null;
    if (activeOccupancyId != null) {
      return activeOccupancyId;
    }

    return roomOccupancyOptions[0]?.id ?? null;
  };

  const toNumber = (value: unknown): number => {
    const numericValue = Number(value ?? 0);
    return Number.isFinite(numericValue) ? numericValue : 0;
  };

  const getEffectiveStatus = (
    payment: Pick<MonthlyPaymentStatus, 'rentFixed' | 'proRataRent' | 'paymentStatus' | 'rentReceived' | 'charges' | 'receivedCharges' | 'rentReceivedOn'>
  ): 'paid' | 'pending' | 'partial' | 'merged' => {
    const charges = toNumber(payment.charges);
    const rentReceived = toNumber(payment.rentReceived);
    const receivedCharges = toNumber(payment.receivedCharges);
    const hasRecordedPayment = Boolean(payment.rentReceivedOn) || rentReceived > 0 || receivedCharges > 0;
    const totalDue = toNumber(payment.proRataRent) + charges;
    const effectiveReceived = hasRecordedPayment ? rentReceived + receivedCharges : 0;

    if (totalDue <= 0) return 'merged';
    if (totalDue > 0 && effectiveReceived >= totalDue) return 'paid';
    if (totalDue > 0 && effectiveReceived > 0) return 'partial';
    return 'pending';
  };

  const normalizeRoomNumber = (value: unknown): string => String(value ?? '').trim();

  const roomFilterOptions = Array.from(
    new Set(currentMonthPayments.map((payment) => normalizeRoomNumber(payment.roomNumber)))
  ).filter((roomNumber) => roomNumber.length > 0)
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));

  const roomFilteredPayments = currentMonthPayments.filter((payment) => {
    if (selectedRoomFilter === 'all') return true;
    return normalizeRoomNumber(payment.roomNumber) === selectedRoomFilter;
  });

  const getReviewDecision = (item: MonthlyPaymentStatus): TenantReviewDecision => {
    return tenantReviews[item.occupancyId]?.decision ?? item.reviewDecision ?? null;
  };

  const filteredCurrentMonthPayments = roomFilteredPayments.filter((payment) => {
    if (!selectedStatusFilter) return true;
    if (selectedStatusFilter === 'approved' || selectedStatusFilter === 'rejected') {
      return getReviewDecision(payment) === selectedStatusFilter;
    }
    return getEffectiveStatus(payment) === selectedStatusFilter;
  });

  const paidCount = roomFilteredPayments.filter((item) => getEffectiveStatus(item) === 'paid').length;
  const partialCount = roomFilteredPayments.filter((item) => getEffectiveStatus(item) === 'partial').length;
  const pendingCount = roomFilteredPayments.filter((item) => getEffectiveStatus(item) === 'pending').length;
  const mergedCount = roomFilteredPayments.filter((item) => getEffectiveStatus(item) === 'merged').length;
  const approvedCount = roomFilteredPayments.filter((item) => getReviewDecision(item) === 'approved').length;
  const rejectedCount = roomFilteredPayments.filter((item) => getReviewDecision(item) === 'rejected').length;
  const isCheckoutPayment = (mode?: string | null): boolean => {
    const normalizedMode = (mode || '').trim().toLowerCase();
    return normalizedMode === 'checkout' || normalizedMode === 'check out';
  };
  const getEffectiveReceived = (
    rentReceived: number,
    hasPaymentRecord: boolean = true,
    receivedCharges: number = 0
  ): number => {
    if (!hasPaymentRecord) return 0;
    return toNumber(rentReceived) + toNumber(receivedCharges);
  };

  const totalReceivedAmount = filteredCurrentMonthPayments.reduce(
    (sum, item) =>
      sum + getEffectiveReceived(
        toNumber(item.rentReceived),
        Boolean(item.rentReceivedOn) || toNumber(item.rentReceived) > 0 || toNumber(item.receivedCharges) > 0,
        toNumber(item.receivedCharges)
      ),
    0
  );
  const totalChargesAmount = filteredCurrentMonthPayments.reduce((sum, item) => sum + toNumber(item.charges), 0);
  const totalPendingBalanceAmount = filteredCurrentMonthPayments.reduce(
    (sum, item) => {
      const effectiveReceived = getEffectiveReceived(
        toNumber(item.rentReceived),
        Boolean(item.rentReceivedOn) || toNumber(item.rentReceived) > 0 || toNumber(item.receivedCharges) > 0,
        toNumber(item.receivedCharges)
      );
      const effectiveBalance = toNumber(item.proRataRent) + toNumber(item.charges) - effectiveReceived;
      return sum + Math.max(0, effectiveBalance);
    },
    0
  );
  const selectedOccupancyMonthlyPayment = currentMonthPayments.find(
    (payment) => payment.occupancyId === selectedOccupancyId
  );
  const selectedMonthReceivable = selectedOccupancyMonthlyPayment
    ? toNumber(selectedOccupancyMonthlyPayment.proRataRent)
      + toNumber(selectedOccupancyMonthlyPayment.charges)
    : 0;
  const selectedMonthReceived = toNumber(selectedOccupancyMonthlyPayment?.rentReceived)
    + toNumber(selectedOccupancyMonthlyPayment?.receivedCharges);
  const selectedMonthOutstanding = Math.max(0, selectedMonthReceivable - selectedMonthReceived);
  const selectedMonthPaymentCount = rentalRecords.filter(
    (record) => record.rentReceivedOn?.slice(0, 7) === currentMonthYear
  ).length;
  const canChangeReviewStatus = hasAnyRole(['admin', 'accountant']) || !hasRole('manager');

  const getProofUrl = (
    screenshotUrl: string | null,
    paymentDate?: string | null,
    containerName?: string | null
  ): string => {
    if (!screenshotUrl) return '';
    return getRentalPaymentProofUrl(screenshotUrl, paymentDate, containerName);
  };

  const openEbDetails = async (roomNumber: string, monthValue?: string) => {
    const selectedMonthValue = monthValue || selectedMonthFilter;
    const previousMonthValue = getPreviousMonthValue(selectedMonthValue);

    if (!previousMonthValue) {
      return;
    }

    const [yearText, monthText] = previousMonthValue.split('-');
    const year = Number(yearText);
    const month = Number(monthText);
    if (!year || !month) {
      return;
    }

    const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric'
    });

    setEbDetailsPopup({
      open: true,
      roomNumber,
      monthLabel,
      loading: true,
      error: null,
      records: []
    });

    try {
      const response = await apiService.getRoomMonthlyEbReport(year, month);
      const allRecords = Array.isArray(response.data?.data) ? response.data.data : [];
      const roomRecords = allRecords.filter((record: any) => {
        const sameRoom = String(record.roomNumber ?? '').trim() === String(roomNumber ?? '').trim();
        return sameRoom && (Number(record.totalAmount || 0) > 0 || record.unitsConsumed || record.startingReading || record.endingReading);
      });

      setEbDetailsPopup({
        open: true,
        roomNumber,
        monthLabel,
        loading: false,
        error: roomRecords.length ? null : 'No EB readings found for this room in the previous month.',
        records: roomRecords
      });
    } catch (err) {
      setEbDetailsPopup({
        open: true,
        roomNumber,
        monthLabel,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load previous month EB details.',
        records: []
      });
    }
  };

  const closeEbDetails = () => {
    setEbDetailsPopup({
      open: false,
      roomNumber: '',
      monthLabel: '',
      loading: false,
      error: null,
      records: []
    });
  };

  const renderPaymentModeIcon = (mode?: string | null) => {
    const rawMode = (mode || '').trim();
    const normalizedMode = rawMode.toLowerCase();
    const compactMode = normalizedMode.replace(/\s+|\.|-/g, '');

    if (!rawMode) {
      return <span className="payment-mode-icon placeholder" title="Payment mode not set" aria-label="Payment mode not set">—</span>;
    }

    const isCashMode =
      normalizedMode === 'cash' ||
      normalizedMode === 'பணம்' ||
      compactMode === 'பணம்' ||
      normalizedMode === 'money';

    if (isCashMode) {
      return (
        <span className="payment-mode-icon money" title="Cash" aria-label="Cash">
          <img src="/cash.jpg" alt="Cash" />
        </span>
      );
    }

    const isCheckoutMode =
      normalizedMode === 'checkout' ||
      normalizedMode === 'check out' ||
      compactMode === 'checkout' ||
      compactMode === 'checkoutpayment';

    if (isCheckoutMode) {
      return (
        <span className="payment-mode-icon checkout" title="Checkout" aria-label="Checkout">
          <img src="/checkout.jpg" alt="Checkout" />
        </span>
      );
    }

    const isUpiMode =
      normalizedMode === 'upi' ||
      normalizedMode === 'upi payment' ||
      normalizedMode === 'upi transfer' ||
      normalizedMode === 'upi transfer payment' ||
      compactMode === 'upi' ||
      compactMode === 'upipayment' ||
      compactMode === 'upitransfer';

    const isGpayMode =
      normalizedMode === 'gpay' ||
      normalizedMode === 'google pay' ||
      normalizedMode === 'googlepay' ||
      normalizedMode === 'g-pay' ||
      normalizedMode === 'g. pay' ||
      normalizedMode === 'g.pay' ||
      compactMode === 'gpay' ||
      compactMode === 'googlepay' ||
      compactMode === 'gpay' ||
      normalizedMode === 'g. pay' ||
      isUpiMode;

    if (isGpayMode) {
      return (
        <span className="payment-mode-icon gpay" title="Google Pay" aria-label="Google Pay">
          <img src="/gpay.png" alt="Google Pay" />
        </span>
      );
    }

    return <span className="payment-mode-icon other" title={rawMode || 'Other'} aria-label={rawMode || 'Other'}>{rawMode}</span>;
  };

  const getDaysInMonth = (month: number, year: number): number => {
    return new Date(year, month, 0).getDate();
  };

  const getBalanceTooltip = (item: MonthlyPaymentStatus): string => {
    const [filterYear, filterMonth] = selectedMonthFilter.split('-').map(Number);
    const year = item.year || filterYear || new Date().getFullYear();
    const month = item.month || filterMonth || (new Date().getMonth() + 1);
    const daysInMonth = getDaysInMonth(month, year);
    const occupancyDays = item.occupancyDays || daysInMonth;
    const monthName = new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long' });

    return `Occupancy: ${occupancyDays} of ${daysInMonth} days in ${monthName} ${year}\nPro-rata rent balance`;
  };

  const fetchCurrentMonthPayments = async () => {
    try {
      setCurrentMonthLoading(true);
      setCurrentMonthError(null);
      const response = await apiService.getPaymentsByMonth(currentMonthYear);
      const records = ((response.data || response || []) as MonthlyPaymentStatus[]).sort(
        (a: MonthlyPaymentStatus, b: MonthlyPaymentStatus) =>
          compareRoomNumbers(a.roomNumber, b.roomNumber)
      );

      setCurrentMonthPayments(records);
      setTenantReviews(
        records.reduce<Record<number, TenantReviewState>>((accumulator, record) => {
          accumulator[record.occupancyId] = {
            decision: record.reviewDecision || null,
            comment: record.reviewComment || ''
          };

          return accumulator;
        }, {})
      );
    } catch (err) {
      console.error('Error fetching current month payments:', err);
      setCurrentMonthError('Failed to load current month occupied room status.');
    } finally {
      setCurrentMonthLoading(false);
    }
  };

  const formatMonthTitle = (monthYear: string): string => {
    const [year, month] = monthYear.split('-').map(Number);
    if (!year || !month) {
      return monthYear;
    }

    return new Date(year, month - 1, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric'
    });
  };

  // Load occupancy options on mount
  useEffect(() => {
    fetchOccupancies();
    fetchCurrentMonthPayments();
  }, []);

  useEffect(() => {
    if (activeTab !== 'trends') {
      return;
    }

    let cancelled = false;
    const fetchMonthRoomDetails = async () => {
      setDailyCollectionsLoading(true);
      setDailyCollectionsError(null);
      setMonthlyRoomStatuses([]);
      setDailyRoomCollections([]);

      try {
        const [balancesResponse, dailyResponse] = await Promise.all([
          apiService.getPaymentsByMonth(selectedTrendsMonth),
          apiService.getDailyRentalPayments(selectedTrendsMonth)
        ]);
        const balancesData: unknown = balancesResponse.data ?? balancesResponse;
        const dailyData: unknown = dailyResponse.data ?? dailyResponse;

        if (!Array.isArray(balancesData) || !Array.isArray(dailyData) || !dailyData.every(isDailyRoomCollection)) {
          throw new Error('Room collection data was not in the expected format.');
        }

        if (cancelled) {
          return;
        }
        setMonthlyRoomStatuses(balancesData as MonthlyPaymentStatus[]);
        setDailyRoomCollections(dailyData.map((row) => ({
          occupancyId: Number(row.occupancyId),
          tenantName: String(row.tenantName),
          roomNumber: String(row.roomNumber),
          paymentDate: String(row.paymentDate),
          collectedAmount: Number(row.collectedAmount)
        })));
      } catch (fetchError) {
        if (cancelled) {
          return;
        }
        const message = fetchError instanceof Error ? fetchError.message : 'Failed to load room-wise collections.';
        setDailyCollectionsError(message);
        console.error('Error fetching room-wise monthly collections:', fetchError);
      } finally {
        if (!cancelled) {
          setDailyCollectionsLoading(false);
        }
      }
    };

    void fetchMonthRoomDetails();
    return () => {
      cancelled = true;
    };
  }, [activeTab, selectedTrendsMonth, dailyCollectionsRetry]);

  useEffect(() => {
    if (!showForm) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      document.querySelector('.payment-form-card')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }, 100);

    return () => window.clearTimeout(timeoutId);
  }, [showForm, selectedOccupancyId]);

  useEffect(() => {
    if (selectedOccupancyId == null) {
      return;
    }

    const matchedOccupancy = occupancyOptions.find((option) => option.id === selectedOccupancyId);
    if (matchedOccupancy) {
      setSelectedRoomNumber(String(matchedOccupancy.roomNumber ?? '').trim());
    }
  }, [selectedOccupancyId, occupancyOptions]);

  // Re-fetch when month filter changes
  useEffect(() => {
    fetchCurrentMonthPayments();
  }, [currentMonthYear]);

  // Reset room filter and status filter when month changes
  useEffect(() => {
    setSelectedRoomFilter('all');
    setSelectedStatusFilter(null);
  }, [currentMonthYear]);

  const fetchOccupancies = async () => {
    try {
      setLoading(true);
      const response = await apiService.getOccupancyLinks();
      const occupancies = response.data || response;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const activeOccupancySet = new Set<number>();

      const optionsWithDates = occupancies.map((occupancy: any) => {
        const occupancyId = Number(occupancy.occupancyId || occupancy.id);
        const tenantName = String(occupancy.tenantName ?? 'Unknown Tenant').trim();
        const roomNumber = String(occupancy.roomNumber ?? '').trim();
        const checkInDate = occupancy.checkInDate
          ? new Date(occupancy.checkInDate).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: '2-digit'
            })
          : 'N/A';
        
        let checkOutDate = 'Active';
        let checkOutTime = Infinity; // Active tenants sort first (highest value)
        let isActive = true;
        
        if (occupancy.checkOutDate) {
          const checkOut = new Date(occupancy.checkOutDate);
          checkOut.setHours(0, 0, 0, 0);
          checkOutTime = checkOut.getTime();
          
          if (checkOut < today) {
            checkOutDate = checkOut.toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: '2-digit'
            });
            isActive = false;
          }
        }

        if (isActive && Number.isFinite(occupancyId)) {
          activeOccupancySet.add(occupancyId);
        }
        
        return {
          id: occupancyId,
          label: `${tenantName} - Room ${roomNumber} (In: ${checkInDate}, Out: ${checkOutDate})`,
          roomNumber,
          sortKey: checkOutTime
        };
      });
      
      const sortedOptions = optionsWithDates.sort((a: any, b: any) =>
        compareRoomNumbers(a.roomNumber, b.roomNumber) || b.sortKey - a.sortKey
      );
      
      const options = sortedOptions.map(
        ({ id, label, roomNumber }: { id: number; label: string; roomNumber: string }) => ({
          id,
          label,
          roomNumber
        })
      );

      type OccupancyDetail = {
        checkInDate: string;
        rentFixed: number;
        phoneNumber: string;
        advanceCollected: number;
      };

      const detailMap = occupancies.reduce(
        (accumulator: Record<number, OccupancyDetail>, occupancy: any) => {
          const occupancyId = Number(occupancy.occupancyId || occupancy.id);
          if (!Number.isFinite(occupancyId)) {
            return accumulator;
          }

          accumulator[occupancyId] = {
            checkInDate: occupancy.checkInDate || '',
            rentFixed: Number(occupancy.rentFixed ?? occupancy.roomRent ?? 0),
            phoneNumber: occupancy.tenantPhone || 'N/A',
            advanceCollected: Number(occupancy.advanceCollected ?? 0)
          };
          return accumulator;
        },
        {} as Record<number, OccupancyDetail>
      );

      setOccupancyOptions(options);
      setActiveOccupancyIds(activeOccupancySet);
      setOccupancyDetailMap(detailMap);
    } catch (err) {
      console.error('Error fetching occupancies:', err);
      setError('Failed to load occupancies. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  // Fetch rental details when occupancy is selected
  useEffect(() => {
    if (selectedOccupancyId) {
      fetchRentalDetails();
    }
  }, [selectedOccupancyId, currentMonthYear]);

  const fetchRentalDetails = async () => {
    if (!selectedOccupancyId) return;
    
    try {
      setLoading(true);
      setError(null);
      
      const [summaryRes, recordsRes] = await Promise.all([
        apiService.getRentalSummaryByOccupancy(selectedOccupancyId),
        apiService.getRentalCollectionByOccupancy(selectedOccupancyId)
      ]);
      
      const summaryData = summaryRes.data || summaryRes;
      const recordsData = recordsRes.data || recordsRes || [];

      setOccupancyInfo(summaryData);
      setRentalRecords(recordsData);

      let chargesAmount = 0;
      try {
        const chargesRes = await apiService.getPreviousMonthCharges(selectedOccupancyId, currentMonthYear);
        const previousMonthCharges = chargesRes.data || chargesRes;
        chargesAmount = toNumber(previousMonthCharges?.totalCharges);
      } catch (chargeError) {
        console.warn('Previous month charges lookup failed; continuing without it.', chargeError);
      }

      setFormData(prev => ({
        ...prev,
        rentFixed: summaryData?.rentFixed != null ? String(summaryData.rentFixed) : prev.rentFixed,
        charges: chargesAmount > 0 ? chargesAmount.toString() : ''
      }));
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to fetch rental details';
      setError(errorMsg);
      console.error('Error fetching rental details:', err);
    } finally {
      setLoading(false);
    }
  };

  const clearOccupancySelection = () => {
    setSelectedRoomNumber('');
    setSelectedOccupancyId(null);
    setOccupancyInfo(null);
    setRentalRecords([]);
    setError(null);
    setShowForm(false);
    setEditingRecord(null);
    setFormData({
      rentFixed: '',
      rentReceived: '',
      charges: '',
      modeOfPayment: 'cash',
      rentReceivedOn: new Date().toISOString().split('T')[0],
      screenshot: null
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setFormData(prev => ({
        ...prev,
        screenshot: file
      }));
      // Create preview URL
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedOccupancyId) {
      setError('Please select an occupancy');
      return;
    }

    if (!formData.rentReceived) {
      setError('Rent received amount is required');
      return;
    }

    const rentReceivedAmount = Number(formData.rentReceived);
    const chargesAmount = formData.charges.trim() === '' ? 0 : Number(formData.charges);
    if (!Number.isFinite(rentReceivedAmount) || rentReceivedAmount < 0) {
      setError('Rent received must be a non-negative amount');
      return;
    }
    if (!Number.isFinite(chargesAmount) || chargesAmount < 0) {
      setError('Charges must be a non-negative amount');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setUploadProgress(0);

      const paymentDate = formData.rentReceivedOn || new Date().toISOString().split('T')[0];
      const selectedPaymentMode = formData.modeOfPayment || 'cash';

      if (selectedPaymentMode === 'checkout') {
        const shouldProceedWithCheckout = window.confirm(
          'This will save payment and check out the room on the selected payment date. Do you want to continue?'
        );

        if (!shouldProceedWithCheckout) {
          setLoading(false);
          return;
        }
      }

      const formDataToSend = new FormData();
      formDataToSend.append('occupancyId', selectedOccupancyId.toString());
      formDataToSend.append('rentFixed', formData.rentFixed || String(occupancyInfo?.rentFixed || 0));
      formDataToSend.append('rentReceived', String(rentReceivedAmount));
      formDataToSend.append('charges', String(chargesAmount));
      formDataToSend.append('modeOfPayment', selectedPaymentMode);
      formDataToSend.append('rentReceivedOn', paymentDate);
      
      if (formData.screenshot) {
        formDataToSend.append('screenshot', formData.screenshot);
      }

      const response = await apiService.uploadPaymentScreenshot(
        formDataToSend,
        setUploadProgress
      );

      let checkoutWarning: string | null = null;
      if (selectedPaymentMode === 'checkout') {
        try {
          await apiService.checkoutOccupancy(
            selectedOccupancyId,
            paymentDate,
            undefined,
            chargesAmount
          );
        } catch (checkoutError) {
          checkoutWarning = checkoutError instanceof Error
            ? `Payment saved, but checkout failed: ${checkoutError.message}`
            : 'Payment saved, but checkout failed.';
          console.error('Checkout failed after payment save:', checkoutError);
        }
      }

      // Reset form and refresh data
      setFormData({
        rentFixed: occupancyInfo?.rentFixed != null ? String(occupancyInfo.rentFixed) : '',
        rentReceived: '',
        charges: '',
        modeOfPayment: 'cash',
        rentReceivedOn: new Date().toISOString().split('T')[0],
        screenshot: null
      });
      
      setPreviewUrl(null);
      setShowForm(false);
      setUploadProgress(0);
      
      // Refresh rental details
      await fetchRentalDetails();
      await fetchCurrentMonthPayments();
      await fetchOccupancies();

      if (checkoutWarning) {
        setError(checkoutWarning);
      }
      
      // Show success message
      console.log('Payment recorded successfully:', response);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to upload payment';
      setError(errorMsg);
      console.error('Error uploading payment:', err);
    } finally {
      setLoading(false);
      setUploadProgress(0);
    }
  };

  const handleEditClick = (record: RentalRecord) => {
    setEditingRecord(record);
    setEditFormData({
      rentFixed: record.rentFixed,
      rentReceived: record.rentReceived,
      charges: record.charges,
      modeOfPayment: record.modeOfPayment || 'cash',
      rentReceivedOn: new Date(record.rentReceivedOn).toISOString().split('T')[0]
    });
  };

  const handleDeleteRecord = async (record: RentalRecord) => {
    const paymentDate = new Date(record.rentReceivedOn).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });

    const shouldDelete = window.confirm(
      `Are you sure you want to delete the payment for ${record.tenantName} on ${paymentDate}?`
    );

    if (!shouldDelete) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      await apiService.deleteRentalRecord(record.id);
      await fetchRentalDetails();
      await fetchCurrentMonthPayments();
      await fetchOccupancies();
      alert('Payment deleted successfully');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to delete payment';
      setError(errorMsg);
      alert(errorMsg);
      console.error('Error deleting payment record:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingRecord(null);
    setEditFormData({});
    setEditPreviewUrl(null);
  };

  const handleEditFormChange = (field: string, value: any) => {
    setEditFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleEditFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setEditFormData(prev => ({
        ...prev,
        screenshot: file
      }));
      const reader = new FileReader();
      reader.onloadend = () => {
        setEditPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingRecord) return;

    try {
      setLoading(true);
      setUploadProgress(0);

      const paymentDate = editFormData.rentReceivedOn?.toString() || '';
      const selectedPaymentMode = editFormData.modeOfPayment?.toString() || 'cash';

      if (selectedPaymentMode === 'checkout') {
        const shouldProceedWithCheckout = window.confirm(
          'This will update payment and check out the room on the payment date. Do you want to continue?'
        );

        if (!shouldProceedWithCheckout) {
          setLoading(false);
          return;
        }
      }
      
      // Create FormData for update
      const updateData = new FormData();
      updateData.append('recordId', editingRecord.id.toString());
      updateData.append('occupancyId', editingRecord.occupancyId.toString());
      updateData.append('rentFixed', editFormData.rentFixed?.toString() || String(editingRecord.rentFixed || 0));
      updateData.append('rentReceived', editFormData.rentReceived?.toString() || '0');
      updateData.append('charges', editFormData.charges?.toString() || '0');
      updateData.append('modeOfPayment', selectedPaymentMode);
      updateData.append('rentReceivedOn', paymentDate);
      
      if (editFormData.screenshot) {
        updateData.append('screenshot', editFormData.screenshot);
      }

      // Use the uploadPaymentScreenshot method which handles both create and update
      // Pass progress callback for file upload feedback
      await apiService.uploadPaymentScreenshot(updateData, (progress) => {
        setUploadProgress(progress);
      });

      let checkoutWarning: string | null = null;
      if (selectedPaymentMode === 'checkout' && paymentDate) {
        try {
          const parsedCharges = Number(editFormData.charges || 0);
          await apiService.checkoutOccupancy(
            editingRecord.occupancyId,
            paymentDate,
            undefined,
            Number.isFinite(parsedCharges) ? parsedCharges : 0
          );
        } catch (checkoutError) {
          checkoutWarning = checkoutError instanceof Error
            ? `Payment updated, but checkout failed: ${checkoutError.message}`
            : 'Payment updated, but checkout failed.';
          console.error('Checkout failed after payment update:', checkoutError);
        }
      }

      // Refresh rental details
      await fetchRentalDetails();
      await fetchCurrentMonthPayments();
      await fetchOccupancies();

      if (checkoutWarning) {
        setError(checkoutWarning);
      }
      
      // Close modal
      handleCancelEdit();
      
      // Show success
      alert(checkoutWarning ? 'Payment updated. Checkout failed; please retry from occupancy checkout.' : 'Payment updated successfully');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to update payment';
      setError(errorMsg);
      alert(errorMsg);
      console.error('Error updating payment:', err);
    } finally {
      setLoading(false);
      setUploadProgress(0);
    }
  };

  const formatCurrency = (value: number | string): string => {
    const num = typeof value === 'string' ? parseFloat(value) : value;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2
    }).format(num);
  };

  const getTotalReceivedForMonth = (monthKey: string): number => {
    if (!monthKey) {
      return 0;
    }

    const monthRecords = rentalRecords.filter(
      (record) => record.rentReceivedOn?.slice(0, 7) === monthKey
    );
    const rentReceived = monthRecords.reduce((sum, record) => sum + Number(record.rentReceived || 0), 0);
    const receivedCharges = monthRecords.reduce(
      (maximum, record) => Math.max(maximum, Number(record.charges || 0)),
      0
    );

    return rentReceived + receivedCharges;
  };

  const getDisplayBalance = (record: RentalRecord): number => {
    const monthKey = record.rentReceivedOn?.slice(0, 7) || '';
    const monthRecords = rentalRecords.filter(
      (monthRecord) => monthRecord.rentReceivedOn?.slice(0, 7) === monthKey
    );
    const monthlyPayment = currentMonthPayments.find(
      (payment) => payment.occupancyId === record.occupancyId && monthKey === currentMonthYear
    );
    const totalDue = monthlyPayment
      ? toNumber(monthlyPayment.proRataRent)
        + toNumber(monthlyPayment.charges)
      : monthRecords.reduce(
        (maximum, monthRecord) => Math.max(maximum, Number(monthRecord.rentFixed || 0)),
        0
      ) + monthRecords.reduce(
        (sum, monthRecord) => sum + Number(monthRecord.charges || 0),
        0
      );
    const totalReceived = getTotalReceivedForMonth(monthKey);

    return Math.max(0, totalDue - totalReceived);
  };

  const openProofPreview = (url: string, alt: string) => {
    setProofPreview({ url, alt });
  };

  const handleProofOpen = (event: React.MouseEvent<HTMLElement>, url: string, alt: string) => {
    event.preventDefault();
    event.stopPropagation();
    openProofPreview(url, alt);
  };

  const renderPaymentHistoryTable = (records: RentalRecord[], options?: { showActions?: boolean }) => {
    const { showActions = false } = options ?? {};

    const getMonthKeyFromDate = (value: string | null | undefined) => {
      if (!value) return null;
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return null;
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    };

    const currentMonthKey = selectedMonthFilter || getDefaultMonthValue();
    const monthGroups = Array.from(
      records.reduce((map, record) => {
        const monthKey = getMonthKeyFromDate(record.rentReceivedOn);
        if (!monthKey) {
          return map;
        }

        const existing = map.get(monthKey) ?? [];
        existing.push(record);
        map.set(monthKey, existing);
        return map;
      }, new Map<string, RentalRecord[]>())
    )
      .sort(([leftKey], [rightKey]) => rightKey.localeCompare(leftKey))
      .map(([monthKey, monthRecords]) => ({
        monthKey,
        monthLabel: new Date(`${monthKey}-01T00:00:00`).toLocaleDateString('en-IN', {
          month: 'long',
          year: 'numeric'
        }),
        monthRecords: monthRecords.sort((left, right) => new Date(right.rentReceivedOn).getTime() - new Date(left.rentReceivedOn).getTime())
      }));

    const colSpan = showActions ? 9 : 8;

    return (
      <div className="payment-history-table-wrapper">
        <table className="payment-history-table">
          <thead>
            <tr>
              <th>Payment Date</th>
              <th>Mode</th>
              <th>Fixed Rent</th>
              <th>Charges (EB)</th>
              <th>Received</th>
              <th>Total Receivable</th>
              <th>Balance</th>
              {showActions && <th>Actions</th>}
              <th>Proof</th>
            </tr>
          </thead>
          <tbody>
            {monthGroups.flatMap(({ monthKey, monthLabel, monthRecords }) => {
              const monthFixedTotal = monthRecords.reduce(
                (maximum, record) => Math.max(maximum, Number(record.rentFixed || 0)),
                0
              );
              const currentMonthPayment = monthKey === currentMonthKey && monthRecords.length > 0
                ? currentMonthPayments.find((payment) => payment.occupancyId === monthRecords[0].occupancyId)
                : undefined;
              const monthChargesTotal = currentMonthPayment
                ? toNumber(currentMonthPayment.charges)
                : monthRecords.reduce(
                  (maximum, record) => Math.max(maximum, Number(record.charges || 0)),
                  0
                );
              const monthReceivableTotal = currentMonthPayment
                ? toNumber(currentMonthPayment.proRataRent) + monthChargesTotal
                : monthFixedTotal + monthChargesTotal;
              const monthReceivedTotal = getTotalReceivedForMonth(monthKey);

              const monthSummaryRow = (
                <tr key={`${monthKey}-summary`} className="month-group-summary">
                  <td colSpan={colSpan} className="month-summary-cell">
                    <span className="month-summary-label">{monthLabel}</span>
                    <span className="month-summary-breakdown">
                      Fixed: {formatCurrency(monthFixedTotal)} · Charges (EB): {formatCurrency(monthChargesTotal)} · Received: {formatCurrency(monthReceivedTotal)}
                    </span>
                  </td>
                </tr>
              );

              const monthReceivedCharges = monthRecords.reduce(
                (maximum, record) => Math.max(maximum, Number(record.charges || 0)),
                0
              );
              const detailRows = monthRecords.map((record, recordIndex) => {
                const proofUrl = record.screenshotUrl
                  ? getProofUrl(record.screenshotUrl, record.rentReceivedOn, record.folder)
                  : null;
                const paymentMode = (record.modeOfPayment || '').trim();
                const normalizedPaymentMode = paymentMode.toLowerCase();
                const compactPaymentMode = normalizedPaymentMode.replace(/\s+|\.|-/g, '');
                const isUpiPayment =
                  normalizedPaymentMode === 'upi' ||
                  normalizedPaymentMode === 'upi payment' ||
                  normalizedPaymentMode === 'upi transfer' ||
                  normalizedPaymentMode === 'upi transfer payment' ||
                  compactPaymentMode === 'upi' ||
                  compactPaymentMode === 'upipayment' ||
                  compactPaymentMode === 'upitransfer';
                const isGpayOrUpiPayment =
                  isUpiPayment ||
                  normalizedPaymentMode === 'gpay' ||
                  normalizedPaymentMode === 'google pay' ||
                  normalizedPaymentMode === 'googlepay' ||
                  normalizedPaymentMode === 'g-pay' ||
                  normalizedPaymentMode === 'g. pay' ||
                  normalizedPaymentMode === 'g.pay' ||
                  compactPaymentMode === 'gpay' ||
                  compactPaymentMode === 'googlepay';
                const effectiveReceived = getEffectiveReceived(
                  Number(record.rentReceived || 0),
                  Boolean(record.rentReceivedOn) || Number(record.rentReceived || 0) > 0,
                  recordIndex === 0 ? monthReceivedCharges : 0
                );
                const balance = getDisplayBalance(record);
                const displayCharges = monthKey === currentMonthKey && currentMonthPayment
                  ? record.id === monthRecords[0]?.id ? toNumber(currentMonthPayment.charges) : 0
                  : Number(record.charges || 0);
                const isCurrentMonthRecord = getMonthKeyFromDate(record.rentReceivedOn) === currentMonthKey;
                const isCheckoutEntry = isCheckoutPayment(record.modeOfPayment);

                return (
                  <tr
                    key={record.id}
                    className={`${isCurrentMonthRecord ? 'current-month-payment-row' : ''} ${isCheckoutEntry ? 'checkout-payment-row' : ''}`.trim()}
                  >
                    <td>{new Date(record.rentReceivedOn).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric'
                    })}</td>
                    <td>{record.modeOfPayment || '—'}</td>
                    <td>{formatCurrency(record.rentFixed)}</td>
                    <td>{formatCurrency(displayCharges)}</td>
                    <td className="amount-positive">{formatCurrency(effectiveReceived)}</td>
                    <td>{formatCurrency(monthReceivableTotal)}</td>
                    <td className={balance > 0 ? 'amount-negative' : 'amount-positive'}>
                      {formatCurrency(balance)}
                    </td>
                    {showActions && (
                      <td>
                        <div className="payment-record-actions compact-actions">
                          <button
                            className="payment-record-edit-btn"
                            title="Edit payment record"
                            onClick={() => handleEditClick(record)}
                          >
                            ✏️ Edit
                          </button>
                          <button
                            className="payment-record-delete-btn"
                            title="Delete payment record"
                            onClick={() => handleDeleteRecord(record)}
                          >
                            🗑️ Delete
                          </button>
                        </div>
                      </td>
                    )}
                    <td className="payment-proof-cell">
                      <div className="proof-cell-content">
                        {proofUrl ? (
                          <button
                            type="button"
                            className="payment-proof-thumb-button"
                            title="Preview payment proof"
                            aria-label={`Preview payment proof for ${record.tenantName}`}
                            onClick={(event) =>
                              handleProofOpen(
                                event,
                                proofUrl,
                                `Payment proof screenshot for ${record.tenantName}`
                              )
                            }
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                openProofPreview(
                                  proofUrl,
                                  `Payment proof screenshot for ${record.tenantName}`
                                );
                              }
                            }}
                          >
                            <img
                              src={proofUrl}
                              alt={`Payment proof screenshot for ${record.tenantName}`}
                              className="payment-history-thumb"
                              onClick={(event) =>
                                handleProofOpen(
                                  event,
                                  proofUrl,
                                  `Payment proof screenshot for ${record.tenantName}`
                                )
                              }
                            />
                          </button>
                        ) : (
                          <span className="no-proof">-</span>
                        )}
                        {isCurrentMonthRecord && paymentMode && !isGpayOrUpiPayment && (
                          <button
                            type="button"
                            className="view-income-transactions-btn"
                            onClick={() => {
                              setSelectedIncomeRoom(record.roomNumber);
                              setSelectedIncomeOccupancyId(record.occupancyId);
                              setShowIncomeTransactions(true);
                            }}
                            title="View current-month income transactions"
                            aria-label="View current-month income transactions"
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              });

              return [monthSummaryRow, ...detailRows];
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const openAddPaymentForRoom = (item: MonthlyPaymentStatus) => {
    setActiveTab('collection');
    setSelectedRoomNumber(normalizeRoomNumber(item.roomNumber));
    setSelectedOccupancyId(item.occupancyId);
    setError(null);
    setShowForm(true);
  };

  const openPaymentHistoryPopup = async (event: React.MouseEvent<HTMLButtonElement>, item: MonthlyPaymentStatus) => {
    event.stopPropagation();
    setPaymentHistoryPopup({
      open: true,
      occupancyId: item.occupancyId,
      tenantName: item.tenantName,
      roomNumber: item.roomNumber,
      loading: true,
      error: null,
      records: []
    });

    try {
      const response = await apiService.getRentalCollectionByOccupancy(item.occupancyId);
      const records = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
          ? response
          : [];

      setPaymentHistoryPopup({
        open: true,
        occupancyId: item.occupancyId,
        tenantName: item.tenantName,
        roomNumber: item.roomNumber,
        loading: false,
        error: records.length ? null : 'No payment history found for this tenant.',
        records
      });
    } catch (err) {
      console.error('Error loading payment history popup:', err);
      setPaymentHistoryPopup({
        open: true,
        occupancyId: item.occupancyId,
        tenantName: item.tenantName,
        roomNumber: item.roomNumber,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load payment history.',
        records: []
      });
    }
  };

  const closePaymentHistoryPopup = () => {
    setPaymentHistoryPopup((prev) => ({ ...prev, open: false }));
  };

  const openTenantInfoPopup = (event: React.MouseEvent<HTMLButtonElement>, item: MonthlyPaymentStatus) => {
    const occupancyDetails = occupancyDetailMap[item.occupancyId];
    setTenantInfoPopup({
      open: true,
      tenantId: item.tenantId,
      tenantName: item.tenantName,
      checkInDate: occupancyDetails?.checkInDate || item.checkInDate || 'N/A',
      rentFixed: occupancyDetails?.rentFixed ?? item.rentFixed ?? null,
      phoneNumber: occupancyDetails?.phoneNumber || 'N/A',
      advancePaid: occupancyDetails?.advanceCollected ?? null,
      x: event.clientX,
      y: event.clientY
    });
  };

  const closeTenantInfoPopup = () => {
    setTenantInfoPopup((prev) => ({ ...prev, open: false }));
  };

  const openTenantInManagement = () => {
    const tenantId = tenantInfoPopup.tenantId;
    closeTenantInfoPopup();
    window.dispatchEvent(new CustomEvent('app:view-tenant-in-management', {
      detail: { tenantId }
    }));
  };

  const formatReviewSavedDate = (value: string | null): string | null => {
    if (!value) {
      return null;
    }

    const parsedDate = new Date(value);
    if (Number.isNaN(parsedDate.getTime())) {
      return null;
    }

    return parsedDate.toLocaleDateString('en-IN');
  };

  const applySavedReviewToPayments = (
    occupancyId: number,
    review: {
      reviewDecision: TenantReviewDecision;
      reviewComment: string | null;
      reviewVerifiedBy: string | null;
      reviewVerifiedOn: string | null;
    }
  ) => {
    setCurrentMonthPayments((prev) =>
      prev.map((payment) =>
        payment.occupancyId === occupancyId
          ? {
              ...payment,
              ...review
            }
          : payment
      )
    );
  };

  const persistTenantReview = async (occupancyId: number, review: TenantReviewState) => {
    try {
      setSavingReviewRows((prev) => ({
        ...prev,
        [occupancyId]: true
      }));

      const response = await apiService.saveRentalReview(occupancyId, {
        monthYear: currentMonthYear,
        decision: review.decision,
        comment: review.comment.trim() || null
      });

      const savedReview = response.data || response;

      setTenantReviews((prev) => ({
        ...prev,
        [occupancyId]: {
          decision: savedReview.reviewDecision || null,
          comment: savedReview.reviewComment || ''
        }
      }));

      applySavedReviewToPayments(occupancyId, {
        reviewDecision: savedReview.reviewDecision || null,
        reviewComment: savedReview.reviewComment || null,
        reviewVerifiedBy: savedReview.reviewVerifiedBy || null,
        reviewVerifiedOn: savedReview.reviewVerifiedOn || null
      });
    } catch (reviewError) {
      console.error('Error saving tenant review:', reviewError);
      setError(reviewError instanceof Error ? reviewError.message : 'Failed to save rental review.');
    } finally {
      setSavingReviewRows((prev) => ({
        ...prev,
        [occupancyId]: false
      }));
    }
  };

  const handleTenantReviewDecision = async (occupancyId: number, decision: Exclude<TenantReviewDecision, null>) => {
    const existingReview = tenantReviews[occupancyId] || { decision: null, comment: '' };
    const nextReview: TenantReviewState = {
      decision,
      comment: existingReview.comment || ''
    };

    setTenantReviews((prev) => ({
      ...prev,
      [occupancyId]: nextReview
    }));

    setExpandedReviewRows((prev) => ({
      ...prev,
      [occupancyId]: false
    }));

    await persistTenantReview(occupancyId, nextReview);
  };

  const handleTenantReviewComment = (occupancyId: number, comment: string) => {
    setTenantReviews((prev) => ({
      ...prev,
      [occupancyId]: {
        decision: prev[occupancyId]?.decision ?? null,
        comment
      }
    }));
  };

  const handleTenantReviewBlur = async (event: React.FocusEvent<HTMLTextAreaElement>, occupancyId: number) => {
    const nextFocusedElement = event.relatedTarget as HTMLElement | null;

    // If focus moves to approve/reject actions, let that click path handle persistence.
    if (nextFocusedElement?.closest('.tenant-review-actions')) {
      return;
    }

    const review = tenantReviews[occupancyId] || { decision: null, comment: '' };
    await persistTenantReview(occupancyId, review);
  };

  const toggleTenantReviewPanel = (occupancyId: number) => {
    setExpandedReviewRows((prev) => ({
      ...prev,
      [occupancyId]: !prev[occupancyId]
    }));
  };

  if (loading && !occupancyInfo) {
    return (
      <div className="rental-collection-details">
        <LoadingSpinner text="Loading rental collection details" />
      </div>
    );
  }

  return (
    <div className="rental-collection-details">
      <h2 className="section-heading">Rental Collection</h2>
      <div className="rental-collection-tabs" role="tablist" aria-label="Rental collection views">
        <button
          type="button"
          className={`rental-collection-tab ${activeTab === 'collection' ? 'active' : ''}`}
          onClick={() => setActiveTab('collection')}
          role="tab"
          aria-selected={activeTab === 'collection'}
        >
          Collection
        </button>
        <button
          type="button"
          id="rental-trends-tab"
          className={`rental-collection-tab ${activeTab === 'trends' ? 'active' : ''}`}
          onClick={() => setActiveTab('trends')}
          role="tab"
          aria-selected={activeTab === 'trends'}
          aria-controls="rental-trends-tabpanel"
        >
          Monthly Trends
        </button>
        {hasAnyRole(['admin', 'manager', 'accountant']) && (
          <button
            type="button"
            className={`rental-collection-tab ${activeTab === 'tracking' ? 'active' : ''}`}
            onClick={() => setActiveTab('tracking')}
            role="tab"
            aria-selected={activeTab === 'tracking'}
          >
            Payment Tracking
          </button>
        )}
      </div>

      {activeTab === 'tracking' ? (
        <PaymentTracking />
      ) : activeTab === 'trends' ? (
        <section
          id="rental-trends-tabpanel"
          className="rental-monthly-trends-panel"
          role="tabpanel"
          aria-labelledby="rental-trends-tab"
        >
          <div className="rental-monthly-trends-heading">
            <div>
              <span className="rental-monthly-trends-eyebrow">MONTHLY ROOM PERFORMANCE</span>
              <h3>Monthly Rental Collection Trends</h3>
              <p>Daily collection and estimated outstanding by room for the selected month.</p>
            </div>
          </div>
          <div className="rental-monthly-room-breakdown">
            <div className="rental-monthly-room-breakdown-header">
              <div>
                <h4>Daily collection</h4>
                <p>Hover or focus a bar to see its amount and room numbers; select a room to filter the trend.</p>
              </div>
              <div className="rental-monthly-room-filters">
                <label htmlFor="rental-trends-month">
                  Month
                  <input
                    id="rental-trends-month"
                    type="month"
                    value={selectedTrendsMonth}
                    onChange={(event) => {
                      if (/^\d{4}-\d{2}$/.test(event.target.value)) {
                        setSelectedTrendsMonth(event.target.value);
                        setSelectedTrendsOccupancyId('all');
                      }
                    }}
                    required
                  />
                </label>
                <label htmlFor="rental-trends-room">
                  Room
                  <select
                    id="rental-trends-room"
                    value={selectedTrendsOccupancyId}
                    onChange={(event) => setSelectedTrendsOccupancyId(event.target.value)}
                  >
                    <option value="all">All rooms</option>
                    {monthlyRoomStatuses.map((payment) => (
                      <option key={payment.occupancyId} value={payment.occupancyId}>
                        Room {payment.roomNumber} — {payment.tenantName}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            {dailyCollectionsLoading ? (
              <LoadingSpinner text="Loading room-wise collections" />
            ) : dailyCollectionsError ? (
              <div className="error-alert" role="alert">
                <span>{dailyCollectionsError}</span>
                <button
                  type="button"
                  className="rental-monthly-trends-retry"
                  onClick={() => setDailyCollectionsRetry((retry) => retry + 1)}
                >
                  Retry
                </button>
              </div>
            ) : monthlyRoomStatuses.length > 0 || dailyRoomCollections.length > 0 ? (
              <>
                <MonthlyRoomDailyChart
                  month={selectedTrendsMonth}
                  balances={monthlyRoomStatuses}
                  collections={dailyRoomCollections}
                  selectedOccupancyId={selectedTrendsOccupancyId}
                />
                <MonthlyRoomCollectionSummary
                  month={selectedTrendsMonth}
                  balances={monthlyRoomStatuses}
                  collections={dailyRoomCollections}
                  selectedOccupancyId={selectedTrendsOccupancyId}
                />
                <DailyRoomCollectionByDateTable
                  month={selectedTrendsMonth}
                  balances={monthlyRoomStatuses}
                  collections={dailyRoomCollections}
                  selectedOccupancyId={selectedTrendsOccupancyId}
                />
                <MonthlyRoomCollectionTable
                  balances={monthlyRoomStatuses}
                  collections={dailyRoomCollections}
                  selectedOccupancyId={selectedTrendsOccupancyId}
                />
              </>
            ) : (
              <div className="empty-state compact">
                <p>No room-wise rental data is available for this month.</p>
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
      {error && (
        <div className="error-alert">
          <span>{error}</span>
          <button onClick={() => setError(null)}>&times;</button>
        </div>
      )}

      {/* Occupancy Selector */}
      <div className="selector-card">
        <div className="selector-wrapper">
          <div className="selector-label-row">
            <label className="selector-label">Select Tenant & Room</label>
            {selectedOccupancyId && (
              <button
                type="button"
                className="clear-selection-button"
                onClick={clearOccupancySelection}
              >
                Clear selection
              </button>
            )}
          </div>

          <div className="room-tenant-selector-grid">
            <div className="selector-subfield">
              <label className="sub-selector-label">Room</label>
              <select
                className="form-select"
                value={selectedRoomNumber}
                onChange={(event) => {
                  const value = event.target.value;
                  setSelectedRoomNumber(value);

                  if (!value) {
                    setSelectedOccupancyId(null);
                    return;
                  }

                  const nextOccupancyId = getDefaultOccupancyForRoom(value);
                  setSelectedOccupancyId(nextOccupancyId);
                }}
                aria-label="Select room"
              >
                <option value="">Select room</option>
                {roomOptions.map((roomNumber) => (
                  <option key={roomNumber} value={roomNumber}>
                    Room {roomNumber}
                  </option>
                ))}
              </select>
            </div>

            <div className="selector-subfield">
              <label className="sub-selector-label">Tenant</label>
              <select
                className="form-select"
                value={selectedOccupancyId?.toString() || ''}
                onChange={(event) => {
                  const value = event.target.value;
                  setSelectedOccupancyId(value ? parseInt(value) : null);
                }}
                aria-label="Select tenant"
                disabled={!selectedRoomNumber}
              >
                <option value="">{selectedRoomNumber ? 'Select tenant' : 'Select room first'}</option>
                {roomTenantOptions.map((option) => {
                  const isActiveOccupancy = activeOccupancyIds.has(option.id);
                  const optionLabel = isActiveOccupancy
                    ? `${option.label} <<<Active>>>`
                    : option.label;

                  return (
                    <option
                      key={option.id}
                      value={option.id}
                      className={isActiveOccupancy ? 'paid-occupancy-option' : ''}
                      style={
                        isActiveOccupancy
                          ? {
                              backgroundColor: '#dcfce7',
                              color: '#166534',
                              fontWeight: 600
                            }
                          : undefined
                      }
                    >
                      {optionLabel}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        </div>
      </div>

      {occupancyInfo && (
        <>
          {/* Occupancy Information Card */}
          <div className="occupancy-info-card">
            <div className="info-header">
              <h2>{occupancyInfo.tenantName}</h2>
              <span className="room-badge">Room {occupancyInfo.roomNumber}</span>
            </div>

            <div className="info-grid">
              <div className="info-item">
                <label>Check-In Date</label>
                <p>{new Date(occupancyInfo.checkInDate).toLocaleDateString()}</p>
              </div>
              <div className="info-item">
                <label>Check-Out Date</label>
                <p>{occupancyInfo.checkOutDate ? new Date(occupancyInfo.checkOutDate).toLocaleDateString() : 'Active'}</p>
              </div>
              <div className="info-item">
                <label>Monthly Rent</label>
                <p className="amount">{formatCurrency(occupancyInfo.rentFixed)}</p>
              </div>
              <div className="info-item">
                <label>Last Payment Date</label>
                <p>{occupancyInfo.lastPaymentDate ? new Date(occupancyInfo.lastPaymentDate).toLocaleDateString() : 'No payments'}</p>
              </div>
            </div>
          </div>

          {/* Financial Summary Cards */}
          <div className="summary-cards-grid">
            <div className="summary-card">
              <div className="card-label">{formatMonthTitle(currentMonthYear)} Received (Payments)</div>
              <div className="card-value received">{formatCurrency(selectedMonthReceived)}</div>
              <div className="card-subtext">{selectedMonthPaymentCount} payment(s)</div>
            </div>

            <div className="summary-card">
              <div className="card-label">{formatMonthTitle(currentMonthYear)} Charges (EB)</div>
              <div className="card-value charges">{formatCurrency(toNumber(selectedOccupancyMonthlyPayment?.charges))}</div>
            </div>

            <div className="summary-card">
              <div className="card-label">{formatMonthTitle(currentMonthYear)} Receivable (Rent + Charges/EB)</div>
              <div className="card-value">{formatCurrency(selectedMonthReceivable)}</div>
            </div>

            <div className="summary-card">
              <div className="card-label">{formatMonthTitle(currentMonthYear)} Outstanding</div>
              <div className="card-value balance">{formatCurrency(selectedMonthOutstanding)}</div>
            </div>
          </div>

          {/* Add Payment Button */}
          <div className="action-section">
            <button
              className="btn btn-primary btn-large"
              onClick={() => setShowForm(!showForm)}
              disabled={loading}
            >
              {showForm ? '✕ Cancel' : '+ Add Payment'}
            </button>
          </div>

          {/* Payment Form */}
          {showForm && (
            <div className="payment-form-card">
              <h3>Record Payment</h3>
              <form onSubmit={handleSubmit} className="payment-form">
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="rentFixed">Fixed Rent (₹)</label>
                    <input
                      type="number"
                      id="rentFixed"
                      name="rentFixed"
                      value={formData.rentFixed}
                      onChange={handleInputChange}
                      placeholder="0.00"
                      min="0"
                      step="0.01"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="rentReceivedOn">Payment Date</label>
                    <input
                      type="date"
                      id="rentReceivedOn"
                      name="rentReceivedOn"
                      value={formData.rentReceivedOn}
                      onChange={handleInputChange}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="rentReceived">Rent Received (₹)</label>
                    <input
                      type="number"
                      id="rentReceived"
                      name="rentReceived"
                      value={formData.rentReceived}
                      onChange={handleInputChange}
                      placeholder="0.00"
                      min="0"
                      step="0.01"
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="charges">Charges (EB) (₹)</label>
                    <input
                      type="number"
                      id="charges"
                      name="charges"
                      value={formData.charges}
                      onChange={handleInputChange}
                      placeholder="0.00"
                      min="0"
                      step="0.01"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="modeOfPayment">Payment Mode</label>
                    <select
                      id="modeOfPayment"
                      name="modeOfPayment"
                      value={formData.modeOfPayment}
                      onChange={handleInputChange}
                    >
                      <option value="cash">Cash</option>
                      <option value="cheque">Cheque</option>
                      <option value="upi">UPI</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="other">Other</option>
                      <option value="checkout">CheckOut</option>
                    </select>
                  </div>
                </div>

                <div className="form-group full-width">
                  <label htmlFor="screenshot">Payment Proof (Screenshot)</label>
                  <div className="file-input-wrapper">
                    <input
                      type="file"
                      id="screenshot"
                      name="screenshot"
                      accept="image/*"
                      onChange={handleFileChange}
                    />
                    <div className="file-label">
                      {formData.screenshot ? (
                        <>
                          <span className="upload-icon">✓</span>
                          <span className="file-name">{formData.screenshot.name}</span>
                        </>
                      ) : (
                        <>
                          <span className="upload-icon">📷</span>
                          <span>Click to upload or drag and drop</span>
                          <span className="file-hint">PNG, JPG, GIF up to 50MB</span>
                        </>
                      )}
                    </div>
                  </div>

                  {previewUrl && (
                    <div className="preview-container">
                      <p className="preview-label">Preview</p>
                      <img src={previewUrl} alt="Payment proof preview" className="preview-image" />
                    </div>
                  )}
                </div>

                {uploadProgress > 0 && uploadProgress < 100 && (
                  <div className="progress-section">
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${uploadProgress}%` }}></div>
                    </div>
                    <p className="progress-text">Uploading... {uploadProgress}%</p>
                  </div>
                )}

                <div className="form-actions">
                  <button
                    type="submit"
                    className="btn btn-success"
                    disabled={loading || uploadProgress > 0}
                  >
                    {loading ? 'Saving...' : 'Save Payment'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setShowForm(false);
                      setFormData({
                        rentFixed: occupancyInfo?.rentFixed != null ? String(occupancyInfo.rentFixed) : '',
                        rentReceived: '',
                        charges: '',
                        modeOfPayment: 'cash',
                        rentReceivedOn: new Date().toISOString().split('T')[0],
                        screenshot: null
                      });
                      setPreviewUrl(null);
                    }}
                    disabled={loading}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      {selectedOccupancyId && (
        <div className="payment-history-section">
          <h3>Payment History & Details Breakdown</h3>

          {rentalRecords.length > 0 ? (
            renderPaymentHistoryTable(rentalRecords, { showActions: true })
          ) : (
            <div className="empty-state">
              <p>No payment records yet. {showForm ? '' : 'Click "Add Payment" to record the first payment.'}</p>
            </div>
          )}
        </div>
      )}

      <div className={`current-month-status-card ${isCurrentMonthSelected ? 'current-month-highlight' : ''}`}>
        <div className="current-month-header">
          <div className="current-month-heading">
            <span className="current-month-eyebrow">OCCUPIED ROOM REPORT</span>
            <h3>Rental Status - {formatMonthTitle(currentMonthYear)}</h3>
            <p>Shows rental payment status for all occupied rooms in the selected period.</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchCurrentMonthPayments}
            disabled={currentMonthLoading}
          >
            {currentMonthLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {/* Date Range Filter */}
        <div className="rental-date-filter-bar">
          <div className="rental-date-filter-group">
            <label htmlFor="selectedMonthFilter">Month</label>
            <input
              type="month"
              id="selectedMonthFilter"
              value={selectedMonthFilter}
              onChange={(e) => setSelectedMonthFilter(e.target.value)}
            />
          </div>
          <div className="rental-date-filter-group">
            <label htmlFor="selectedRoomFilter">Room</label>
            <select
              id="selectedRoomFilter"
              value={selectedRoomFilter}
              onChange={(e) => setSelectedRoomFilter(e.target.value)}
            >
              <option value="all">All Rooms</option>
              {roomFilterOptions.map((roomNumber) => (
                <option key={roomNumber} value={roomNumber}>
                  Room {roomNumber}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="rental-reset-filter-btn"
            onClick={() => {
              setSelectedMonthFilter(getDefaultMonthValue());
              setSelectedRoomFilter('all');
              setSelectedStatusFilter(null);
            }}
          >
            Reset to Current Month
          </button>
        </div>

        {/* Status Summary Filters */}
        {!currentMonthLoading && roomFilteredPayments.length > 0 && (
          <div className="status-summary">
            <div 
              className={`status-badge paid ${selectedStatusFilter === 'paid' ? 'active' : ''}`}
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'paid' ? null : 'paid')}
              role="button"
              tabIndex={0}
            >
              <span className="status-label">Paid</span>
              <span className="status-count">{paidCount}</span>
            </div>
            <div 
              className={`status-badge partial ${selectedStatusFilter === 'partial' ? 'active' : ''}`}
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'partial' ? null : 'partial')}
              role="button"
              tabIndex={0}
            >
              <span className="status-label">Partial</span>
              <span className="status-count">{partialCount}</span>
            </div>
            <div 
              className={`status-badge pending ${selectedStatusFilter === 'pending' ? 'active' : ''}`}
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'pending' ? null : 'pending')}
              role="button"
              tabIndex={0}
            >
              <span className="status-label">Pending</span>
              <span className="status-count">{pendingCount}</span>
            </div>
            <div 
              className={`status-badge merged ${selectedStatusFilter === 'merged' ? 'active' : ''}`}
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'merged' ? null : 'merged')}
              role="button"
              tabIndex={0}
            >
              <span className="status-label">Merged</span>
              <span className="status-count">{mergedCount}</span>
            </div>
            <div 
              className={`status-badge approved ${selectedStatusFilter === 'approved' ? 'active' : ''}`}
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'approved' ? null : 'approved')}
              role="button"
              tabIndex={0}
            >
              <span className="status-label">Approved</span>
              <span className="status-count">{approvedCount}</span>
            </div>
            <div 
              className={`status-badge rejected ${selectedStatusFilter === 'rejected' ? 'active' : ''}`}
              onClick={() => setSelectedStatusFilter(selectedStatusFilter === 'rejected' ? null : 'rejected')}
              role="button"
              tabIndex={0}
            >
              <span className="status-label">Rejected</span>
              <span className="status-count">{rejectedCount}</span>
            </div>
          </div>
        )}

        {currentMonthError && (
          <div className="current-month-error">{currentMonthError}</div>
        )}

        {!currentMonthError && roomFilteredPayments.length === 0 && !currentMonthLoading && (
          <div className="empty-state compact">
            <p>No occupied room records found for this filter.</p>
          </div>
        )}

        {!currentMonthError && roomFilteredPayments.length > 0 && filteredCurrentMonthPayments.length === 0 && !currentMonthLoading && (
          <div className="empty-state compact">
            <p>No {selectedStatusFilter || 'matching'} occupied room records found</p>
            <button 
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSelectedStatusFilter(null);
                setSelectedRoomFilter('all');
              }}
            >
              Clear Filters
            </button>
          </div>
        )}

        {filteredCurrentMonthPayments.length > 0 && (
          <>
            <div className="current-month-summary-grid">
              <div className="current-month-summary-item">
                <span>Total Occupied Rooms</span>
                <strong>{filteredCurrentMonthPayments.length}</strong>
              </div>
              <div className="current-month-summary-item highlight-received">
                <span>Total Received (Rent + EB)</span>
                <strong>{formatCurrency(totalReceivedAmount)}</strong>
              </div>
              <div className="current-month-summary-item highlight-charges">
                <span>Total Charges</span>
                <strong>{formatCurrency(totalChargesAmount)}</strong>
              </div>
              <div className="current-month-summary-item highlight-pending-balance">
                <span>Total Pending Balance</span>
                <strong>{formatCurrency(totalPendingBalanceAmount)}</strong>
              </div>
            </div>

            <div className="table-wrapper current-month-table-wrapper">
              <table className="payment-table current-month-table compact-grid">
                <thead>
                  <tr>
                    <th>Room</th>
                    <th>Tenant</th>
                    <th>Check-Out</th>
                    <th>Pro-Rata Rent</th>
                    <th>Charges (EB)</th>
                    <th>Total</th>
                    <th>Balance</th>
                    <th>Received</th>
                    <th>Status</th>
                    <th>Last Payment</th>
                    <th>Proof</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCurrentMonthPayments.map((item) => {
                    const review = tenantReviews[item.occupancyId] || { decision: null, comment: '' };
                    const isReviewExpanded = expandedReviewRows[item.occupancyId] || false;
                    const isSavingReview = savingReviewRows[item.occupancyId] || false;
                    const savedReviewDate = formatReviewSavedDate(item.reviewVerifiedOn);
                    const effectiveCharges = toNumber(item.charges);
                    const totalDue = toNumber(item.proRataRent) + effectiveCharges;
                    const hasPaymentRecord = Boolean(item.rentReceivedOn)
                      || toNumber(item.rentReceived) > 0
                      || toNumber(item.receivedCharges) > 0;
                    const effectiveReceived = getEffectiveReceived(
                      toNumber(item.rentReceived),
                      hasPaymentRecord,
                      toNumber(item.receivedCharges)
                    );
                    const effectiveStatus = getEffectiveStatus(item);
                    const itemBalance = Math.max(0, totalDue - effectiveReceived);
                    const tenantReviewDecision = getReviewDecision(item);
                    // Check if this is a shop (room numbers like S1, S2, SHOP-1 etc or any number > 100 can be marked as shop)
                    const isShop = /^[Ss]/.test(item.roomNumber) || /[Ss]hop/i.test(item.roomNumber);

                    return (
                      <tr
                        key={item.occupancyId}
                        className={`${isShop ? 'shop-row' : ''} ${tenantReviewDecision ? `review-${tenantReviewDecision}` : 'review-pending'}`.trim()}
                      >
                        <td className={isShop ? 'shop-cell' : ''}>
                          <button
                            type="button"
                            className="room-number-payment-button"
                            onClick={() => openAddPaymentForRoom(item)}
                            title={`Add payment for Room ${item.roomNumber}`}
                            aria-label={`Add payment for Room ${item.roomNumber}`}
                          >
                            {item.roomNumber}
                          </button>
                        </td>
                        <td className="tenant-cell">
                          <div className="tenant-name-with-info">
                            <strong>{item.tenantName}</strong>
                            <button
                              type="button"
                              className="tenant-payment-history-button"
                              title="Payment history"
                              aria-label={`Show payment history for ${item.tenantName}`}
                              onClick={(event) => openPaymentHistoryPopup(event, item)}
                            >
                              🧾
                            </button>
                            <button
                              type="button"
                              className="tenant-info-button"
                              title="View tenant details"
                              aria-label={`View tenant details for ${item.tenantName}`}
                              onClick={(event) => openTenantInfoPopup(event, item)}
                            >
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
                                <circle cx="12" cy="12" r="2.5" />
                              </svg>
                            </button>
                          </div>
                        </td>
                        <td className="checkout-cell">
                          <div className="checkout-cell-content">
                            {item.checkOutDate
                              ? new Date(item.checkOutDate).toLocaleDateString('en-IN')
                              : '—'}
                            {isDateInCurrentMonth(item.checkInDate) && (
                              <img
                                className="tenant-activity-icon"
                                src="/Tenant_New.png"
                                alt="New check-in this month"
                                title="New check-in this month"
                              />
                            )}
                            {isDateInCurrentMonth(item.checkOutDate) && (
                              <img
                                className="tenant-activity-icon"
                                src="/tenant_Checkout.png"
                                alt="Checked out this month"
                                title="Checked out this month"
                              />
                            )}
                          </div>
                        </td>
                        <td className="amount">{formatCurrency(item.proRataRent)}</td>
                        <td className="amount eb-charges">
                          <div className="eb-charge-content">
                            <span>{formatCurrency(effectiveCharges)}</span>
                            {effectiveCharges > 0 && (
                              <button
                                type="button"
                                className="eb-charge-icon"
                                onClick={() => openEbDetails(item.roomNumber, `${item.year}-${String(item.month).padStart(2, '0')}`)}
                                title={`EB details for Room ${item.roomNumber}`}
                                aria-label={`Show EB details for Room ${item.roomNumber}`}
                              >
                                ⚡
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="amount total-due">{formatCurrency(totalDue)}</td>
                        <td
                          className={`amount balance ${itemBalance > 0 ? 'pending' : 'success'}`}
                          title={getBalanceTooltip(item)}
                        >
                          {formatCurrency(itemBalance)}
                        </td>
                        <td className="amount received">
                          <span>{formatCurrency(effectiveReceived)}</span>
                        </td>
                        <td>
                          <span className={`payment-status-badge ${effectiveStatus}`}>
                            {effectiveStatus}
                          </span>
                        </td>
                        <td>
                          {item.rentReceivedOn
                            ? new Date(item.rentReceivedOn).toLocaleDateString('en-IN')
                            : 'No payment'}
                        </td>
                        <td className="proof-cell">
                          <div className="proof-cell-content">
                            {item.modeOfPayment ? renderPaymentModeIcon(item.modeOfPayment) : null}
                            {(() => {
                              const paymentMode = (item.modeOfPayment || '').trim();
                              const normalizedMode = paymentMode.toLowerCase();
                              const compactMode = normalizedMode.replace(/\s+|\.|-/g, '');
                              const isCashMode =
                                normalizedMode === 'cash' ||
                                normalizedMode === 'பணம்' ||
                                compactMode === 'பணம்' ||
                                normalizedMode === 'money';

                              return isCashMode ? (
                                <button
                                  type="button"
                                  className="view-income-transactions-btn"
                                  onClick={() => {
                                    setSelectedIncomeRoom(item.roomNumber);
                                    setSelectedIncomeOccupancyId(item.occupancyId);
                                    setShowIncomeTransactions(true);
                                  }}
                                  title="View current-month income transactions"
                                  aria-label="View current-month income transactions"
                                >
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" />
                                  </svg>
                                </button>
                              ) : null;
                            })()}
                            {item.screenshotUrl ? (
                              <button
                                type="button"
                                className="last-proof-link"
                                title="Preview payment proof"
                                onClick={(event) =>
                                  handleProofOpen(
                                    event,
                                    getProofUrl(item.screenshotUrl, item.rentReceivedOn, item.folder),
                                    `Payment proof ${item.tenantName}`
                                  )
                                }
                              >
                                <img
                                  src={getProofUrl(item.screenshotUrl, item.rentReceivedOn, item.folder)}
                                  alt={`Payment proof ${item.tenantName}`}
                                  className="last-proof-thumb"
                                  onClick={(event) =>
                                    handleProofOpen(
                                      event,
                                      getProofUrl(item.screenshotUrl, item.rentReceivedOn, item.folder),
                                      `Payment proof ${item.tenantName}`
                                    )
                                  }
                                />
                              </button>
                            ) : (
                              <span className="no-proof">-</span>
                            )}
                          </div>
                        </td>
                        <td className="review-cell">
                          <div className="tenant-review-panel">
                            <div className="tenant-review-topline">
                              <div className="tenant-review-actions" role="group" aria-label={`Review actions for ${item.tenantName}`}>
                                <button
                                  type="button"
                                  className={`review-icon-button approve ${review.decision === 'approved' ? 'active' : ''}`}
                                  onClick={() => handleTenantReviewDecision(item.occupancyId, 'approved')}
                                  aria-label={`Approve ${item.tenantName}`}
                                  aria-pressed={review.decision === 'approved'}
                                  title={canChangeReviewStatus ? `Approve ${item.tenantName}` : 'Managers can update comments only'}
                                  disabled={isSavingReview || !canChangeReviewStatus}
                                >
                                  <span className="review-icon" aria-hidden="true">✓</span>
                                </button>
                                <button
                                  type="button"
                                  className={`review-icon-button reject ${review.decision === 'rejected' ? 'active' : ''}`}
                                  onClick={() => handleTenantReviewDecision(item.occupancyId, 'rejected')}
                                  aria-label={`Reject ${item.tenantName}`}
                                  aria-pressed={review.decision === 'rejected'}
                                  title={canChangeReviewStatus ? `Reject ${item.tenantName}` : 'Managers can update comments only'}
                                  disabled={isSavingReview || !canChangeReviewStatus}
                                >
                                  <span className="review-icon" aria-hidden="true">✕</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                className={`review-status-trigger ${review.decision || 'unreviewed'}`}
                                onClick={() => toggleTenantReviewPanel(item.occupancyId)}
                                aria-expanded={isReviewExpanded}
                                aria-controls={`review-panel-${item.occupancyId}`}
                                aria-label={review.decision ? `Marked ${review.decision}` : 'Pending review'}
                                title={review.decision ? `Marked ${review.decision}` : 'Pending review'}
                                disabled={isSavingReview}
                              >
                                <span className={`review-status-text ${review.decision || 'unreviewed'}`}>
                                  {review.decision === 'approved' ? (
                                    <span className="review-status-icon approved" aria-hidden="true">✓</span>
                                  ) : review.decision === 'rejected' ? (
                                    <span className="review-status-icon rejected" aria-hidden="true">✕</span>
                                  ) : (
                                    <span className="review-status-icon" aria-hidden="true"></span>
                                  )}
                                </span>
                                <span className={`review-status-caret ${isReviewExpanded ? 'expanded' : ''}`} aria-hidden="true">
                                  ▾
                                </span>
                              </button>
                            </div>
                            {isReviewExpanded && (
                              <div
                                id={`review-panel-${item.occupancyId}`}
                                className="review-panel-body"
                              >
                                <label className="review-comment-label" htmlFor={`review-comment-${item.occupancyId}`}>
                                  Reviewer Comment
                                </label>
                                <textarea
                                  id={`review-comment-${item.occupancyId}`}
                                  className="review-comment-input"
                                  value={review.comment}
                                  onChange={(event) => handleTenantReviewComment(item.occupancyId, event.target.value)}
                                  onBlur={(event) => handleTenantReviewBlur(event, item.occupancyId)}
                                  placeholder={
                                    review.decision === 'approved'
                                      ? 'Add an approval note'
                                      : review.decision === 'rejected'
                                        ? 'Add a rejection reason'
                                        : 'Add an optional review comment'
                                  }
                                  rows={3}
                                  maxLength={240}
                                  disabled={isSavingReview}
                                />
                                <div className="review-comment-footer">
                                  <span className="review-meta-text">
                                    {item.reviewVerifiedBy
                                      ? `Saved by ${item.reviewVerifiedBy}${savedReviewDate ? ` on ${savedReviewDate}` : ''}`
                                      : 'Not saved yet'}
                                  </span>
                                  {!canChangeReviewStatus && (
                                    <span className="review-meta-text">Managers can update comments only.</span>
                                  )}
                                  <span>{isSavingReview ? 'Saving...' : `${review.comment.length}/240`}</span>
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {!selectedOccupancyId && !loading && (
        <div className="empty-state">
          <p>👆 Select a tenant and room to view rental collection details</p>
        </div>
      )}

      {paymentHistoryPopup.open && (
        <div className="payment-history-popup-overlay" onClick={closePaymentHistoryPopup} role="presentation">
          <div className="payment-history-popup-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Payment history for ${paymentHistoryPopup.tenantName}`}>
            <div className="payment-history-popup-header">
              <div>
                <h3>{paymentHistoryPopup.tenantName}</h3>
                <p>Room {paymentHistoryPopup.roomNumber} • Payment History & Details Breakdown</p>
              </div>
              <button type="button" className="modal-close-btn" onClick={closePaymentHistoryPopup} aria-label="Close payment history">
                ✕
              </button>
            </div>

            {paymentHistoryPopup.loading ? (
              <div className="empty-state compact"><p>Loading payment history...</p></div>
            ) : paymentHistoryPopup.error ? (
              <div className="empty-state compact"><p>{paymentHistoryPopup.error}</p></div>
            ) : paymentHistoryPopup.records.length === 0 ? (
              <div className="empty-state compact"><p>No payment records found.</p></div>
            ) : (
              renderPaymentHistoryTable(paymentHistoryPopup.records)
            )}
          </div>
        </div>
      )}

      {tenantInfoPopup.open && (
        <div
          className="tenant-info-popover-overlay"
          onClick={closeTenantInfoPopup}
          role="presentation"
        >
          <div
            className="tenant-info-popover"
            style={{ left: tenantInfoPopup.x + 18, top: tenantInfoPopup.y + 18 }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="false"
            aria-label={`Tenant details for ${tenantInfoPopup.tenantName}`}
          >
            <div className="tenant-info-popover-header">
              <strong>{tenantInfoPopup.tenantName}</strong>
              <div className="tenant-info-popover-header-actions">
                <button
                  type="button"
                  className="tenant-info-popover-view"
                  onClick={openTenantInManagement}
                  title="Open tenant in Tenant Management"
                  aria-label={`Open ${tenantInfoPopup.tenantName} in Tenant Management`}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M14 4h6v6M20 4l-9 9" />
                    <path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="tenant-info-popover-close"
                  onClick={closeTenantInfoPopup}
                  aria-label="Close tenant details"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="tenant-info-popover-body">
              <div className="tenant-info-row">
                <span className="tenant-info-label">Check-in:</span>
                <span className="tenant-info-value">
                  {tenantInfoPopup.checkInDate && tenantInfoPopup.checkInDate !== 'N/A'
                    ? new Date(tenantInfoPopup.checkInDate).toLocaleDateString('en-IN')
                    : 'N/A'}
                </span>
              </div>
              <div className="tenant-info-row">
                <span className="tenant-info-label">Rent Fixed:</span>
                <span className="tenant-info-value">
                  {tenantInfoPopup.rentFixed != null ? formatCurrency(tenantInfoPopup.rentFixed) : 'N/A'}
                </span>
              </div>
              <div className="tenant-info-row">
                <span className="tenant-info-label">Phone:</span>
                <span className="tenant-info-value">
                  {tenantInfoPopup.phoneNumber && tenantInfoPopup.phoneNumber !== 'N/A' ? (
                    <a
                      className="tenant-info-phone-link"
                      href={`tel:${tenantInfoPopup.phoneNumber.replace(/[^\d+]/g, '')}`}
                    >
                      {tenantInfoPopup.phoneNumber}
                    </a>
                  ) : 'N/A'}
                </span>
              </div>
              <div className="tenant-info-row">
                <span className="tenant-info-label">Advance Paid:</span>
                <span className="tenant-info-value">
                  {tenantInfoPopup.advancePaid != null ? formatCurrency(tenantInfoPopup.advancePaid) : 'N/A'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {ebDetailsPopup.open && (
        <div className="eb-details-overlay" onClick={closeEbDetails} role="presentation">
          <div className="eb-details-popup" onClick={(event) => event.stopPropagation()}>
            <div className="eb-details-header">
              <div>
                <h3>EB Details</h3>
                <p>Room {ebDetailsPopup.roomNumber} • {ebDetailsPopup.monthLabel}</p>
              </div>
              <button type="button" className="eb-details-close" onClick={closeEbDetails} aria-label="Close EB details">
                ✕
              </button>
            </div>

            {ebDetailsPopup.loading ? (
              <div className="eb-details-loading">Loading EB details...</div>
            ) : ebDetailsPopup.error ? (
              <div className="eb-details-empty">{ebDetailsPopup.error}</div>
            ) : (
              <div className="eb-details-table-wrap">
                <table className="eb-details-table">
                  <thead>
                    <tr>
                      <th>Meter</th>
                      <th>Reading Date</th>
                      <th>Start</th>
                      <th>End</th>
                      <th>Units</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ebDetailsPopup.records.map((record: any, index: number) => (
                      <tr key={`${record.serviceConsumptionId || index}-${record.serviceName || 'eb'}`}>
                        <td>{record.meterNo || '-'}</td>
                        <td>{record.readingTakenDate ? new Date(record.readingTakenDate).toLocaleDateString('en-IN') : '-'}</td>
                        <td>{record.startingReading ?? '-'}</td>
                        <td>{record.endingReading ?? '-'}</td>
                        <td className="eb-table-units">{record.unitsConsumed ?? 0}</td>
                        <td className="eb-table-amount">₹{Number(record.totalAmount || 0).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {proofPreview && (
        <div
          className="proof-preview-overlay"
          onClick={() => setProofPreview(null)}
          role="presentation"
        >
          <div
            className="proof-preview-modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Payment proof preview"
          >
            <button
              type="button"
              className="proof-preview-close"
              onClick={() => setProofPreview(null)}
              aria-label="Close payment proof preview"
            >
              ✕
            </button>
            <img
              src={proofPreview.url}
              alt={proofPreview.alt}
              className="proof-preview-image"
            />
          </div>
        </div>
      )}

      {showIncomeTransactions && (
        <div className="income-transactions-overlay" role="presentation" onClick={() => {
          setShowIncomeTransactions(false);
          setSelectedIncomeRoom(null);
          setSelectedIncomeOccupancyId(null);
        }}>
          <div className="income-transactions-modal" role="dialog" aria-modal="true" aria-label="Current-month income transactions" onClick={(event) => event.stopPropagation()}>
            <div className="income-transactions-header">
              <h2>Current Month Income</h2>
              <button
                type="button"
                className="income-transactions-close"
                onClick={() => {
                  setShowIncomeTransactions(false);
                  setSelectedIncomeRoom(null);
                  setSelectedIncomeOccupancyId(null);
                }}
                aria-label="Close income transactions"
                title="Close"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <TransactionManagement
              incomeOnly
              preselectedRoomNumber={selectedIncomeRoom}
              preselectedOccupancyId={selectedIncomeOccupancyId}
              selectedMonth={selectedMonthFilter}
            />
          </div>
        </div>
      )}

      {/* Edit Payment Modal */}
      {editingRecord && (
        <div className="edit-payment-modal-overlay">
          <div className="edit-payment-modal">
            <button 
              className="modal-close-btn"
              onClick={handleCancelEdit}
              aria-label="Close"
            >
              ✕
            </button>
            
            <h2>Edit Payment Record</h2>
            <p className="modal-subtitle">Occupancy: {editingRecord.tenantName} - Room {editingRecord.roomNumber}</p>
            
            <div className="edit-form-container">
              <div className="edit-form-group">
                <label htmlFor="editRentFixed">Fixed Rent (₹)</label>
                <input
                  type="number"
                  id="editRentFixed"
                  value={editFormData.rentFixed || ''}
                  onChange={(e) => handleEditFormChange('rentFixed', parseFloat(e.target.value))}
                  placeholder="Enter fixed rent"
                  min="0"
                  step="0.01"
                />
              </div>

              <div className="edit-form-group">
                <label htmlFor="editRentReceived">Rent Received (₹)</label>
                <input
                  type="number"
                  id="editRentReceived"
                  value={editFormData.rentReceived || ''}
                  onChange={(e) => handleEditFormChange('rentReceived', parseFloat(e.target.value))}
                  placeholder="Enter amount"
                  min="0"
                  step="0.01"
                />
              </div>

              <div className="edit-form-group">
                <label htmlFor="editCharges">Charges (₹)</label>
                <input
                  type="number"
                  id="editCharges"
                  value={editFormData.charges || ''}
                  onChange={(e) => handleEditFormChange('charges', parseFloat(e.target.value))}
                  placeholder="Enter charges"
                  min="0"
                  step="0.01"
                />
              </div>

              <div className="edit-form-group">
                <label htmlFor="editPaymentDate">Payment Date</label>
                <input
                  type="date"
                  id="editPaymentDate"
                  value={editFormData.rentReceivedOn || ''}
                  onChange={(e) => handleEditFormChange('rentReceivedOn', e.target.value)}
                  disabled
                  title="Payment date cannot be changed. Create a new payment record if the date needs to be corrected."
                />
                <small className="field-note">Payment date cannot be edited (uniquely identifies this payment)</small>
              </div>

              <div className="edit-form-group">
                <label htmlFor="editPaymentMode">Mode of Payment</label>
                <select
                  id="editPaymentMode"
                  value={editFormData.modeOfPayment || 'cash'}
                  onChange={(e) => handleEditFormChange('modeOfPayment', e.target.value)}
                >
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="online_payment">Online Payment</option>
                  <option value="upi">UPI</option>
                  <option value="checkout">CheckOut</option>
                </select>
              </div>
            </div>

            <div className="edit-form-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCancelEdit}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
            
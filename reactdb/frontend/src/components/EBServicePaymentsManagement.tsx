import { Fragment, useState, useEffect, useMemo } from 'react';
import { apiService } from '../api';
import LoadingSpinner from './LoadingSpinner';
import './EBServicePaymentsManagement.css';

interface ServiceDetail {
  id: number;
  consumerNo: string;
  consumerName: string;
}

interface EBServicePayment {
  id: number;
  serviceId: number;
  billAmount: number;
  billDate: string;
  createdDate: string;
  updatedDate?: string | null;
  billedUnits?: number | null;
  serviceName?: string;
  serviceNumber?: string;
}

interface PaymentFormData {
  serviceId: number;
  billAmount: number;
  billDate: string;
  billedUnits?: number | null;
}

interface ServiceAllocationSummary {
  serviceId: number;
  lastReadingDate?: string | null;
  room?: {
    number: string;
  };
}

interface ServiceRoomInfo {
  roomNumber: string;
  lastReadingDate?: string | null;
}

const getYearMonth = (dateStr: string | undefined): string => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

export default function EBServicePaymentsManagement(): JSX.Element {
  const [payments, setPayments] = useState<EBServicePayment[]>([]);
  const [services, setServices] = useState<ServiceDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchField, setSearchField] = useState<'billAmount' | 'billDate' | 'consumerName' | 'serviceNumber'>('billDate');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showStatsGrid, setShowStatsGrid] = useState(true);
  const [serviceRoomsMap, setServiceRoomsMap] = useState<Record<number, ServiceRoomInfo[]>>({});
  const [selectedServiceRooms, setSelectedServiceRooms] = useState<{ serviceNumber: string; rooms: ServiceRoomInfo[] } | null>(null);
  const [formData, setFormData] = useState<PaymentFormData>({
    serviceId: 0,
    billAmount: 0,
    billDate: '',
    billedUnits: null
  });

  // Fetch payments and services data
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [paymentsRes, servicesRes] = await Promise.all([
          apiService.getEBServicePayments(),
          apiService.getServiceDetails()
        ]);

        // Enrich payments with service names
        const enrichedPayments = paymentsRes.data.map((payment: any) => {
          const service = servicesRes.data.find((s: any) => s.id === payment.serviceId);
          return {
            ...payment,
            serviceName: service?.consumerName || 'Unknown',
            serviceNumber: service?.consumerNo || 'N/A'
          };
        });

        setPayments(enrichedPayments);
        setServices(servicesRes.data);

        // Room mapping is used for the Service Number -> View Rooms popup.
        try {
          const allocationsRes = await apiService.getServiceAllocationsForReading();
          const allocations = allocationsRes.data as ServiceAllocationSummary[];
          const groupedRooms = allocations.reduce<Record<number, Record<string, ServiceRoomInfo>>>((acc, allocation) => {
            const roomNo = allocation.room?.number;
            if (!allocation.serviceId || !roomNo) return acc;

            if (!acc[allocation.serviceId]) {
              acc[allocation.serviceId] = {};
            }

            const existing = acc[allocation.serviceId][roomNo];
            const existingDateMs = existing?.lastReadingDate ? new Date(existing.lastReadingDate).getTime() : 0;
            const currentDateMs = allocation.lastReadingDate ? new Date(allocation.lastReadingDate).getTime() : 0;

            if (!existing || currentDateMs >= existingDateMs) {
              acc[allocation.serviceId][roomNo] = {
                roomNumber: roomNo,
                lastReadingDate: allocation.lastReadingDate || null
              };
            }

            return acc;
          }, {});

          const normalizedRoomsMap = Object.entries(groupedRooms).reduce<Record<number, ServiceRoomInfo[]>>((acc, [serviceId, roomsByNumber]) => {
            acc[Number(serviceId)] = Object.values(roomsByNumber).sort((a, b) => a.roomNumber.localeCompare(b.roomNumber));
            return acc;
          }, {});

          setServiceRoomsMap(normalizedRoomsMap);
        } catch (allocErr) {
          console.error('Failed to fetch service allocations for room popup:', allocErr);
          setServiceRoomsMap({});
        }

        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load EB service payments');
        console.error('Error fetching data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  // Filter and search payments
  const filteredPayments = useMemo(() => {
    if (!searchTerm) return payments;

    const term = searchTerm.toLowerCase();
    return payments.filter(payment => {
      switch (searchField) {
        case 'billAmount':
          return payment.billAmount.toString().includes(term);
        case 'billDate':
          return getYearMonth(payment.billDate) === searchTerm;
        case 'consumerName':
          return payment.serviceName?.toLowerCase().includes(term);
        case 'serviceNumber':
          return payment.serviceNumber?.toLowerCase().includes(term);
        default:
          return true;
      }
    });
  }, [payments, searchTerm, searchField]);

  const filteredTotals = useMemo(() => {
    return filteredPayments.reduce(
      (acc, payment) => {
        acc.billAmount += payment.billAmount || 0;
        acc.billedUnits += payment.billedUnits || 0;
        return acc;
      },
      { billAmount: 0, billedUnits: 0 }
    );
  }, [filteredPayments]);

  const groupedPayments = useMemo(() => {
    const groups = new Map<string, EBServicePayment[]>();
    filteredPayments.forEach(payment => {
      const month = getYearMonth(payment.billDate);
      const monthPayments = groups.get(month) || [];
      monthPayments.push(payment);
      groups.set(month, monthPayments);
    });

    return Array.from(groups, ([month, monthPayments]) => {
      const sortedPayments = [...monthPayments].sort((a, b) => {
        const dateA = new Date(a.billDate).getTime();
        const dateB = new Date(b.billDate).getTime();
        if (Number.isNaN(dateA)) return Number.isNaN(dateB) ? 0 : 1;
        if (Number.isNaN(dateB)) return -1;
        return dateB - dateA;
      });

      return {
        month,
        label: month
          ? new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
          : 'Date unavailable',
        payments: sortedPayments,
        totalAmount: sortedPayments.reduce((total, payment) => total + (payment.billAmount || 0), 0)
      };
    }).sort((a, b) => {
      if (!a.month) return 1;
      if (!b.month) return -1;
      return b.month.localeCompare(a.month);
    });
  }, [filteredPayments]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: ['serviceId', 'billAmount', 'billedUnits'].includes(name) ? parseFloat(value) || 0 : value
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.serviceId || !formData.billAmount || !formData.billDate) {
      setError('Service, Bill Amount, and Bill Date are required');
      return;
    }

    try {
      if (editingId) {
        await apiService.updateEBServicePayment(editingId, formData);
        setPayments(payments.map(p => {
          if (p.id === editingId) {
            const service = services.find(s => s.id === formData.serviceId);
            return {
              ...p,
              ...formData,
              serviceName: service?.consumerName || 'Unknown',
              serviceNumber: service?.consumerNo || 'N/A'
            };
          }
          return p;
        }));
      } else {
        const response = await apiService.createEBServicePayment(formData);
        const service = services.find(s => s.id === formData.serviceId);
        setPayments([...payments, {
          ...response.data,
          serviceName: service?.consumerName || 'Unknown',
          serviceNumber: service?.consumerNo || 'N/A'
        }]);
      }

      setFormData({
        serviceId: 0,
        billAmount: 0,
        billDate: '',
        billedUnits: null
      });
      setEditingId(null);
      setShowForm(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save EB service payment');
      console.error('Error saving payment:', err);
    }
  };

  const handleEdit = (payment: EBServicePayment) => {
    setFormData({
      serviceId: payment.serviceId,
      billAmount: payment.billAmount,
      billDate: payment.billDate,
      billedUnits: payment.billedUnits
    });
    setEditingId(payment.id);
    setShowForm(true);
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this payment record?')) return;

    try {
      await apiService.deleteEBServicePayment(id);
      setPayments(payments.filter(p => p.id !== id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete payment');
      console.error('Error deleting payment:', err);
    }
  };

  const handleCancel = () => {
    setFormData({
      serviceId: 0,
      billAmount: 0,
      billDate: '',
      billedUnits: null
    });
    setEditingId(null);
    setShowForm(false);
  };

  const handleViewRooms = (serviceId: number, serviceNumber: string) => {
    const rooms = serviceRoomsMap[serviceId] || [];
    setSelectedServiceRooms({
      serviceNumber,
      rooms
    });
  };

  const formatDate = (dateStr: string | undefined): string => {
    if (!dateStr) return 'N/A';
    return new Date(dateStr).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const formatCurrency = (value: number | undefined): string => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(value || 0);
  };

  // Calculate statistics
  const stats = useMemo(() => {
    const totalAmount = payments.reduce((sum, p) => sum + p.billAmount, 0);
    const avgAmount = payments.length > 0 ? totalAmount / payments.length : 0;
    const maxAmount = payments.length > 0 ? Math.max(...payments.map(p => p.billAmount)) : 0;

    return {
      totalPayments: payments.length,
      totalAmount,
      avgAmount,
      maxAmount
    };
  }, [payments]);

  if (loading) {
    return <LoadingSpinner overlay text="Loading EB service payments" />;
  }

  return (
    <div className="eb-container">
      <h2 className="section-heading">EB Payments</h2>
      {/* Header */}
      <div className="eb-header">
        <div className="eb-header-copy">
          <span className="eb-header-eyebrow">BILLING MANAGEMENT</span>
          <h3>EB Service Payments</h3>
          <p>Manage electricity bills, consumption units and payment records.</p>
        </div>
        <button 
          className="btn btn-primary eb-add-button"
          onClick={() => {
            if (showForm && !editingId) {
              handleCancel();
            } else {
              setShowForm(true);
            }
          }}
        >
          <span className="eb-button-icon" aria-hidden="true">
            {showForm && !editingId ? '×' : '+'}
          </span>
          {showForm && !editingId ? 'Cancel' : 'Add Payment'}
        </button>
      </div>

      {/* Error Message */}
      {error && (
        <div className="error-card">
          <span className="error-card-icon" aria-hidden="true">!</span>
          <div>
            <strong>Unable to save</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* Statistics Cards */}
      <div className="section-header">
        <div>
          <span className="section-header-eyebrow">OVERVIEW</span>
          <h2>Payment Summary</h2>
        </div>
        <button 
          className={`toggle-btn ${showStatsGrid ? 'expanded' : 'collapsed'}`}
          onClick={() => setShowStatsGrid(!showStatsGrid)}
          aria-expanded={showStatsGrid}
          aria-label={showStatsGrid ? 'Collapse payment summary' : 'Expand payment summary'}
        >
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="m6.5 8 3.5 3.5L13.5 8" />
          </svg>
        </button>
      </div>
      
      <div className={`collapsible-content ${showStatsGrid ? 'open' : 'closed'}`}>
        <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon stat-icon-blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></svg>
          </div>
          <div className="stat-content">
            <h3>Total Payments</h3>
            <p className="stat-value">{stats.totalPayments}</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon stat-icon-green" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5c-.8-.7-1.9-1-3.2-1-1.8 0-3.1.8-3.1 2.1 0 3.4 6.2 1.4 6.2 4.8 0 1.3-1.3 2.1-3.4 2.1-1.4 0-2.7-.4-3.6-1.2M12 5v14" /></svg>
          </div>
          <div className="stat-content">
            <h3>Total Amount</h3>
            <p className="stat-value">{formatCurrency(stats.totalAmount)}</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon stat-icon-violet" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 17l5-5 4 4 7-9M15 7h5v5" /></svg>
          </div>
          <div className="stat-content">
            <h3>Average Amount</h3>
            <p className="stat-value">{formatCurrency(stats.avgAmount)}</p>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon stat-icon-amber" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M13.5 2 5 13h6l-.5 9 8.5-12h-6l.5-8Z" /></svg>
          </div>
          <div className="stat-content">
            <h3>Max Amount</h3>
            <p className="stat-value">{formatCurrency(stats.maxAmount)}</p>
          </div>
        </div>
        </div>
      </div>

      {/* Form Card */}
      {showForm && (
        <div className="form-card">
          <h2>{editingId ? 'Edit' : 'Add New'} EB Service Payment</h2>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="serviceId">Service (Consumer) *</label>
                <select
                  id="serviceId"
                  name="serviceId"
                  value={formData.serviceId || ''}
                  onChange={handleInputChange}
                  required
                >
                  <option value="">Select a service</option>
                  {services.map(service => (
                    <option key={service.id} value={service.id}>
                      {service.consumerName} ({service.consumerNo})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="billAmount">Bill Amount (₹) *</label>
                <input
                  type="number"
                  id="billAmount"
                  name="billAmount"
                  value={formData.billAmount || ''}
                  onChange={handleInputChange}
                  placeholder="Enter bill amount"
                  step="0.01"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="billDate">Bill Date *</label>
                <input
                  type="date"
                  id="billDate"
                  name="billDate"
                  value={formData.billDate}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="billedUnits">Billed Units (Optional)</label>
                <input
                  type="number"
                  id="billedUnits"
                  name="billedUnits"
                  value={formData.billedUnits || ''}
                  onChange={handleInputChange}
                  placeholder="Enter units consumed"
                />
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn-success">
                {editingId ? 'Update' : 'Add'} Payment
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleCancel}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Search Section */}
      <div className="search-section">
        <div className="search-group">
          <div className="search-field-selector">
            <label htmlFor="searchField">Search By:</label>
            <select
              id="searchField"
              value={searchField}
              onChange={(e) => {
                setSearchField(e.target.value as 'billAmount' | 'billDate' | 'consumerName' | 'serviceNumber');
                setSearchTerm('');
              }}
              className="search-field-select"
            >
              <option value="billDate">Bill Month</option>
              <option value="billAmount">Bill Amount</option>
              <option value="consumerName">Consumer Name</option>
              <option value="serviceNumber">Service Number</option>
            </select>
          </div>
          {searchField === 'billDate' ? (
            <input
              type="month"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
              aria-label="Search by bill month"
            />
          ) : (
            <input
              type="text"
              placeholder={`Search by ${searchField}...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
          )}
        </div>
        {searchTerm && (
          <div className="search-results-info">
            Found {filteredPayments.length} result{filteredPayments.length !== 1 ? 's' : ''} | Total Bill Amount: {formatCurrency(filteredTotals.billAmount)} | Total Units: {filteredTotals.billedUnits}
          </div>
        )}
      </div>

      {/* Payments List */}
      <div className="payments-list">
        {filteredPayments.length > 0 ? (
          <div className="table-responsive">
            <table className="payments-table">
              <thead>
                <tr>
                  <th>Consumer Name</th>
                  <th>Service Number</th>
                  <th>Bill Date</th>
                  <th>Bill Amount</th>
                  <th>Billed Units</th>
                  <th>Created Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {groupedPayments.map(group => (
                  <Fragment key={group.month || 'date-unavailable'}>
                    <tr className="bill-month-group-row">
                      <td colSpan={7}>
                        <div className="bill-month-group">
                          <div className="bill-month-heading">
                            <span className="bill-month-icon" aria-hidden="true">▦</span>
                            <strong>{group.label}</strong>
                            <span className="bill-month-count">{group.payments.length} records</span>
                          </div>
                          <span className="bill-month-total">
                            Bill total <strong>{formatCurrency(group.totalAmount)}</strong>
                          </span>
                        </div>
                      </td>
                    </tr>
                    {group.payments.map(payment => {
                      const roomCount = serviceRoomsMap[payment.serviceId]?.length || 0;
                      return (
                        <tr key={payment.id}>
                          <td className="bold">{payment.serviceName}</td>
                          <td>
                            <div className="service-number-cell">
                              <span>{payment.serviceNumber || 'N/A'}</span>
                              <button
                                type="button"
                                className="view-rooms-button"
                                onClick={() => handleViewRooms(payment.serviceId, payment.serviceNumber || 'N/A')}
                                aria-label={`View ${roomCount} allocated rooms for service ${payment.serviceNumber || 'N/A'}`}
                              >
                                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                  <path d="M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6" />
                                </svg>
                                <span>View rooms</span>
                                <span className="view-rooms-count">{roomCount}</span>
                              </button>
                            </div>
                          </td>
                          <td><span className="bill-date-value">{formatDate(payment.billDate)}</span></td>
                          <td className="amount">{formatCurrency(payment.billAmount)}</td>
                          <td>{payment.billedUnits ? `${payment.billedUnits} units` : '—'}</td>
                          <td>{formatDate(payment.createdDate)}</td>
                          <td className="actions-cell">
                            <button
                              className="btn-icon edit"
                              title="Edit"
                              onClick={() => handleEdit(payment)}
                              aria-label={`Edit payment for ${payment.serviceName}`}
                            >
                              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13.5 6.5 17.5 10.5M4 20l4.2-.8L19 8.4a2.8 2.8 0 0 0-4-4L4.2 15.2 4 20Z" /></svg>
                            </button>
                            <button
                              className="btn-icon delete"
                              title="Delete"
                              onClick={() => handleDelete(payment.id)}
                              aria-label={`Delete payment for ${payment.serviceName}`}
                            >
                              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="no-results">
            <div className="no-results-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M3 6h18v12H3zM3 9l9 6 9-6" /></svg>
            </div>
            <p>No EB service payments found</p>
            <p>{searchTerm ? 'Try adjusting your search criteria' : 'Add the first payment record to get started'}</p>
          </div>
        )}
      </div>

      {selectedServiceRooms && (
        <div className="rooms-modal-overlay" onClick={() => setSelectedServiceRooms(null)} role="presentation">
          <div
            className="rooms-modal-content"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Rooms allocated to service ${selectedServiceRooms.serviceNumber}`}
          >
            <div className="rooms-modal-header">
              <div className="rooms-modal-title">
                <span>ROOM ALLOCATION</span>
                <h3>Service {selectedServiceRooms.serviceNumber}</h3>
                <p>Rooms linked to this electricity service</p>
              </div>
              <span className="rooms-modal-count">
                {selectedServiceRooms.rooms.length} {selectedServiceRooms.rooms.length === 1 ? 'room' : 'rooms'}
              </span>
              <button
                type="button"
                className="rooms-modal-close"
                onClick={() => setSelectedServiceRooms(null)}
                aria-label="Close rooms popup"
              >
                ×
              </button>
            </div>
            {selectedServiceRooms.rooms.length > 0 ? (
              <ul className="rooms-list">
                {selectedServiceRooms.rooms.map((room) => (
                  <li key={room.roomNumber}>
                    <span className="room-item-icon" aria-hidden="true">⌂</span>
                    <div className="room-item-details">
                      <div className="room-item-main">Room {room.roomNumber}</div>
                      <div className="room-item-meta">
                        <span>Last meter reading</span>
                        <strong>{room.lastReadingDate ? formatDate(room.lastReadingDate) : 'No reading yet'}</strong>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rooms-empty">
                <span className="rooms-empty-icon" aria-hidden="true">⌂</span>
                <strong>No rooms linked</strong>
                <span>No rooms are currently allocated to this service.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

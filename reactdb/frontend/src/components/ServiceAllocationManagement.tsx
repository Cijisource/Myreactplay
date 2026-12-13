import { useState, useEffect } from 'react';
import { apiService } from '../api';
import SearchableDropdown from './SearchableDropdown';
import LoadingSpinner from './LoadingSpinner';
import './ManagementStyles.css';

interface LastPayment {
  id: number;
  billAmount: number;
  billDate: string;
  billedUnits?: number;
  createdDate: string;
}

interface ServiceAllocation {
  id: number;
  serviceId: number;
  roomId: number;
  service?: {
    id: number;
    consumerNo: string;
    meterNo: number;
    load: string;
    serviceCategory: string;
    consumerName: string;
  };
  room?: {
    id: number;
    number: string;
    rent: number;
    beds: number;
  };
  lastPayment?: LastPayment | null;
  lastMonthPayment?: LastPayment | null;
}

interface Service {
  id: number;
  consumerNo: string;
  meterNo: number;
  load: string;
  serviceCategory: string;
  consumerName: string;
}

interface Room {
  id: number;
  number: string;
  rent: number;
  beds: number;
}

export default function ServiceAllocationManagement() {
  const [allocations, setAllocations] = useState<ServiceAllocation[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingAllocation, setEditingAllocation] = useState<ServiceAllocation | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterRoom, setFilterRoom] = useState<string>('');
  const [sortBy, setSortBy] = useState<'service' | 'room' | 'category'>('service');

  const [formData, setFormData] = useState({
    serviceId: 0,
    roomId: 0
  });

  // Fetch data
  const fetchAllocations = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await apiService.getServiceAllocationsWithPayments();
      setAllocations(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch allocations');
    } finally {
      setLoading(false);
    }
  };

  const fetchServices = async () => {
    try {
      const response = await apiService.getServiceDetails();
      setServices(response.data);
    } catch (err) {
      console.error('Failed to fetch services:', err);
    }
  };

  const fetchRooms = async () => {
    try {
      const response = await apiService.getRooms();
      setRooms(response.data);
    } catch (err) {
      console.error('Failed to fetch rooms:', err);
    }
  };

  useEffect(() => {
    fetchAllocations();
    fetchServices();
    fetchRooms();
  }, []);

  // Handle form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      const dataToSubmit = {
        serviceId: parseInt(formData.serviceId.toString()),
        roomId: parseInt(formData.roomId.toString())
      };

      if (editingAllocation) {
        await apiService.updateServiceAllocation(editingAllocation.id, dataToSubmit);
        setSuccessMessage('Service allocation updated successfully!');
      } else {
        await apiService.createServiceAllocation(dataToSubmit);
        setSuccessMessage('Service allocation created successfully!');
      }

      setShowForm(false);
      setEditingAllocation(null);
      setFormData({ serviceId: 0, roomId: 0 });
      fetchAllocations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save allocation');
    } finally {
      setLoading(false);
    }
  };

  // Delete allocation
  const handleDelete = async (id: number) => {
    try {
      setLoading(true);
      await apiService.deleteServiceAllocation(id);
      setSuccessMessage('Service allocation deleted successfully!');
      setShowDeleteConfirm(null);
      fetchAllocations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete allocation');
    } finally {
      setLoading(false);
    }
  };

  // Edit allocation
  const handleEdit = (allocation: ServiceAllocation) => {
    setEditingAllocation(allocation);
    setFormData({
      serviceId: allocation.serviceId,
      roomId: allocation.roomId
    });
    setShowForm(true);
  };

  // Get unique categories and rooms for filter dropdowns
  const uniqueCategories = Array.from(new Set(services.map(s => s.serviceCategory))).sort();
  const uniqueRooms = (Array.from(new Set(allocations.map(a => a.room?.number))).filter(Boolean) as (string | number)[]).sort();

  const filteredAllocations = allocations.filter(a => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const consumerNo = a.service?.consumerNo?.toLowerCase() || '';
    const consumerName = a.service?.consumerName?.toLowerCase() || '';
    const serviceCategory = a.service?.serviceCategory?.toLowerCase() || '';
    const roomNumber = a.room?.number?.toLowerCase() || '';
    const meterNo = a.service?.meterNo?.toString().toLowerCase() || '';

    const searchMatch = !normalizedQuery ||
      consumerNo.includes(normalizedQuery) ||
      consumerName.includes(normalizedQuery) ||
      serviceCategory.includes(normalizedQuery) ||
      roomNumber.includes(normalizedQuery) ||
      meterNo.includes(normalizedQuery);
    
    // Category filter
    const categoryMatch = !filterCategory || a.service?.serviceCategory === filterCategory;
    
    // Room filter
    const roomMatch = !filterRoom || a.room?.number === filterRoom;
    
    return searchMatch && categoryMatch && roomMatch;
  }).sort((a, b) => {
    switch (sortBy) {
      case 'service':
        return (a.service?.consumerName || '').localeCompare(b.service?.consumerName || '');
      case 'room':
        return (a.room?.number || '').localeCompare(b.room?.number || '');
      case 'category':
        return (a.service?.serviceCategory || '').localeCompare(b.service?.serviceCategory || '');
      default:
        return 0;
    }
  });

  // Group allocations by consumer number
  const groupedByConsumer = filteredAllocations.reduce((groups: { [key: string]: { allocations: typeof filteredAllocations; consumerName?: string; serviceCategory?: string; load?: string; lastPayment?: LastPayment | null; lastMonthPayment?: LastPayment | null } }, allocation) => {
    const consumerNo = allocation.service?.consumerNo || 'Unassigned';
    if (!groups[consumerNo]) {
      groups[consumerNo] = {
        allocations: [],
        consumerName: allocation.service?.consumerName,
        serviceCategory: allocation.service?.serviceCategory,
        load: allocation.service?.load,
        lastPayment: allocation.lastPayment || null,
        lastMonthPayment: allocation.lastMonthPayment || allocation.lastPayment || null
      };
    }
    groups[consumerNo].allocations.push(allocation);
    return groups;
  }, {});

  const sortedConsumers = Object.keys(groupedByConsumer).sort();

  return (
    <div className="management-container">
      <h2 className="section-heading">Service Allocation</h2>
      {error && <div className="error-message">{error}</div>}
      {successMessage && <div className="success-message">{successMessage}</div>}

      <div className="allocation-header">
        <div className="allocation-header-copy">
          <span className="allocation-header-eyebrow">ROOM ASSIGNMENTS</span>
          <h3>Service Allocations</h3>
          <p>Link EB service connections with rooms and track the latest billing status.</p>
        </div>
        <div className="allocation-header-summary" aria-label="Allocation summary">
          <span><strong>{allocations.length}</strong> Allocations</span>
          <span><strong>{sortedConsumers.length}</strong> Services</span>
        </div>
      </div>

      <div className="toolbar">
        <input
          type="text"
          placeholder="Search by consumer, room, category..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="search-input"
        />
        <SearchableDropdown
          value={filterCategory || null}
          onChange={(option) => setFilterCategory(option.id.toString())}
          options={[
            { id: '', label: 'All Categories' },
            ...uniqueCategories.map(cat => ({ id: cat, label: cat }))
          ]}
          placeholder="Filter by category..."
        />
        <SearchableDropdown
          value={filterRoom || null}
          onChange={(option) => setFilterRoom(option.id.toString())}
          options={[
            { id: '', label: 'All Rooms' },
            ...uniqueRooms.map(room => ({ id: room, label: `Room ${room}` }))
          ]}
          placeholder="Filter by room..."
        />
        <SearchableDropdown
          value={sortBy}
          onChange={(option) => setSortBy(option.id as any)}
          options={[
            { id: 'service', label: 'Sort by Service' },
            { id: 'room', label: 'Sort by Room' },
            { id: 'category', label: 'Sort by Category' }
          ]}
          placeholder="Sort by..."
        />
        {(filterCategory || filterRoom || searchQuery) && (
          <button
            className="btn btn-sm btn-secondary"
            onClick={() => {
              setFilterCategory('');
              setFilterRoom('');
              setSearchQuery('');
            }}
            title="Clear all filters"
          >
            Clear Filters
          </button>
        )}
        <button
          className="btn btn-primary"
          onClick={() => {
            setEditingAllocation(null);
            setFormData({ serviceId: 0, roomId: 0 });
            setShowForm(true);
          }}
        >
          + Add Allocation
        </button>
      </div>

      {showForm && (
        <div className="form-container">
          <h3>{editingAllocation ? 'Edit Service Allocation' : 'Add New Service Allocation'}</h3>
          <form onSubmit={handleSubmit}>
            <SearchableDropdown
              value={formData.serviceId || null}
              onChange={(option) => setFormData({ ...formData, serviceId: option.id as number })}
              options={services.map((service) => ({
                id: service.id,
                label: `${service.consumerName} - ${service.serviceCategory} (Meter: ${service.meterNo})`
              }))}
              placeholder="Select Service"
            />
            <SearchableDropdown
              value={formData.roomId || null}
              onChange={(option) => setFormData({ ...formData, roomId: option.id as number })}
              options={rooms.map((room) => ({
                id: room.id,
                label: `Room ${room.number} (Rent: $${room.rent}, Beds: ${room.beds})`
              }))}
              placeholder="Select Room"
            />
            <div className="form-buttons">
              <button type="submit" className="btn btn-success" disabled={loading}>
                {loading ? 'Saving...' : 'Save Allocation'}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="filter-info allocation-results-bar" aria-live="polite">
        <span>
          Showing <strong>{filteredAllocations.length}</strong> of {allocations.length} allocations
        </span>
        <span className="allocation-results-context">
          {filterCategory || filterRoom || searchQuery ? 'Filtered results' : 'All service allocations'}
        </span>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : filteredAllocations.length === 0 ? (
        <div className="no-results-message">
          <p>No service allocations found for the selected filters.</p>
        </div>
      ) : (
        <div>
          {sortedConsumers.map((consumerNo) => {
            const consumerGroup = groupedByConsumer[consumerNo];
            const billingRecord = consumerGroup.lastMonthPayment || consumerGroup.lastPayment;

            return (
              <div key={consumerNo} className="consumer-section">
                <div className="consumer-header">
                  <div>
                  <div className="consumer-identity">
                    <span className="consumer-service-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none">
                        <path d="M13.5 2 5 13h6l-.5 9 8.5-12h-6l.5-8Z" />
                      </svg>
                    </span>
                    <div className="consumer-title-block">
                      <h3 className="consumer-title">
                        {consumerGroup.consumerName || 'Unknown Service'}
                      </h3>
                      <span className="consumer-service-caption">Electricity service</span>
                    </div>
                  </div>
                    <p className="consumer-meta">
                    <span className="consumer-no">
                      <span>Consumer number</span>
                      <strong>{consumerNo}</strong>
                    </span>
                      {billingRecord && (
                        <>
                          <span className="consumer-payment-date">
                          <span>Last bill</span>
                          <strong>{new Date(billingRecord.billDate).toLocaleDateString()}</strong>
                          </span>
                          <span className="consumer-bill-amount">
                          <span>Bill amount</span>
                          <strong>₹{parseFloat(billingRecord.billAmount?.toString() || '0').toFixed(2)}</strong>
                          </span>
                          {billingRecord.billedUnits !== undefined && billingRecord.billedUnits !== null && (
                            <span className="consumer-billed-units">
                            <span>Billed units</span>
                            <strong>{billingRecord.billedUnits} units</strong>
                            </span>
                          )}
                        </>
                      )}
                      {consumerGroup.serviceCategory && (
                      <span className="consumer-category">
                        <span>Category</span>
                        <strong>{consumerGroup.serviceCategory}</strong>
                      </span>
                      )}
                      {consumerGroup.load && (
                      <span className="consumer-load">
                        <span>Load</span>
                        <strong>{consumerGroup.load}</strong>
                      </span>
                      )}
                    </p>
                  </div>
                <span className="consumer-count">
                  <strong>{consumerGroup.allocations.length}</strong>
                  <span>{consumerGroup.allocations.length === 1 ? 'room' : 'rooms'}</span>
                </span>
                </div>
                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                      <th scope="col">Service</th>
                      <th scope="col">Category</th>
                      <th scope="col">Room</th>
                      <th scope="col">Meter No</th>
                      <th scope="col">Billed Units</th>
                      <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consumerGroup.allocations.map((allocation) => (
                        <tr key={allocation.id}>
                        <td><span className="allocation-service-value">{allocation.service?.consumerName || 'N/A'}</span></td>
                        <td><span className="allocation-category-value">{allocation.service?.serviceCategory || 'N/A'}</span></td>
                        <td>
                          <span className="allocation-room-value">
                            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path d="M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6" />
                            </svg>
                            Room {allocation.room?.number || 'N/A'}
                          </span>
                        </td>
                        <td><span className="allocation-meter-value">{allocation.service?.meterNo || 'N/A'}</span></td>
                          <td>
                            {(allocation.lastMonthPayment?.billedUnits ?? allocation.lastPayment?.billedUnits) !== undefined &&
                              (allocation.lastMonthPayment?.billedUnits ?? allocation.lastPayment?.billedUnits) !== null ? (
                              <span className="billed-units">
                                {(allocation.lastMonthPayment?.billedUnits ?? allocation.lastPayment?.billedUnits)} units
                              </span>
                            ) : (
                              <span className="no-payment">-</span>
                            )}
                          </td>
                          <td className="actions">
                            <button className="allocation-action edit" title="Edit allocation" onClick={() => handleEdit(allocation)}>
                              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13.5 6.5 17.5 10.5M4 20l4.2-.8L19 8.4a2.8 2.8 0 0 0-4-4L4.2 15.2 4 20Z" /></svg>
                              <span>Edit</span>
                            </button>
                            <button
                              className="allocation-action delete"
                              title="Delete allocation"
                              onClick={() => setShowDeleteConfirm(allocation.id)}
                            >
                              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></svg>
                              <span>Delete</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showDeleteConfirm && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Confirm Delete</h3>
            <p>Are you sure you want to delete this service allocation?</p>
            <div className="modal-buttons">
              <button
                className="btn btn-danger"
                onClick={() => handleDelete(showDeleteConfirm)}
              >
                Delete
              </button>
              <button className="btn btn-secondary" onClick={() => setShowDeleteConfirm(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

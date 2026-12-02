import { useEffect, useMemo, useState } from 'react';
import { getOccupancyLinks, getRooms } from '../api';
import LoadingSpinner from './LoadingSpinner';
import './RoomRegister.css';

interface Room {
  id: number;
  roomNumber?: string;
  number?: string;
  roomRent: number;
}

interface Occupancy {
  roomId: number;
  tenantName: string;
  tenantPhone: string;
  rentFixed: number;
  isActive: boolean;
}

interface RoomRegisterEntry {
  id: number;
  roomNumber: string;
  roomRent: number;
  occupancy?: Occupancy;
}

export default function RoomRegister(): JSX.Element {
  const [rooms, setRooms] = useState<RoomRegisterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [occupancyFilter, setOccupancyFilter] = useState<'all' | 'occupied' | 'vacant'>('all');

  useEffect(() => {
    let isMounted = true;

    const fetchRoomRegister = async () => {
      try {
        setLoading(true);
        setError(null);
        const [roomData, occupancyData] = await Promise.all([
          getRooms(),
          getOccupancyLinks(),
        ]);

        if (!Array.isArray(roomData) || !Array.isArray(occupancyData)) {
          throw new Error('Room register data is unavailable.');
        }

        const entries: RoomRegisterEntry[] = (roomData as Room[])
          .map(room => {
            const occupancy = (occupancyData as Occupancy[]).find(
              item => item.isActive && Number(item.roomId) === Number(room.id),
            );

            return {
              id: room.id,
              roomNumber: String(room.roomNumber || room.number || ''),
              roomRent: Number(room.roomRent) || 0,
              occupancy,
            };
          })
          .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }));

        if (isMounted) {
          setRooms(entries);
        }
      } catch (fetchError) {
        console.error('Error fetching room register:', fetchError);
        if (isMounted) {
          setError(fetchError instanceof Error ? fetchError.message : 'Failed to load room register.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void fetchRoomRegister();
    return () => {
      isMounted = false;
    };
  }, []);

  const formatRent = (rent: number) =>
    `₹${rent.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const occupiedRooms = rooms.filter(room => Boolean(room.occupancy)).length;
  const vacantRooms = rooms.length - occupiedRooms;
  const filteredRooms = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return rooms.filter(room => {
      const matchesSearch = !query
        || room.roomNumber.toLowerCase().includes(query)
        || room.occupancy?.tenantName.toLowerCase().includes(query)
        || room.occupancy?.tenantPhone.toLowerCase().includes(query);
      const isOccupied = Boolean(room.occupancy);
      const matchesOccupancy = occupancyFilter === 'all'
        || (occupancyFilter === 'occupied' && isOccupied)
        || (occupancyFilter === 'vacant' && !isOccupied);
      return matchesSearch && matchesOccupancy;
    });
  }, [rooms, searchTerm, occupancyFilter]);

  return (
    <section className="room-register-container" aria-labelledby="room-register-title">
      <header className="room-register-header">
        <div className="room-register-header-copy">
          <span className="room-register-eyebrow">PROPERTY OVERVIEW</span>
          <h1 id="room-register-title">Room Register</h1>
          <p>View room occupancy, tenant details and agreed monthly rent.</p>
        </div>
        <span className="room-register-count">
          <strong>{rooms.length}</strong>
          <span>Total rooms</span>
        </span>
      </header>

      {loading ? (
        <LoadingSpinner text="Loading room register" />
      ) : error ? (
        <div className="room-register-error" role="alert">{error}</div>
      ) : rooms.length === 0 ? (
        <p className="room-register-empty">No rooms found.</p>
      ) : (
        <>
          <div className="room-register-stats" aria-label="Room occupancy summary">
            <div className="room-register-stat-card">
              <span className="room-register-stat-icon total" aria-hidden="true">⌂</span>
              <div><span>Total rooms</span><strong>{rooms.length}</strong></div>
            </div>
            <div className="room-register-stat-card">
              <span className="room-register-stat-icon occupied" aria-hidden="true">✓</span>
              <div><span>Occupied</span><strong>{occupiedRooms}</strong></div>
            </div>
            <div className="room-register-stat-card">
              <span className="room-register-stat-icon vacant" aria-hidden="true">○</span>
              <div><span>Vacant</span><strong>{vacantRooms}</strong></div>
            </div>
          </div>

          <div className="room-register-toolbar">
            <label className="room-register-search">
              <span className="room-register-search-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="6" /><path d="m16 16 4 4" /></svg>
              </span>
              <span className="sr-only">Search rooms or tenants</span>
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search room, tenant or phone..."
              />
            </label>
            <label className="room-register-status-filter">
              <span>Occupancy</span>
              <select
                value={occupancyFilter}
                onChange={(event) => setOccupancyFilter(event.target.value as 'all' | 'occupied' | 'vacant')}
              >
                <option value="all">All rooms</option>
                <option value="occupied">Occupied</option>
                <option value="vacant">Vacant</option>
              </select>
            </label>
            <span className="room-register-results">
              Showing <strong>{filteredRooms.length}</strong> of {rooms.length} rooms
            </span>
          </div>

          {filteredRooms.length > 0 ? (
            <div className="room-register-table-wrap">
              <table className="room-register-table">
                <thead>
                  <tr>
                    <th scope="col">Room</th>
                    <th scope="col">Occupancy</th>
                    <th scope="col">Tenant</th>
                    <th scope="col">Monthly Rent</th>
                    <th scope="col">Phone Number</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRooms.map(room => (
                    <tr key={room.id}>
                      <td className="room-register-room-number">
                        <span className="room-register-room-icon" aria-hidden="true">⌂</span>
                        {room.roomNumber || '—'}
                      </td>
                      <td>
                        <span className={`room-register-status ${room.occupancy ? 'occupied' : 'vacant'}`}>
                          <span aria-hidden="true" />
                          {room.occupancy ? 'Occupied' : 'Vacant'}
                        </span>
                      </td>
                      <td className={room.occupancy ? 'room-register-tenant' : 'room-register-vacant'}>
                        {room.occupancy?.tenantName || 'Available'}
                      </td>
                      <td className="room-register-rent">
                        {formatRent(Number(room.occupancy?.rentFixed ?? room.roomRent) || 0)}
                      </td>
                      <td className="room-register-phone">{room.occupancy?.tenantPhone || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="room-register-empty">No rooms match your search or occupancy filter.</p>
          )}
        </>
      )}
    </section>
  );
}

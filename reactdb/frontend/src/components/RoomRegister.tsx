import { useEffect, useMemo, useState } from 'react';
import { getFileUrl, getOccupancyLinks, getRooms } from '../api';
import LoadingSpinner from './LoadingSpinner';
import TenantPhotoGalleryModal from './TenantPhotoGalleryModal';
import type { TenantWithOccupancy } from './TenantManagement';
import './RoomRegister.css';

interface Room {
  id: number;
  roomNumber?: string;
  number?: string;
  roomRent: number;
}

interface Occupancy {
  tenantName: string;
  tenantPhone: string;
  tenantAddress?: string;
  tenantCity?: string;
  tenantPhoto?: string;
  azurePhotoUrl?: string;
  photo2Url?: string | null;
  photo3Url?: string | null;
  photo4Url?: string | null;
  photo5Url?: string | null;
  photo6Url?: string | null;
  photo7Url?: string | null;
  photo8Url?: string | null;
  photo9Url?: string | null;
  photo10Url?: string | null;
  proof1Url?: string | null;
  proof2Url?: string | null;
  proof3Url?: string | null;
  proof4Url?: string | null;
  proof5Url?: string | null;
  proof6Url?: string | null;
  proof7Url?: string | null;
  proof8Url?: string | null;
  proof9Url?: string | null;
  proof10Url?: string | null;
  rentFixed: number;
  advanceCollected?: number;
  isActive: boolean;
  tenantId: number;
  occupancyId: number;
  roomNumber: string;
  roomId: number;
  checkInDate: string;
  checkOutDate: string | null;
  currentPendingPayment?: number;
  currentRentReceived?: number;
  lastPaymentDate?: string;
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
  const [galleryTenant, setGalleryTenant] = useState<TenantWithOccupancy | null>(null);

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

  const getWhatsAppUrl = (phone: string): string | null => {
    const digits = phone.replace(/\D/g, '');
    const whatsappPhone = digits.length === 10
      ? `91${digits}`
      : digits.length === 11 && digits.startsWith('0')
        ? `91${digits.slice(1)}`
        : digits.length === 12 && digits.startsWith('91')
          ? digits
          : null;
    return whatsappPhone ? `https://wa.me/${whatsappPhone}` : null;
  };

  const openTenantGallery = (occupancy: Occupancy) => {
    const photoUrl = occupancy.azurePhotoUrl || occupancy.tenantPhoto || null;
    setGalleryTenant({
      id: occupancy.tenantId,
      name: occupancy.tenantName,
      phone: occupancy.tenantPhone,
      address: occupancy.tenantAddress || '',
      city: occupancy.tenantCity || '',
      photoUrl,
      photo2Url: occupancy.photo2Url || null,
      photo3Url: occupancy.photo3Url || null,
      photo4Url: occupancy.photo4Url || null,
      photo5Url: occupancy.photo5Url || null,
      photo6Url: occupancy.photo6Url || null,
      photo7Url: occupancy.photo7Url || null,
      photo8Url: occupancy.photo8Url || null,
      photo9Url: occupancy.photo9Url || null,
      photo10Url: occupancy.photo10Url || null,
      proof1Url: occupancy.proof1Url || null,
      proof2Url: occupancy.proof2Url || null,
      proof3Url: occupancy.proof3Url || null,
      proof4Url: occupancy.proof4Url || null,
      proof5Url: occupancy.proof5Url || null,
      proof6Url: occupancy.proof6Url || null,
      proof7Url: occupancy.proof7Url || null,
      proof8Url: occupancy.proof8Url || null,
      proof9Url: occupancy.proof9Url || null,
      proof10Url: occupancy.proof10Url || null,
      occupancyId: occupancy.occupancyId,
      roomNumber: occupancy.roomNumber,
      roomId: occupancy.roomId,
      checkInDate: occupancy.checkInDate,
      checkOutDate: occupancy.checkOutDate,
      rentFixed: occupancy.rentFixed,
      currentPendingPayment: occupancy.currentPendingPayment,
      currentRentReceived: occupancy.currentRentReceived,
      lastPaymentDate: occupancy.lastPaymentDate,
      isCurrentlyOccupied: occupancy.isActive,
    });
  };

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
                    <th scope="col">Photo</th>
                    <th scope="col">Tenant</th>
                    <th scope="col">Monthly Rent</th>
                    <th scope="col">Advance Paid</th>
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
                      <td>
                        {room.occupancy ? (
                          <button
                            type="button"
                            className="room-register-photo-button"
                            onClick={() => {
                              if (room.occupancy) openTenantGallery(room.occupancy);
                            }}
                            aria-label={`View ${room.occupancy.tenantName}'s photo and attached proofs`}
                            title={`View ${room.occupancy.tenantName}'s photo and attached proofs`}
                          >
                            {room.occupancy.azurePhotoUrl || room.occupancy.tenantPhoto ? (
                              <img
                                className="room-register-photo-stamp"
                                src={getFileUrl(room.occupancy.azurePhotoUrl || room.occupancy.tenantPhoto || '')}
                                alt=""
                                loading="lazy"
                              />
                            ) : (
                              <span className="room-register-photo-placeholder" aria-hidden="true">
                                {room.occupancy.tenantName.charAt(0).toUpperCase() || 'T'}
                              </span>
                            )}
                          </button>
                        ) : (
                          <span className="room-register-no-photo" aria-label="No tenant photo">—</span>
                        )}
                      </td>
                      <td className={room.occupancy ? 'room-register-tenant' : 'room-register-vacant'}>
                        {room.occupancy?.tenantName || 'Available'}
                      </td>
                      <td className="room-register-rent">
                        {formatRent(Number(room.occupancy?.rentFixed ?? room.roomRent) || 0)}
                      </td>
                      <td className="room-register-rent">
                        {formatRent(Number(room.occupancy?.advanceCollected) || 0)}
                      </td>
                      <td className="room-register-phone">
                        {room.occupancy?.tenantPhone ? (
                          <span className="room-register-contact">
                            <span>{room.occupancy.tenantPhone}</span>
                            <a
                              className="room-register-contact-link call"
                              href={`tel:${room.occupancy.tenantPhone.replace(/[^\d+]/g, '')}`}
                              aria-label={`Call ${room.occupancy.tenantName}`}
                              title={`Call ${room.occupancy.tenantName}`}
                            >
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M7 3h3l1.5 4-2 1.5a15 15 0 0 0 6 6L17 12l4 1.5v3c0 1.1-.9 2-2 2C10.7 18.5 5.5 13.3 5.5 7a2 2 0 0 1 1.5-2Z" />
                              </svg>
                            </a>
                            {getWhatsAppUrl(room.occupancy.tenantPhone) && (
                              <a
                                className="room-register-contact-link whatsapp"
                                href={getWhatsAppUrl(room.occupancy.tenantPhone) || undefined}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Message ${room.occupancy.tenantName} on WhatsApp`}
                                title={`Message ${room.occupancy.tenantName} on WhatsApp`}
                              >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path d="M20 11.6a8 8 0 0 1-11.8 7l-4.2 1.1 1.1-4.1A8 8 0 1 1 20 11.6Z" />
                                  <path d="M9 8.2c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.7c.1.2.1.4 0 .5l-.5.6c-.2.2-.2.4-.1.6.4.7 1 1.3 1.7 1.7.2.1.4.1.6-.1l.6-.5c.2-.1.3-.1.5 0l1.7.8c.2.1.3.2.3.4 0 .2-.1.9-.5 1.2-.4.4-1 .6-1.6.5-1-.1-2.2-.7-3.5-1.9-1.1-1-1.9-2.3-2.1-3.3-.1-.7.1-1.3.5-1.7Z" />
                                </svg>
                              </a>
                            )}
                          </span>
                        ) : '—'}
                      </td>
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
      {galleryTenant && (
        <TenantPhotoGalleryModal
          tenant={galleryTenant}
          onClose={() => setGalleryTenant(null)}
          initialPhotoIndex={0}
          initialProofIndex={null}
          initialTab="photos"
        />
      )}
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiService } from '../api';
import { useAuth } from './AuthContext';
import './NotificationCenter.css';

type NotificationPage = 'rental-collection' | 'occupancy' | 'guest-checkin' | 'chat';

interface NotificationCenterProps {
  onNavigate: (page: NotificationPage) => void;
}

interface PaymentRecord {
  occupancyId: number;
  tenantName: string;
  roomNumber: string;
  rentBalance: number;
  reviewComment?: string | null;
  reviewVerifiedOn?: string | null;
  paymentCreatedDate?: string | null;
  paymentUpdatedDate?: string | null;
}

interface OccupancyRecord {
  occupancyId: number;
  tenantName: string;
  roomNumber: string;
  checkInDate: string;
  createdDate?: string | null;
  updatedDate?: string | null;
}

interface GuestCheckinRecord {
  id: number;
  guestName: string;
  visitingRoomNo?: string | null;
  checkInTime: string;
  createdDate?: string | null;
  updatedDate?: string | null;
}

interface ChatMessageRecord {
  id: number;
  userId: number;
  username: string;
  message: string | null;
  createdAt: string;
}

interface ActivityItem {
  id: string;
  kind: 'booking' | 'comment' | 'checkin' | 'update' | 'chat';
  title: string;
  detail: string;
  date: string;
  month: string;
  page: NotificationPage;
}

const POLL_INTERVAL_MS = 60_000;
const MAX_ACTIVITY_ITEMS = 80;
const INDIA_TIME_ZONE = 'Asia/Kolkata';

const parseActivityDate = (value: string | null | undefined): Date | null => {
  if (!value) return null;

  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  const isDateTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value);
  const normalizedValue = dateOnly
    ? `${value}T00:00:00+05:30`
    : isDateTime
      ? `${value.replace(' ', 'T')}${hasTimezone ? '' : 'Z'}`
      : value;
  const parsed = new Date(normalizedValue);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const getIndiaMonthKey = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: INDIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${year}-${month}`;
};

const getMonthKey = (value: string | null | undefined): string | null => {
  const parsed = parseActivityDate(value);
  if (!parsed) return null;
  return getIndiaMonthKey(parsed);
};

const getMonthBounds = (date: Date) => {
  const monthKey = getIndiaMonthKey(date);
  const [year, month] = monthKey.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    monthKey,
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
  };
};

const toTimestamp = (value: string | null | undefined): number | null => {
  return parseActivityDate(value)?.getTime() ?? null;
};

const formatDate = (value: string): string => {
  const date = parseActivityDate(value);
  return date?.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: INDIA_TIME_ZONE,
    timeZoneName: 'short',
  }) ?? '';
};

const readSeenIds = (storageKey: string): string[] => {
  try {
    const stored = window.localStorage.getItem(storageKey);
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

const saveSeenIds = (storageKey: string, ids: string[]): void => {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // Keep the notification center usable when browser storage is unavailable.
  }
};

export default function NotificationCenter({ onNavigate }: NotificationCenterProps) {
  const { user } = useAuth();
  const centerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [pendingTenants, setPendingTenants] = useState<PaymentRecord[]>([]);
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const userRoles = useMemo(
    () => user?.roles.split(',').map((role) => role.trim().toLowerCase()) ?? [],
    [user?.roles]
  );
  const canViewRentAndBookings = userRoles.some((role) =>
    ['admin', 'manager', 'accountant', 'property_manager'].includes(role)
  );
  const canViewGuestCheckins = userRoles.some((role) =>
    ['admin', 'manager', 'maintenance', 'property_manager'].includes(role)
  );
  const storageKey = `notification-center:${user?.id ?? 'user'}`;

  const loadNotifications = useCallback(async () => {
    const now = new Date();
    const { monthKey, startDate, endDate } = getMonthBounds(now);
    const nextPending: PaymentRecord[] = [];
    const nextActivity: ActivityItem[] = [];
    const errors: string[] = [];

    const addActivity = (item: ActivityItem) => {
      if (item.month === monthKey) nextActivity.push(item);
    };

    const requests: Promise<void>[] = [];

    if (canViewRentAndBookings) {
      requests.push((async () => {
        try {
          const response = await apiService.getPaymentsByMonth(monthKey);
          const records = Array.isArray(response.data) ? response.data as PaymentRecord[] : [];

          records.forEach((record) => {
            if (Number(record.rentBalance) > 0) nextPending.push(record);
            const comment = record.reviewComment?.trim();
            const commentDate = record.reviewVerifiedOn;
            if (comment && commentDate && getMonthKey(commentDate) === monthKey) {
              addActivity({
                id: `comment:${record.occupancyId}:${commentDate}`,
                kind: 'comment',
                title: 'New rent review comment',
                detail: `${record.tenantName} · Room ${record.roomNumber}: ${comment}`,
                date: commentDate,
                month: monthKey,
                page: 'rental-collection',
              });
            }

            const createdAt = toTimestamp(record.paymentCreatedDate);
            const updatedAt = toTimestamp(record.paymentUpdatedDate);
            if (
              createdAt !== null &&
              updatedAt !== null &&
              updatedAt > createdAt + 1000 &&
              getMonthKey(record.paymentUpdatedDate) === monthKey
            ) {
              addActivity({
                id: `payment-update:${record.occupancyId}:${record.paymentUpdatedDate}`,
                kind: 'update',
                title: 'Rent payment updated',
                detail: `${record.tenantName} · Room ${record.roomNumber}`,
                date: record.paymentUpdatedDate!,
                month: monthKey,
                page: 'rental-collection',
              });
            }
          });
        } catch {
          errors.push('rent payments');
        }
      })());

      requests.push((async () => {
        try {
          const response = await apiService.getOccupancyLinks();
          const records = Array.isArray(response.data) ? response.data as OccupancyRecord[] : [];

          records.forEach((record) => {
            const createdDate = record.createdDate || record.checkInDate;
            if (getMonthKey(createdDate) === monthKey) {
              addActivity({
                id: `booking:${record.occupancyId}`,
                kind: 'booking',
                title: 'New booking added',
                detail: `${record.tenantName} · Room ${record.roomNumber}`,
                date: createdDate,
                month: monthKey,
                page: 'occupancy',
              });
            }

            const createdAt = toTimestamp(record.createdDate);
            const updatedAt = toTimestamp(record.updatedDate);
            if (
              updatedAt !== null &&
              getMonthKey(record.updatedDate) === monthKey &&
              (createdAt === null || updatedAt > createdAt + 1000)
            ) {
              addActivity({
                id: `occupancy-update:${record.occupancyId}:${record.updatedDate}`,
                kind: 'update',
                title: 'Booking updated',
                detail: `${record.tenantName} · Room ${record.roomNumber}`,
                date: record.updatedDate!,
                month: monthKey,
                page: 'occupancy',
              });
            }
          });
        } catch {
          errors.push('bookings');
        }
      })());
    }

    if (canViewGuestCheckins) {
      requests.push((async () => {
        try {
          const response = await apiService.getConsolidatedGuestCheckins(startDate, endDate, 0, 50);
          const entries: GuestCheckinRecord[] = Array.isArray(response.data?.entries)
            ? response.data.entries
            : [];

          entries.forEach((guest) => {
            const createdDate = guest.createdDate || guest.checkInTime;
            if (getMonthKey(createdDate) === monthKey) {
              addActivity({
                id: `guest-checkin:${guest.id}`,
                kind: 'checkin',
                title: 'New guest check-in',
                detail: `${guest.guestName}${guest.visitingRoomNo ? ` · Room ${guest.visitingRoomNo}` : ''}`,
                date: createdDate,
                month: monthKey,
                page: 'guest-checkin',
              });
            }

            const createdAt = toTimestamp(guest.createdDate);
            const updatedAt = toTimestamp(guest.updatedDate);
            if (
              createdAt !== null &&
              updatedAt !== null &&
              updatedAt > createdAt + 1000 &&
              getMonthKey(guest.updatedDate) === monthKey
            ) {
              addActivity({
                id: `guest-update:${guest.id}:${guest.updatedDate}`,
                kind: 'update',
                title: 'Guest check-in updated',
                detail: `${guest.guestName}${guest.visitingRoomNo ? ` · Room ${guest.visitingRoomNo}` : ''}`,
                date: guest.updatedDate!,
                month: monthKey,
                page: 'guest-checkin',
              });
            }
          });
        } catch {
          errors.push('guest check-ins');
        }
      })());
    }

    requests.push((async () => {
      try {
        const response = await apiService.getChatMessages();
        const messages = Array.isArray(response.data?.messages)
          ? response.data.messages as ChatMessageRecord[]
          : [];

        messages.forEach((message) => {
          if (message.userId === user?.id || getMonthKey(message.createdAt) !== monthKey) return;
          addActivity({
            id: `chat:${message.id}`,
            kind: 'chat',
            title: 'New team comment',
            detail: `${message.username}: ${message.message?.trim() || 'Shared an attachment'}`,
            date: message.createdAt,
            month: monthKey,
            page: 'chat',
          });
        });
      } catch {
        errors.push('team comments');
      }
    })());

    await Promise.all(requests);
    const seenStorageKey = `${storageKey}:${monthKey}:seen`;
    const currentSeenIds = readSeenIds(seenStorageKey);

    setPendingTenants(nextPending.sort((a, b) => Number(b.rentBalance) - Number(a.rentBalance)));
    setActivityItems((currentItems) => {
      const merged = new Map<string, ActivityItem>();
      currentItems.filter((item) => item.month === monthKey).forEach((item) => merged.set(item.id, item));
      nextActivity.forEach((item) => merged.set(item.id, item));
      return Array.from(merged.values())
        .sort((a, b) => (toTimestamp(b.date) ?? 0) - (toTimestamp(a.date) ?? 0))
        .slice(0, MAX_ACTIVITY_ITEMS);
    });
    setSeenIds(currentSeenIds);
    setLoadError(errors.length ? `Could not load ${errors.join(', ')}.` : null);
    setIsLoading(false);
  }, [canViewGuestCheckins, canViewRentAndBookings, storageKey, user?.id]);

  useEffect(() => {
    setIsLoading(true);
    void loadNotifications();
    const timer = window.setInterval(() => void loadNotifications(), POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!centerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const unreadCount = activityItems.filter((item) => !seenIds.includes(item.id)).length;
  const attentionCount = unreadCount + pendingTenants.length;

  const markRead = (itemId: string) => {
    const nextSeenIds = Array.from(new Set([...seenIds, itemId]));
    setSeenIds(nextSeenIds);
    const monthKey = getMonthBounds(new Date()).monthKey;
    saveSeenIds(`${storageKey}:${monthKey}:seen`, nextSeenIds);
  };

  const markAllRead = () => {
    const nextSeenIds = Array.from(new Set([...seenIds, ...activityItems.map((item) => item.id)]));
    setSeenIds(nextSeenIds);
    const monthKey = getMonthBounds(new Date()).monthKey;
    saveSeenIds(`${storageKey}:${monthKey}:seen`, nextSeenIds);
  };

  const navigate = (page: NotificationPage, itemId?: string) => {
    if (itemId) markRead(itemId);
    setIsOpen(false);
    onNavigate(page);
  };

  return (
    <div className="notification-center" ref={centerRef}>
      <button
        className="notification-center-toggle"
        type="button"
        aria-label={`Notifications${attentionCount ? `, ${attentionCount} items` : ''}`}
        aria-expanded={isOpen}
        title="Notifications"
        onClick={() => setIsOpen((open) => !open)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {attentionCount > 0 && (
          <span className="notification-center-badge">{attentionCount > 99 ? '99+' : attentionCount}</span>
        )}
      </button>

      {isOpen && (
        <section className="notification-center-panel" aria-label="Notifications">
          <header className="notification-center-header">
            <div>
              <strong>Notifications</strong>
              <span>{new Date().toLocaleDateString(undefined, {
                month: 'long',
                year: 'numeric',
                timeZone: INDIA_TIME_ZONE,
              })}</span>
            </div>
            {unreadCount > 0 && (
              <button type="button" className="notification-center-mark-read" onClick={markAllRead}>
                Mark all read
              </button>
            )}
          </header>

          {loadError && <p className="notification-center-error" role="status">{loadError}</p>}

          <section className="notification-center-section notification-center-activity">
            <h3>Recent activity <span>{unreadCount ? `${unreadCount} new` : ''}</span></h3>
            {isLoading && activityItems.length === 0 ? (
              <p className="notification-center-empty">Loading activity…</p>
            ) : activityItems.length === 0 ? (
              <p className="notification-center-empty">No new activity this month.</p>
            ) : (
              <ul>
                {activityItems.slice(0, 12).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`notification-center-item${seenIds.includes(item.id) ? '' : ' unread'}`}
                      onClick={() => navigate(item.page, item.id)}
                    >
                      <span className={`notification-center-kind kind-${item.kind}`} aria-hidden="true">
                        {item.kind === 'booking' ? '⌂' : item.kind === 'comment' || item.kind === 'chat' ? '☷' : item.kind === 'checkin' ? '↗' : '↻'}
                      </span>
                      <span className="notification-center-copy">
                        <strong>{item.title}</strong>
                        <small>{item.detail}</small>
                        <time dateTime={item.date}>{formatDate(item.date)}</time>
                      </span>
                      {!seenIds.includes(item.id) && <span className="notification-center-unread-dot" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canViewRentAndBookings && (
            <section className="notification-center-section">
              <h3>Pending this month <span>{pendingTenants.length}</span></h3>
              {pendingTenants.length === 0 ? (
                <p className="notification-center-empty">No tenants have a rent balance due.</p>
              ) : (
                <ul className="notification-center-pending-list">
                  {pendingTenants.slice(0, 6).map((tenant) => (
                    <li key={tenant.occupancyId}>
                      <button type="button" onClick={() => navigate('rental-collection')}>
                        <span><strong>{tenant.tenantName}</strong><small>Room {tenant.roomNumber}</small></span>
                        <strong className="notification-center-balance">
                          ₹{Number(tenant.rentBalance).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </strong>
                      </button>
                    </li>
                  ))}
                  {pendingTenants.length > 6 && (
                    <li className="notification-center-more">
                      +{pendingTenants.length - 6} more pending
                    </li>
                  )}
                </ul>
              )}
            </section>
          )}

          <footer className="notification-center-footer">
            Updates refresh automatically every minute.
          </footer>
        </section>
      )}
    </div>
  );
}

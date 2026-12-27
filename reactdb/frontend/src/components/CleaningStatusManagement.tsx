import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiService } from '../api';
import LoadingSpinner from './LoadingSpinner';
import './CleaningStatusManagement.css';

type CleaningStatus = 'cleaned' | 'pending';
type CleaningView = 'daily-status' | 'floor-status' | 'cleaned-age' | 'status-graph' | 'immediate-cleaning' | 'frequency-graph';
type FloorId = 'ground' | 'first' | 'second' | 'third';

interface FloorCleaningRecord {
  floorId: FloorId;
  floorName: string;
  status: CleaningStatus;
  updatedAt: string | null;
}

const FLOOR_NAMES: Record<FloorId, string> = {
  ground: 'Ground Floor',
  first: 'First Floor',
  second: 'Second Floor',
  third: 'Third Floor',
};

interface CleaningFrequency {
  cleaned: number;
  pending: number;
  totalRooms: number;
  cleanedRooms: Array<{ roomId: number; roomNumber: string }>;
  roomFrequencies: Array<{ roomId: number; roomNumber: string; cleaned: number }>;
}

interface FloorCleaningFrequency {
  floorId: FloorId;
  floorName: string;
  cleaned: number;
  pending: number;
}

interface CleaningHistoryRecord {
  date: string;
}

interface RoomCleaningRecord {
  roomId: number;
  roomNumber: string;
  status: CleaningStatus;
  immediateCleaning: boolean;
  updatedAt: string | null;
  lastCleanedDate: string | null;
}

interface MonthlyRoomCleaningRecord {
  roomId: number;
  roomNumber: string;
  beds: number;
  cleaned: number;
  pending: number;
  immediateCleanings: number;
  firstImmediateDate: string | null;
  lastImmediateDate: string | null;
}

const getDateOnlyValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getLocalDateInputValue = (): string => {
  return getDateOnlyValue(new Date());
};

const getDaysSinceCleaned = (cleanedDate: string | null, asOfDate: string): number | null => {
  if (!cleanedDate) {
    return null;
  }
  const toUtcDay = (date: string): number => {
    const [year, month, day] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.max(0, Math.floor((toUtcDay(asOfDate) - toUtcDay(cleanedDate)) / 86400000));
};

export default function CleaningStatusManagement(): JSX.Element {
  const [selectedDate, setSelectedDate] = useState(getLocalDateInputValue);
  const [activeView, setActiveView] = useState<CleaningView>('daily-status');
  const [rooms, setRooms] = useState<RoomCleaningRecord[]>([]);
  const [floors, setFloors] = useState<FloorCleaningRecord[]>([]);
  const [cleaningFrequency, setCleaningFrequency] = useState<CleaningFrequency | null>(null);
  const [monthlyRoomStatus, setMonthlyRoomStatus] = useState<MonthlyRoomCleaningRecord[]>([]);
  const [monthlyStatusLoading, setMonthlyStatusLoading] = useState(false);
  const [monthlyStatusError, setMonthlyStatusError] = useState<string | null>(null);
  const [showMonthlyNotCleanedOnly, setShowMonthlyNotCleanedOnly] = useState(false);
  const [showMonthlyCleanedOnly, setShowMonthlyCleanedOnly] = useState(false);
  const [monthlyCategory, setMonthlyCategory] = useState<'all' | 'room' | 'shop'>('all');
  const [floorCleaningFrequency, setFloorCleaningFrequency] = useState<FloorCleaningFrequency[]>([]);
  const [selectedHistoryFloor, setSelectedHistoryFloor] = useState<FloorId | null>(null);
  const [floorCleaningHistory, setFloorCleaningHistory] = useState<CleaningHistoryRecord[]>([]);
  const [floorHistoryLoading, setFloorHistoryLoading] = useState(false);
  const [floorHistoryError, setFloorHistoryError] = useState<string | null>(null);
  const [floorCalendarMonth, setFloorCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [floorCalendarDates, setFloorCalendarDates] = useState<Record<FloorId, string[]>>({
    ground: [],
    first: [],
    second: [],
    third: [],
  });
  const [floorCalendarLoading, setFloorCalendarLoading] = useState(false);
  const [selectedHistoryRoom, setSelectedHistoryRoom] = useState<{ roomId: number; roomNumber: string } | null>(null);
  const [cleaningHistory, setCleaningHistory] = useState<CleaningHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [frequencyLoading, setFrequencyLoading] = useState(false);
  const [floorLoading, setFloorLoading] = useState(false);
  const [savingRoomId, setSavingRoomId] = useState<number | null>(null);
  const [savingFloorId, setSavingFloorId] = useState<FloorId | null>(null);
  const [showCleanedOnly, setShowCleanedOnly] = useState(false);
  const [showImmediateOnly, setShowImmediateOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frequencyError, setFrequencyError] = useState<string | null>(null);
  const [floorError, setFloorError] = useState<string | null>(null);
  const [floorSuccessMessage, setFloorSuccessMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const loadRequestId = useRef(0);
  const frequencyRequestId = useRef(0);
  const historyRequestId = useRef(0);
  const floorHistoryRequestId = useRef(0);
  const floorRequestId = useRef(0);

  const loadStatuses = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const response = await apiService.getRoomCleaningStatuses(selectedDate);
      if (requestId === loadRequestId.current) {
        setRooms(response.data);
      }
    } catch (err) {
      if (requestId === loadRequestId.current) {
        setError(err instanceof Error ? err.message : 'Failed to load cleaning statuses');
      }
    } finally {
      if (requestId === loadRequestId.current) {
        setLoading(false);
      }
    }
  }, [selectedDate]);

  const loadCleaningFrequency = useCallback(async () => {
    const requestId = ++frequencyRequestId.current;
    setFrequencyLoading(true);
    setFrequencyError(null);
    try {
      const [roomResponse, floorResponse] = await Promise.all([
        apiService.getRoomCleaningFrequency(),
        apiService.getFloorCleaningFrequency(),
      ]);
      if (requestId === frequencyRequestId.current) {
        setCleaningFrequency(roomResponse.data);
        setFloorCleaningFrequency(floorResponse.data);
      }
    } catch (err) {
      if (requestId === frequencyRequestId.current) {
        setFrequencyError(err instanceof Error ? err.message : 'Failed to load cleaning frequency');
      }
    } finally {
      if (requestId === frequencyRequestId.current) {
        setFrequencyLoading(false);
      }
    }
  }, []);

  const loadMonthlyStatus = useCallback(async () => {
    setMonthlyStatusLoading(true);
    setMonthlyStatusError(null);
    try {
      const month = selectedDate.slice(0, 7);
      const response = await apiService.getMonthlyRoomCleaningStatus(month);
      setMonthlyRoomStatus(response.data);
    } catch (err) {
      setMonthlyStatusError(err instanceof Error ? err.message : 'Failed to load monthly cleaning status');
      setMonthlyRoomStatus([]);
    } finally {
      setMonthlyStatusLoading(false);
    }
  }, [selectedDate]);

  const loadFloorStatuses = useCallback(async () => {
    const requestId = ++floorRequestId.current;
    setFloorLoading(true);
    setFloorError(null);
    setFloorSuccessMessage(null);
    try {
      const response = await apiService.getFloorCleaningStatuses(selectedDate);
      if (requestId === floorRequestId.current) {
        setFloors(response.data);
      }
    } catch (err) {
      if (requestId === floorRequestId.current) {
        setFloorError(err instanceof Error ? err.message : 'Failed to load floor cleaning statuses');
      }
    } finally {
      if (requestId === floorRequestId.current) {
        setFloorLoading(false);
      }
    }
  }, [selectedDate]);

  const toggleRoomHistory = async (room: { roomId: number; roomNumber: string }) => {
    if (selectedHistoryRoom?.roomId === room.roomId) {
      historyRequestId.current += 1;
      setSelectedHistoryRoom(null);
      setCleaningHistory([]);
      setHistoryLoading(false);
      setHistoryError(null);
      return;
    }

    const requestId = ++historyRequestId.current;
    setSelectedHistoryRoom(room);
    setCleaningHistory([]);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const response = await apiService.getRoomCleaningHistory(room.roomId);
      if (requestId === historyRequestId.current) {
        setCleaningHistory(response.data);
      }
    } catch (err) {
      if (requestId === historyRequestId.current) {
        setHistoryError(err instanceof Error ? err.message : 'Failed to load room cleaning history');
      }
    } finally {
      if (requestId === historyRequestId.current) {
        setHistoryLoading(false);
      }
    }
  };

  const toggleFloorHistory = async (floorId: FloorId) => {
    if (selectedHistoryFloor === floorId) {
      floorHistoryRequestId.current += 1;
      setSelectedHistoryFloor(null);
      setFloorCleaningHistory([]);
      setFloorHistoryLoading(false);
      setFloorHistoryError(null);
      return;
    }

    const requestId = ++floorHistoryRequestId.current;
    setSelectedHistoryFloor(floorId);
    setFloorCleaningHistory([]);
    setFloorHistoryLoading(true);
    setFloorHistoryError(null);
    try {
      const response = await apiService.getFloorCleaningHistory(floorId);
      if (requestId === floorHistoryRequestId.current) {
        setFloorCleaningHistory(response.data);
      }
    } catch (err) {
      if (requestId === floorHistoryRequestId.current) {
        setFloorHistoryError(err instanceof Error ? err.message : 'Failed to load floor cleaning history');
      }
    } finally {
      if (requestId === floorHistoryRequestId.current) {
        setFloorHistoryLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadStatuses();
    return () => {
      loadRequestId.current += 1;
    };
  }, [loadStatuses]);

  useEffect(() => {
    if (activeView !== 'frequency-graph') return;
    void loadCleaningFrequency();
    return () => {
      frequencyRequestId.current += 1;
    };
  }, [activeView, loadCleaningFrequency]);

  useEffect(() => {
    if (activeView !== 'status-graph' && activeView !== 'immediate-cleaning') return;
    setShowMonthlyNotCleanedOnly(false);
    setShowMonthlyCleanedOnly(false);
    setMonthlyCategory('all');
    void loadMonthlyStatus();
  }, [activeView, loadMonthlyStatus]);

  useEffect(() => {
    if (activeView !== 'floor-status') return;
    void loadFloorStatuses();
    return () => {
      floorRequestId.current += 1;
    };
  }, [activeView, loadFloorStatuses]);

  useEffect(() => {
    if (activeView !== 'floor-status') return;

    let cancelled = false;
    setFloorCalendarLoading(true);
    Promise.all(
      (Object.keys(FLOOR_NAMES) as FloorId[]).map(async floorId => {
        const response = await apiService.getFloorCleaningHistory(floorId);
        return [floorId, response.data.map((record: CleaningHistoryRecord) => record.date)] as const;
      })
    )
      .then(results => {
        if (cancelled) return;
        setFloorCalendarDates(Object.fromEntries(results) as Record<FloorId, string[]>);
      })
      .catch(() => {
        if (!cancelled) {
          setFloorCalendarDates({ ground: [], first: [], second: [], third: [] });
        }
      })
      .finally(() => {
        if (!cancelled) setFloorCalendarLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeView, floorSuccessMessage]);

  useEffect(() => {
    if (activeView === 'frequency-graph') return;
    historyRequestId.current += 1;
    setSelectedHistoryRoom(null);
    setCleaningHistory([]);
    setHistoryError(null);
    setHistoryLoading(false);
    floorHistoryRequestId.current += 1;
    setSelectedHistoryFloor(null);
    setFloorCleaningHistory([]);
    setFloorHistoryError(null);
    setFloorHistoryLoading(false);
  }, [activeView]);

  const totals = useMemo(() => ({
    cleaned: rooms.filter(room => room.status === 'cleaned').length,
    pending: rooms.filter(room => room.status !== 'cleaned').length,
    immediate: rooms.filter(room => room.immediateCleaning).length,
  }), [rooms]);

  const monthlyImmediateRooms = useMemo(
    () => monthlyRoomStatus.filter(room => room.immediateCleanings > 0).length,
    [monthlyRoomStatus]
  );

  const visibleRooms = useMemo(() => {
    const sortedRooms = [...rooms].sort((a, b) =>
      a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true, sensitivity: 'base' })
    );
    if (showImmediateOnly) {
      return sortedRooms.filter(room => room.immediateCleaning);
    }
    return showCleanedOnly
      ? sortedRooms.filter(room => room.status === 'cleaned')
      : sortedRooms;
  }, [rooms, showCleanedOnly, showImmediateOnly]);

  const graphRooms = useMemo(() => {
    const asOfDate = getLocalDateInputValue();
    return [...rooms]
      .map(room => ({ ...room, daysSinceCleaned: getDaysSinceCleaned(room.lastCleanedDate, asOfDate) }))
      .sort((a, b) =>
        a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true, sensitivity: 'base' })
      );
  }, [rooms]);

  const roomFrequencyBars = useMemo(() => {
    const frequencies = cleaningFrequency?.roomFrequencies ?? [];
    const maxCleanings = frequencies.reduce((max, room) => Math.max(max, room.cleaned), 0);
    return frequencies.map(room => ({
      ...room,
      percent: maxCleanings === 0 ? 0 : (room.cleaned / maxCleanings) * 100,
    }));
  }, [cleaningFrequency]);

  const cleanedAgeRooms = useMemo(() => {
    const asOfDate = getLocalDateInputValue();
    return [...rooms]
      .map(room => ({ ...room, daysSinceCleaned: getDaysSinceCleaned(room.lastCleanedDate, asOfDate) }))
      .sort((a, b) => {
        if (a.daysSinceCleaned === null) return b.daysSinceCleaned === null ? 0 : -1;
        if (b.daysSinceCleaned === null) return 1;
        return b.daysSinceCleaned - a.daysSinceCleaned ||
          a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [rooms]);

  const updateStatus = async (room: RoomCleaningRecord) => {
    const nextStatus: CleaningStatus = room.status === 'cleaned' ? 'pending' : 'cleaned';
    setSavingRoomId(room.roomId);
    setError(null);
    setSuccessMessage(null);

    try {
      const response = await apiService.updateRoomCleaningStatus(room.roomId, {
        date: selectedDate,
        status: nextStatus,
      });
      setRooms(currentRooms => currentRooms.map(currentRoom =>
        currentRoom.roomId === room.roomId
          ? {
              ...currentRoom,
              status: response.data.status,
              immediateCleaning: response.data.immediateCleaning,
              updatedAt: response.data.updatedAt,
              lastCleanedDate: response.data.lastCleanedDate,
            }
          : currentRoom
      ));
      setSuccessMessage(`Room ${room.roomNumber} marked ${nextStatus === 'cleaned' ? 'cleaned' : 'as needing cleaning'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cleaning status');
    } finally {
      setSavingRoomId(null);
    }
  };

  const toggleImmediateCleaning = async (room: RoomCleaningRecord) => {
    const nextImmediateCleaning = !room.immediateCleaning;
    setSavingRoomId(room.roomId);
    setError(null);
    setSuccessMessage(null);

    try {
      const response = await apiService.updateRoomCleaningStatus(room.roomId, {
        date: selectedDate,
        status: nextImmediateCleaning ? 'pending' : room.status,
        immediateCleaning: nextImmediateCleaning,
      });
      setRooms(currentRooms => currentRooms.map(currentRoom =>
        currentRoom.roomId === room.roomId
          ? {
              ...currentRoom,
              status: response.data.status,
              immediateCleaning: response.data.immediateCleaning,
              updatedAt: response.data.updatedAt,
              lastCleanedDate: response.data.lastCleanedDate,
            }
          : currentRoom
      ));
      setSuccessMessage(`Room ${room.roomNumber} ${nextImmediateCleaning ? 'added to' : 'removed from'} immediate cleaning.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update immediate cleaning');
    } finally {
      setSavingRoomId(null);
    }
  };

  const markMonthlyImmediateCleaned = async (room: MonthlyRoomCleaningRecord) => {
    if (!room.lastImmediateDate) return;

    setSavingRoomId(room.roomId);
    setError(null);
    setSuccessMessage(null);

    try {
      await apiService.updateRoomCleaningStatus(room.roomId, {
        date: room.lastImmediateDate,
        status: 'cleaned',
        immediateCleaning: false,
        clearImmediateMonth: selectedDate.slice(0, 7),
      });
      setSuccessMessage(`Room ${room.roomNumber} marked cleaned.`);
      setMonthlyRoomStatus(currentRooms => currentRooms.map(currentRoom =>
        currentRoom.roomId === room.roomId
          ? {
              ...currentRoom,
              cleaned: currentRoom.cleaned + currentRoom.immediateCleanings,
              immediateCleanings: 0,
              firstImmediateDate: null,
              lastImmediateDate: null,
            }
          : currentRoom
      ));
      await loadMonthlyStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark room cleaned');
    } finally {
      setSavingRoomId(null);
    }
  };

  const updateFloorStatus = async (floor: FloorCleaningRecord) => {
    const nextStatus: CleaningStatus = floor.status === 'cleaned' ? 'pending' : 'cleaned';
    setSavingFloorId(floor.floorId);
    setFloorError(null);
    setFloorSuccessMessage(null);

    try {
      const response = await apiService.updateFloorCleaningStatus(floor.floorId, {
        date: selectedDate,
        status: nextStatus,
      });
      setFloors(currentFloors => currentFloors.map(currentFloor =>
        currentFloor.floorId === floor.floorId
          ? { ...currentFloor, status: response.data.status, updatedAt: response.data.updatedAt }
          : currentFloor
      ));
      setFloorSuccessMessage(`${floor.floorName} marked ${nextStatus === 'cleaned' ? 'cleaned' : 'as needing cleaning'}.`);
    } catch (err) {
      setFloorError(err instanceof Error ? err.message : 'Failed to update floor cleaning status');
    } finally {
      setSavingFloorId(null);
    }
  };

  const formatUpdatedAt = (value: string | null): string => {
    if (!value) {
      return 'Not updated';
    }
    const updatedAt = new Date(value);
    return Number.isNaN(updatedAt.getTime())
      ? 'Updated'
      : `Updated ${updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  };

  const formatLastCleanedDate = (value: string | null): string =>
    value ? new Date(`${value}T00:00:00`).toLocaleDateString() : 'Never cleaned';

  const formatCleanedAge = (days: number | null): string => {
    if (days === null) return 'Never cleaned';
    if (days === 0) return 'Today';
    if (days === 1) return '1 day ago';
    return `${days} days ago`;
  };

  return (
    <div className="management-container room-cleaning-container">
      <header className="room-cleaning-header">
        <div className="room-cleaning-header-copy">
          <span className="room-cleaning-eyebrow">HOUSEKEEPING OPERATIONS</span>
          <h1>Room Cleaning Status</h1>
          <p>Monitor room readiness, daily completion, and cleaning history.</p>
        </div>
        <div className="room-cleaning-header-status" aria-label="Selected cleaning date">
          <span>Reporting date</span>
          <strong>{new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}</strong>
        </div>
      </header>

      <div className="room-cleaning-tabs" role="tablist" aria-label="Room cleaning views">
        <button
          type="button"
          className={`room-cleaning-tab ${activeView === 'daily-status' ? 'active' : ''}`}
          onClick={() => setActiveView('daily-status')}
          role="tab"
          aria-selected={activeView === 'daily-status'}
        >
          <span className="room-cleaning-tab-label">Daily status</span>
          <span className="room-cleaning-tab-count" aria-label={`${rooms.length} rooms`}>{rooms.length}</span>
        </button>
        <button
          type="button"
          className={`room-cleaning-tab ${activeView === 'floor-status' ? 'active' : ''}`}
          onClick={() => setActiveView('floor-status')}
          role="tab"
          aria-selected={activeView === 'floor-status'}
        >
          <span className="room-cleaning-tab-label">Floor status</span>
          <span className="room-cleaning-tab-count" aria-label={`${floors.length} floors`}>{floors.length}</span>
        </button>
        <button
          type="button"
          className={`room-cleaning-tab ${activeView === 'cleaned-age' ? 'active' : ''}`}
          onClick={() => setActiveView('cleaned-age')}
          role="tab"
          aria-selected={activeView === 'cleaned-age'}
        >
          <span className="room-cleaning-tab-label">Cleaned age</span>
          <span className="room-cleaning-tab-count" aria-label="Cleaning age report">A</span>
        </button>
        <button
          type="button"
          className={`room-cleaning-tab ${activeView === 'status-graph' ? 'active' : ''}`}
          onClick={() => setActiveView('status-graph')}
          role="tab"
          aria-selected={activeView === 'status-graph'}
        >
          <span className="room-cleaning-tab-label">Status graph</span>
          <span className="room-cleaning-tab-count" aria-label={`${totals.cleaned} cleaned, ${totals.pending} pending`}>{totals.pending}</span>
        </button>
        <button
          type="button"
          className={`room-cleaning-tab ${activeView === 'immediate-cleaning' ? 'active' : ''}`}
          onClick={() => setActiveView('immediate-cleaning')}
          role="tab"
          aria-selected={activeView === 'immediate-cleaning'}
        >
          <span className="room-cleaning-tab-label">Immediate cleaning</span>
          <span className="room-cleaning-tab-count" aria-label={`${monthlyImmediateRooms} monthly immediate cleaning rooms`}>{monthlyImmediateRooms}</span>
        </button>
        <button
          type="button"
          className={`room-cleaning-tab ${activeView === 'frequency-graph' ? 'active' : ''}`}
          onClick={() => setActiveView('frequency-graph')}
          role="tab"
          aria-selected={activeView === 'frequency-graph'}
        >
          <span className="room-cleaning-tab-label">Cleaning frequency</span>
          <span className="room-cleaning-tab-count" aria-label="30 day report">30d</span>
        </button>
      </div>

      {activeView === 'floor-status' ? (
        <div className="room-cleaning-report-toolbar">
          <label className="room-cleaning-date">
            <span>Status date</span>
            <input
              type="date"
              value={selectedDate}
              onChange={event => setSelectedDate(event.target.value)}
              disabled={savingFloorId !== null}
            />
          </label>
          <button
            className="room-cleaning-refresh"
            type="button"
            onClick={() => void loadFloorStatuses()}
            disabled={floorLoading || savingFloorId !== null}
          >
            Refresh
          </button>
        </div>
      ) : activeView === 'daily-status' ? (
        <>
          <div className="room-cleaning-toolbar">
            <label className="room-cleaning-date">
              <span>Status date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={event => setSelectedDate(event.target.value)}
                disabled={savingRoomId !== null}
              />
            </label>
            <section className="room-cleaning-summary" aria-label="Cleaning status summary">
              <div className="room-cleaning-summary-card">
                <span>Total rooms</span>
                <strong>{rooms.length}</strong>
              </div>
              <button
                className={`room-cleaning-summary-card cleaned room-cleaning-filter ${showCleanedOnly ? 'active' : ''}`}
                type="button"
                onClick={() => {
                  setShowCleanedOnly(current => !current);
                  setShowImmediateOnly(false);
                }}
                aria-pressed={showCleanedOnly}
                aria-label={`${showCleanedOnly ? 'Show all rooms' : 'Filter to cleaned rooms'} (${totals.cleaned} cleaned)`}
              >
                <span>Cleaned</span>
                <strong>{totals.cleaned}</strong>
              </button>
              <button
                className={`room-cleaning-summary-card pending room-cleaning-filter ${showImmediateOnly ? 'active' : ''}`}
                type="button"
                onClick={() => {
                  setShowImmediateOnly(current => !current);
                  setShowCleanedOnly(false);
                }}
                aria-pressed={showImmediateOnly}
                aria-label={`${showImmediateOnly ? 'Show all rooms' : 'Filter to immediate cleaning rooms'} (${totals.immediate} immediate)`}
              >
                <span>Immediate cleaning</span>
                <strong>{totals.immediate}</strong>
              </button>
              <div className="room-cleaning-summary-card pending">
                <span>Needs cleaning</span>
                <strong>{totals.pending}</strong>
              </div>
            </section>
            <button
              className="room-cleaning-refresh"
              type="button"
              onClick={() => void loadStatuses()}
              disabled={loading || savingRoomId !== null}
            >
              Refresh
            </button>
          </div>
        </>
      ) : (
        <div className="room-cleaning-report-toolbar">
          {(activeView === 'status-graph' || activeView === 'immediate-cleaning') && (
            <label className="room-cleaning-date">
              <span>Reporting month</span>
              <input
                type="month"
                value={selectedDate.slice(0, 7)}
                onChange={event => {
                  if (event.target.value) setSelectedDate(`${event.target.value}-01`);
                }}
              />
            </label>
          )}
          <p>
            {activeView === 'cleaned-age'
              ? 'Rooms are ordered from longest ago cleaned to most recently cleaned.'
              : activeView === 'status-graph'
                ? `Monthly cleaning status for ${new Date(`${selectedDate.slice(0, 7)}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`
                : activeView === 'immediate-cleaning'
                  ? `Rooms requiring immediate cleaning in ${new Date(`${selectedDate.slice(0, 7)}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`
                  : 'Recorded cleaning statuses over the last 30 days.'}
          </p>
          <button
            className="room-cleaning-refresh"
            type="button"
            onClick={() => void (activeView === 'frequency-graph'
              ? loadCleaningFrequency()
              : activeView === 'status-graph' || activeView === 'immediate-cleaning'
                ? loadMonthlyStatus()
                : loadStatuses())}
            disabled={loading || frequencyLoading || monthlyStatusLoading || savingRoomId !== null}
          >
            Refresh
          </button>
        </div>
      )}

      {error && <div className="room-cleaning-message error" role="alert">{error}</div>}
      {activeView === 'floor-status' && floorError && (
        <div className="room-cleaning-message error" role="alert">{floorError}</div>
      )}
      {activeView === 'floor-status' && floorSuccessMessage && (
        <div className="room-cleaning-message success" role="status">{floorSuccessMessage}</div>
      )}
      {activeView === 'frequency-graph' && frequencyError && (
        <div className="room-cleaning-message error" role="alert">{frequencyError}</div>
      )}
      {successMessage && <div className="room-cleaning-message success" role="status">{successMessage}</div>}

      {activeView === 'floor-status' ? (
        floorLoading ? (
          <LoadingSpinner />
        ) : floors.length === 0 ? (
          <div className="room-cleaning-empty">No floor statuses found.</div>
        ) : (
          <div className="room-cleaning-floor-layout">
            <section className="room-cleaning-grid" aria-label="Floor cleaning status">
              {floors.map(floor => (
                <article className={`room-cleaning-card ${floor.status}`} key={floor.floorId}>
                  <div className="room-cleaning-card-details">
                    <span className="room-cleaning-label">Floor</span>
                    <h2>{FLOOR_NAMES[floor.floorId] || floor.floorName}</h2>
                    <span className={`room-cleaning-badge ${floor.status}`}>
                      {floor.status === 'cleaned' ? 'Cleaned' : 'Needs cleaning'}
                    </span>
                    <small>{floor.updatedAt ? formatUpdatedAt(floor.updatedAt) : 'Not updated'}</small>
                  </div>
                  <button
                    type="button"
                    className={`room-cleaning-action ${floor.status === 'cleaned' ? 'mark-pending' : ''}`}
                    onClick={() => void updateFloorStatus(floor)}
                    disabled={savingFloorId !== null}
                  >
                    {savingFloorId === floor.floorId
                      ? 'Saving...'
                      : floor.status === 'cleaned'
                        ? 'Mark needs cleaning'
                        : 'Mark cleaned'}
                  </button>
                </article>
              ))}
            </section>

            <section className="room-cleaning-calendar" aria-label="Floor cleaning calendar">
              {(() => {
                const year = floorCalendarMonth.getFullYear();
                const month = floorCalendarMonth.getMonth();
                const firstDay = new Date(year, month, 1).getDay();
                const daysInMonth = new Date(year, month + 1, 0).getDate();
                const weeks: Array<Array<number | null>> = Array.from({ length: 6 }, (_, weekIndex) =>
                  Array.from({ length: 7 }, (_, weekdayIndex) => {
                    const dayNumber = weekIndex * 7 + weekdayIndex - firstDay + 1;
                    return dayNumber >= 1 && dayNumber <= daysInMonth ? dayNumber : null;
                  })
                );

                const monthLabel = floorCalendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
                return (
                  <>
                    <header className="room-cleaning-calendar-header">
                      <div>
                        <span className="room-cleaning-calendar-eyebrow">Cleaning calendar</span>
                        <h2>{monthLabel}</h2>
                      </div>
                      <div className="room-cleaning-calendar-nav" aria-label="Calendar month navigation">
                        <button
                          type="button"
                          onClick={() => setFloorCalendarMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                          aria-label="Previous month"
                        >
                          &#8249;
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const now = new Date();
                            setFloorCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                          }}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => setFloorCalendarMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                          aria-label="Next month"
                        >
                          &#8250;
                        </button>
                      </div>
                    </header>
                    {floorCalendarLoading ? (
                      <div className="room-cleaning-calendar-loading">Loading cleaning history...</div>
                    ) : (
                      <>
                        <div className="room-cleaning-calendar-weekdays" aria-hidden="true">
                          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(label => <span key={label}>{label}</span>)}
                        </div>
                        <div className="room-cleaning-calendar-grid">
                          {weeks.flat().map((day, index) => {
                            if (day === null) return <div className="room-cleaning-calendar-day outside" key={`outside-${index}`} />;
                            const dateValue = getDateOnlyValue(new Date(year, month, day));
                            const cleanedFloors = (Object.keys(FLOOR_NAMES) as FloorId[])
                              .filter(floorId => floorCalendarDates[floorId].includes(dateValue));
                            const isToday = dateValue === getLocalDateInputValue();
                            return (
                              <button
                                type="button"
                                className={`room-cleaning-calendar-day ${cleanedFloors.length > 0 ? 'has-cleaning' : ''} ${isToday ? 'today' : ''}`}
                                key={dateValue}
                                onClick={() => setSelectedDate(dateValue)}
                                aria-label={`${day} ${monthLabel}: ${
                                  cleanedFloors.length > 0
                                    ? `Cleaned floors: ${cleanedFloors.map(floorId => FLOOR_NAMES[floorId]).join(', ')}`
                                    : 'No cleaned floors'
                                }`}
                                title={cleanedFloors.length > 0
                                  ? cleanedFloors.map(floorId => FLOOR_NAMES[floorId]).join(', ')
                                  : undefined}
                              >
                                <span className="room-cleaning-calendar-date">{day}</span>
                                <span className="room-cleaning-calendar-floors">
                                  {cleanedFloors.map(floorId => (
                                    <span className={`room-cleaning-calendar-floor ${floorId}`} key={floorId}>
                                      {FLOOR_NAMES[floorId].replace(' Floor', '')}
                                    </span>
                                  ))}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
            </section>
          </div>
        )
      ) : loading || (activeView === 'frequency-graph' && frequencyLoading) ? (
        <LoadingSpinner />
      ) : rooms.length === 0 && activeView !== 'frequency-graph' ? (
        <div className="room-cleaning-empty">No rooms found.</div>
      ) : activeView === 'cleaned-age' ? (
        (() => {
          const maxAge = cleanedAgeRooms.reduce(
            (maximum, room) => Math.max(maximum, room.daysSinceCleaned ?? 30),
            1
          );
          return (
            <section className="room-cleaning-age-graph" aria-label="Colorful cleaned age graph">
              <div className="room-cleaning-age-summary">
                <div>
                  <span>Oldest cleaning</span>
                  <strong>{formatCleanedAge(cleanedAgeRooms[0]?.daysSinceCleaned ?? null)}</strong>
                </div>
                <div className="room-cleaning-age-legend" aria-label="Cleaned age color guide">
                  <span><i className="fresh" />0-1 day</span>
                  <span><i className="recent" />2-3 days</span>
                  <span><i className="attention" />4-7 days</span>
                  <span><i className="overdue" />Over 7 days</span>
                </div>
              </div>
              <div className="room-cleaning-age-list">
                {cleanedAgeRooms.map(room => {
                  const age = room.daysSinceCleaned;
                  const ageClass = age === null ? 'overdue'
                    : age <= 1 ? 'fresh'
                      : age <= 3 ? 'recent'
                        : age <= 7 ? 'attention'
                          : 'overdue';
                  const width = age === null ? 100 : Math.max(8, ((age + 1) / (maxAge + 1)) * 100);
                  return (
                    <div className="room-cleaning-age-row" key={room.roomId}>
                      <div className="room-cleaning-age-room">
                        <span>Room</span>
                        <strong>{room.roomNumber}</strong>
                      </div>
                      <div className="room-cleaning-age-track">
                        <div className={`room-cleaning-age-bar ${ageClass}`} style={{ width: `${width}%` }} />
                      </div>
                      <div className="room-cleaning-age-meta">
                        <strong className={ageClass}>{formatCleanedAge(age)}</strong>
                        <span>{formatLastCleanedDate(room.lastCleanedDate)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()
      ) : activeView === 'immediate-cleaning' ? (
        <section className="room-cleaning-immediate-report" aria-label="Monthly immediate cleaning report">
          {monthlyStatusError ? (
            <div className="room-cleaning-message error" role="alert">{monthlyStatusError}</div>
          ) : monthlyStatusLoading ? (
            <LoadingSpinner />
          ) : (() => {
            const immediateRooms = monthlyRoomStatus
              .filter(room => room.immediateCleanings > 0)
              .sort((a, b) =>
                b.immediateCleanings - a.immediateCleanings ||
                a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true, sensitivity: 'base' })
              );
            return (
              <>
                <div className="room-cleaning-immediate-summary">
                  <div>
                    <span>Rooms requiring immediate cleaning</span>
                    <strong>{immediateRooms.length}</strong>
                  </div>
                  <div>
                    <span>Immediate requests</span>
                    <strong>{immediateRooms.reduce((total, room) => total + room.immediateCleanings, 0)}</strong>
                  </div>
                </div>
                {immediateRooms.length === 0 ? (
                  <div className="room-cleaning-empty">No rooms required immediate cleaning this month.</div>
                ) : (
                  <div className="room-cleaning-immediate-list">
                    {immediateRooms.map(room => (
                      <article className="room-cleaning-immediate-room" key={room.roomId}>
                        <div className="room-cleaning-immediate-room-name">
                          <span>{room.beds === 0 ? 'Shop' : 'Room'}</span>
                          <strong>{room.roomNumber}</strong>
                        </div>
                        <div className="room-cleaning-immediate-room-count">
                          <strong>{room.immediateCleanings}</strong>
                          <span>{room.immediateCleanings === 1 ? 'request' : 'requests'}</span>
                        </div>
                        <div className="room-cleaning-immediate-room-dates">
                          <span>First: {room.firstImmediateDate ? new Date(`${room.firstImmediateDate}T00:00:00`).toLocaleDateString() : '-'}</span>
                          <span>Latest: {room.lastImmediateDate ? new Date(`${room.lastImmediateDate}T00:00:00`).toLocaleDateString() : '-'}</span>
                        </div>
                        <button
                          type="button"
                          className="room-cleaning-immediate-cleaned-action"
                          onClick={() => void markMonthlyImmediateCleaned(room)}
                          disabled={savingRoomId !== null || !room.lastImmediateDate}
                        >
                          {savingRoomId === room.roomId ? 'Saving...' : 'Mark as cleaned'}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
        </section>
      ) : activeView === 'status-graph' ? (
        <section className="room-cleaning-status-chart" aria-label="Cleaning status graph for all rooms">
          {monthlyStatusError ? (
            <div className="room-cleaning-message error" role="alert">{monthlyStatusError}</div>
          ) : monthlyStatusLoading ? (
            <LoadingSpinner />
          ) : (() => {
            const residentialRooms = monthlyRoomStatus.filter(room => room.beds > 0);
            const totalRooms = residentialRooms.length;
            const cleanedRooms = residentialRooms.filter(room => room.cleaned > 0).length;
            const pendingRooms = Math.max(0, totalRooms - cleanedRooms);
            const cleanedPercent = totalRooms === 0 ? 0 : (cleanedRooms / totalRooms) * 100;
            const pendingPercent = totalRooms === 0 ? 0 : (pendingRooms / totalRooms) * 100;
            const completionPercent = Math.round(cleanedPercent);
            const categoryMonthlyRooms = monthlyCategory === 'shop'
              ? monthlyRoomStatus.filter(room => room.beds === 0)
              : monthlyCategory === 'room'
                ? monthlyRoomStatus.filter(room => room.beds > 0)
                : monthlyRoomStatus;
            const shopCount = monthlyRoomStatus.filter(room => room.beds === 0).length;
            const residentialCount = monthlyRoomStatus.filter(room => room.beds > 0).length;
            const visibleMonthlyRooms = [...(showMonthlyNotCleanedOnly
              ? categoryMonthlyRooms.filter(room => room.cleaned === 0)
              : showMonthlyCleanedOnly
                ? categoryMonthlyRooms.filter(room => room.cleaned > 0)
                : categoryMonthlyRooms)].sort((a, b) =>
              a.roomNumber.localeCompare(b.roomNumber, undefined, {
                numeric: true,
                sensitivity: 'base',
              })
            );
            return (
              <>
                <div className="room-cleaning-status-overview">
                  <div
                    className="room-cleaning-donut"
                    style={{ background: `conic-gradient(#16a34a 0 ${cleanedPercent}%, #f59e0b ${cleanedPercent}% 100%)` }}
                    role="img"
                    aria-label={`${completionPercent}% of residential rooms cleaned in the selected month`}
                  >
                    <div>
                      <strong>{completionPercent}%</strong>
                      <span>Monthly cleaned</span>
                    </div>
                  </div>
                  <div className="room-cleaning-status-metrics">
                    <button
                      type="button"
                      className={`room-cleaning-status-metric cleaned room-cleaning-status-filter ${showMonthlyCleanedOnly ? 'active' : ''}`}
                      onClick={() => {
                        setShowMonthlyCleanedOnly(current => !current);
                        setShowMonthlyNotCleanedOnly(false);
                      }}
                      aria-pressed={showMonthlyCleanedOnly}
                      aria-label={`${showMonthlyCleanedOnly ? 'Show all rooms' : 'Filter cleaned rooms'} (${cleanedRooms} rooms)`}
                    >
                      <span>Cleaned rooms</span>
                      <strong>{cleanedRooms} / {totalRooms}</strong>
                      <small>{completionPercent}% of residential rooms</small>
                    </button>
                    <button
                      type="button"
                      className={`room-cleaning-status-metric pending room-cleaning-status-filter ${showMonthlyNotCleanedOnly ? 'active' : ''}`}
                      onClick={() => {
                        setShowMonthlyNotCleanedOnly(current => !current);
                        setShowMonthlyCleanedOnly(false);
                      }}
                      aria-pressed={showMonthlyNotCleanedOnly}
                      aria-label={`${showMonthlyNotCleanedOnly ? 'Show all rooms' : 'Filter not cleaned rooms'} (${pendingRooms} rooms)`}
                    >
                      <span>Rooms not cleaned</span>
                      <strong>{pendingRooms}</strong>
                      <small>{Math.round(pendingPercent)}% of residential rooms</small>
                    </button>
                  </div>
                </div>
                {(showMonthlyCleanedOnly || showMonthlyNotCleanedOnly) && (
                  <div className="room-cleaning-status-filter-bar">
                    <span>
                      Showing {visibleMonthlyRooms.length} room(s) {showMonthlyCleanedOnly ? 'cleaned' : 'not cleaned'} this month
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMonthlyCleanedOnly(false);
                        setShowMonthlyNotCleanedOnly(false);
                      }}
                    >
                      Show all rooms
                    </button>
                  </div>
                )}
                <div className="room-cleaning-category-filter" aria-label="Room category filter">
                  <button
                    type="button"
                    className={monthlyCategory === 'all' ? 'active' : ''}
                    onClick={() => setMonthlyCategory('all')}
                    aria-pressed={monthlyCategory === 'all'}
                  >
                    All <span>{totalRooms}</span>
                  </button>
                  <button
                    type="button"
                    className={monthlyCategory === 'room' ? 'active' : ''}
                    onClick={() => setMonthlyCategory('room')}
                    aria-pressed={monthlyCategory === 'room'}
                  >
                    Rooms <span>{residentialCount}</span>
                  </button>
                  <button
                    type="button"
                    className={monthlyCategory === 'shop' ? 'active' : ''}
                    onClick={() => setMonthlyCategory('shop')}
                    aria-pressed={monthlyCategory === 'shop'}
                  >
                    Shops <span>{shopCount}</span>
                  </button>
                </div>
                <div className="room-cleaning-status-room-header">
                  <div>
                    <span className="room-cleaning-status-room-eyebrow">Room-by-room performance</span>
                    <h3>Monthly cleaning status</h3>
                  </div>
                  <div className="room-cleaning-status-legend" aria-label="Status graph legend">
                    <span><i className="cleaned" />Cleaned</span>
                    <span><i className="pending" />Pending</span>
                  </div>
                </div>
                <div className="room-cleaning-status-room-list">
                  {visibleMonthlyRooms.length === 0 ? (
                    <div className="room-cleaning-empty">No rooms match this filter.</div>
                  ) : visibleMonthlyRooms.map(room => {
                    const roomTotal = room.cleaned + room.pending;
                    const roomCleanedPercent = roomTotal === 0 ? 0 : (room.cleaned / roomTotal) * 100;
                    return (
                      <div
                        className={`room-cleaning-status-room ${room.beds === 0 ? 'shop' : 'residential'}`}
                        key={room.roomId}
                        aria-label={`${room.beds === 0 ? 'Shop' : 'Room'} ${room.roomNumber}: ${room.cleaned} cleaned and ${room.pending} pending in the selected month`}
                      >
                        <div className="room-cleaning-status-room-name">
                          <strong>{room.roomNumber}</strong>
                          <span>{room.beds === 0 ? 'Shop' : 'Room'}</span>
                        </div>
                        <div className="room-cleaning-status-room-track">
                          <div
                            className="cleaned"
                            style={{ width: `${roomCleanedPercent}%`, minWidth: room.cleaned > 0 ? '4px' : 0 }}
                          />
                        </div>
                        <span>{room.cleaned} / {room.pending}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </section>
      ) : activeView === 'frequency-graph' && cleaningFrequency ? (
        <section className="room-cleaning-frequency-chart" aria-label="Cleaning status frequency over the last 30 days">
          {(() => {
            const total = cleaningFrequency.cleaned + cleaningFrequency.pending;
            const cleanedPercent = total === 0 ? 0 : (cleaningFrequency.cleaned / total) * 100;
            const pendingPercent = total === 0 ? 0 : (cleaningFrequency.pending / total) * 100;
            const totalRooms = cleaningFrequency.totalRooms ?? cleaningFrequency.cleanedRooms.length;
            const cleanedRoomCount = cleaningFrequency.cleanedRooms.length;
            const roomCoveragePercent = totalRooms === 0 ? 0 : (cleanedRoomCount / totalRooms) * 100;
            const notCleanedRoomCount = Math.max(0, totalRooms - cleanedRoomCount);
            return (
              <>
                <div className="room-cleaning-frequency-overview">
                  <div
                    className="room-cleaning-frequency-donut"
                    style={{ background: `conic-gradient(#16a34a 0 ${roomCoveragePercent}%, #e2e8f0 ${roomCoveragePercent}% 100%)` }}
                    role="img"
                    aria-label={`${cleanedRoomCount} of ${totalRooms} rooms cleaned at least once in the last 30 days`}
                  >
                    <div>
                      <strong>{Math.round(roomCoveragePercent)}%</strong>
                      <span>Room coverage</span>
                    </div>
                  </div>
                  <div className="room-cleaning-frequency-kpis">
                    <div className="room-cleaning-frequency-kpi cleaned">
                      <span>Rooms cleaned</span>
                      <strong>{cleanedRoomCount} / {totalRooms}</strong>
                    </div>
                    <div className="room-cleaning-frequency-kpi pending">
                      <span>Rooms not cleaned</span>
                      <strong>{notCleanedRoomCount}</strong>
                    </div>
                    <div className="room-cleaning-frequency-kpi total">
                      <span>30-day cleanings</span>
                      <strong>{cleaningFrequency.cleaned}</strong>
                    </div>
                  </div>
                  <div className="room-cleaning-frequency-stacked">
                    <div className="room-cleaning-frequency-stacked-bar" aria-label={`${cleaningFrequency.cleaned} cleaned, ${cleaningFrequency.pending} pending`}>
                      <div className="cleaned" style={{ width: `${cleanedPercent}%` }} />
                      <div className="pending" style={{ width: `${pendingPercent}%` }} />
                    </div>
                    <div className="room-cleaning-frequency-stacked-labels">
                      <span><i className="cleaned" />Cleaned {Math.round(cleanedPercent)}%</span>
                      <span><i className="pending" />Needs cleaning {Math.round(pendingPercent)}%</span>
                    </div>
                  </div>
                </div>
                <div className="room-cleaning-frequency-rooms">
                  <h3>Rooms cleaned in the last 30 days</h3>
                  {cleaningFrequency.cleanedRooms.length > 0 ? (
                    <ul>
                      {cleaningFrequency.cleanedRooms.map(room => (
                        <li key={room.roomId}>
                          <button
                            type="button"
                            className="room-cleaning-frequency-room-button"
                            onClick={() => void toggleRoomHistory(room)}
                            aria-expanded={selectedHistoryRoom?.roomId === room.roomId}
                          >
                            {room.roomNumber}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No rooms were marked cleaned during this period.</p>
                  )}
                  {selectedHistoryRoom && (
                    <div className="room-cleaning-history" aria-live="polite">
                      <h4>Room {selectedHistoryRoom.roomNumber} cleaning history</h4>
                      {historyLoading ? (
                        <p>Loading cleaning dates...</p>
                      ) : historyError ? (
                        <p className="room-cleaning-history-error" role="alert">{historyError}</p>
                      ) : cleaningHistory.length > 0 ? (
                        <ul>
                          {cleaningHistory.map(record => (
                            <li key={record.date}>{new Date(`${record.date}T00:00:00`).toLocaleDateString()}</li>
                          ))}
                        </ul>
                      ) : (
                        <p>No cleaned dates found.</p>
                      )}
                    </div>
                  )}
                </div>
                <section className="room-cleaning-frequency-chart" aria-label="Room cleaning frequency over the last 30 days">
                  <h2>Cleaning frequency by room</h2>
                  <p className="room-cleaning-frequency-total">Cleanings recorded in the last 30 days</p>
                  {roomFrequencyBars.length > 0 ? (
                    <div className="room-cleaning-column-chart-scroll">
                      <div
                        className="room-cleaning-column-chart"
                        style={{
                          gridTemplateColumns: `repeat(${roomFrequencyBars.length}, minmax(2.75rem, 1fr))`,
                          minWidth: `${roomFrequencyBars.length * 48}px`,
                        }}
                      >
                        {roomFrequencyBars.map(room => (
                          <div
                            className="room-cleaning-column-chart-column"
                            key={room.roomId}
                            role="img"
                            aria-label={`Room ${room.roomNumber}: cleaned ${room.cleaned} ${room.cleaned === 1 ? 'time' : 'times'} in the last 30 days`}
                          >
                            <span className="room-cleaning-column-chart-value">{room.cleaned}</span>
                            <div className="room-cleaning-column-chart-plot">
                              <div
                                className="room-cleaning-column-chart-bar"
                                style={{ height: `${room.percent}%` }}
                              />
                            </div>
                            <span className="room-cleaning-column-chart-label">{room.roomNumber}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="room-cleaning-column-chart-empty">No rooms found.</p>
                  )}
                </section>
                <div className="room-cleaning-floor-frequency">
                  <h3>Floor cleaning frequency</h3>
                  {floorCleaningFrequency.map(floor => {
                    const floorTotal = floor.cleaned + floor.pending;
                    const floorCleanedPercent = floorTotal === 0 ? 0 : (floor.cleaned / floorTotal) * 100;
                    const floorPendingPercent = floorTotal === 0 ? 0 : (floor.pending / floorTotal) * 100;
                    return (
                      <div className="room-cleaning-floor-frequency-row" key={floor.floorId}>
                        <button
                          type="button"
                          className="room-cleaning-frequency-room-button"
                          onClick={() => void toggleFloorHistory(floor.floorId)}
                          aria-expanded={selectedHistoryFloor === floor.floorId}
                        >
                          {FLOOR_NAMES[floor.floorId] || floor.floorName}
                        </button>
                        <div className="room-cleaning-floor-frequency-metrics">
                          <span>Cleaned: {floor.cleaned}</span>
                          <div className="room-cleaning-frequency-track" aria-label={`${floor.cleaned} cleaned`}>
                            <div className="cleaned" style={{ width: `${floorCleanedPercent}%` }} />
                          </div>
                          <span>Needs cleaning: {floor.pending}</span>
                          <div className="room-cleaning-frequency-track" aria-label={`${floor.pending} need cleaning`}>
                            <div className="pending" style={{ width: `${floorPendingPercent}%` }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {selectedHistoryFloor && (
                    <div className="room-cleaning-history" aria-live="polite">
                      <h4>{FLOOR_NAMES[selectedHistoryFloor]} cleaning history</h4>
                      {floorHistoryLoading ? (
                        <p>Loading cleaning dates...</p>
                      ) : floorHistoryError ? (
                        <p className="room-cleaning-history-error" role="alert">{floorHistoryError}</p>
                      ) : floorCleaningHistory.length > 0 ? (
                        <ul>
                          {floorCleaningHistory.map(record => (
                            <li key={record.date}>{new Date(`${record.date}T00:00:00`).toLocaleDateString()}</li>
                          ))}
                        </ul>
                      ) : (
                        <p>No cleaned dates found.</p>
                      )}
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </section>
      ) : activeView === 'frequency-graph' ? null : visibleRooms.length === 0 ? (
        <div className="room-cleaning-empty">No rooms are marked cleaned for this date.</div>
      ) : (
        <section className="room-cleaning-grid" aria-label="Rooms and cleaning status">
          {visibleRooms.map(room => (
            <article className={`room-cleaning-card ${room.status}`} key={room.roomId}>
              <div className="room-cleaning-card-details">
                <span className="room-cleaning-label">Room</span>
                <h2>{room.roomNumber}</h2>
                {room.immediateCleaning && (
                  <span className="room-cleaning-badge immediate">Immediate cleaning</span>
                )}
                {room.status === 'cleaned' ? (
                  <button
                    type="button"
                    className="room-cleaning-badge cleaned room-cleaning-badge-filter"
                    onClick={() => setShowCleanedOnly(true)}
                    aria-label="Show cleaned rooms only"
                  >
                    Cleaned
                  </button>
                ) : (
                  <span className="room-cleaning-badge pending">Needs cleaning</span>
                )}
                <small>Last cleaned: {formatLastCleanedDate(room.lastCleanedDate)}</small>
                <small>{formatUpdatedAt(room.updatedAt)}</small>
              </div>
              <div className="room-cleaning-card-actions">
                <button
                  type="button"
                  className={`room-cleaning-immediate-action ${room.immediateCleaning ? 'active' : ''}`}
                  onClick={() => void toggleImmediateCleaning(room)}
                  disabled={savingRoomId !== null}
                  aria-pressed={room.immediateCleaning}
                >
                  {savingRoomId === room.roomId
                    ? 'Saving...'
                    : room.immediateCleaning
                      ? 'Remove immediate'
                      : 'Add immediate'}
                </button>
                <button
                  type="button"
                  className={`room-cleaning-action ${room.status === 'cleaned' ? 'mark-pending' : 'mark-cleaned'}`}
                  onClick={() => void updateStatus(room)}
                  disabled={savingRoomId !== null}
                >
                  {savingRoomId === room.roomId
                    ? 'Saving...'
                    : room.status === 'cleaned'
                      ? 'Mark needs cleaning'
                      : 'Mark cleaned'}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { apiService } from '../api';
import './ManagementStyles.css';
import './ActiveSessionsManagement.css';

interface ActiveSessionUser {
  userId: number;
  username: string;
  name: string;
  roles: string;
  loggedInAt: string;
  expiresAt: string;
  isActive: boolean;
  isExpired: boolean;
}

interface ActiveSessionResponse {
  count: number;
  isAdmin: boolean;
  users: ActiveSessionUser[];
}

interface UserHistoryRecord {
  id: number;
  userName: string;
  name: string;
  roles?: string;
  lastLogin?: string | null;
  nextLoginDuration?: number | null;
}

const formatDate = (value?: string | null): string => {
  if (!value) return '—';

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }

  return parsed.toLocaleString();
};

export default function ActiveSessionsManagement() {
  const [sessions, setSessions] = useState<ActiveSessionUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'history' | 'expired'>('all');

  const fetchSessions = async () => {
    try {
      setLoading(true);
      setError(null);

      const [activeResponse, usersResponse] = await Promise.all([
        apiService.getActiveUsers(),
        apiService.getUsers()
      ]);

      const payload: ActiveSessionResponse = activeResponse.data;
      const activeUsers = (payload.users || []).map((user) => ({
        ...user,
        isActive: true,
        isExpired: false
      }));

      const historyUsers = (usersResponse.data || [])
        .filter((user: UserHistoryRecord) => Boolean(user.lastLogin))
        .map((user: UserHistoryRecord) => {
          const baseLoginTime = new Date(user.lastLogin || '').getTime();
          const durationDays = Number(user.nextLoginDuration || 0);
          const derivedExpiry = Number.isFinite(baseLoginTime) && Number.isFinite(durationDays) && durationDays > 0
            ? new Date(baseLoginTime + (durationDays * 24 * 60 * 60 * 1000)).toISOString()
            : null;

          const expiresAt = derivedExpiry || new Date().toISOString();
          const isExpired = Boolean(derivedExpiry) && new Date(expiresAt).getTime() <= Date.now();

          return {
            userId: Number(user.id),
            username: user.userName || user.name || 'Unknown user',
            name: user.name || user.userName || 'Unknown user',
            roles: user.roles || 'user',
            loggedInAt: user.lastLogin || new Date().toISOString(),
            expiresAt,
            isActive: false,
            isExpired
          } satisfies ActiveSessionUser;
        });

      const merged = new Map<number, ActiveSessionUser>();
      activeUsers.forEach((session) => merged.set(session.userId, session));
      historyUsers.forEach((session: ActiveSessionUser) => {
        if (!merged.has(session.userId)) {
          merged.set(session.userId, session);
        }
      });

      const sortedSessions = Array.from(merged.values()).sort((a, b) => {
        const aTime = new Date(a.loggedInAt).getTime();
        const bTime = new Date(b.loggedInAt).getTime();
        return bTime - aTime;
      });

      setSessions(sortedSessions);
      setLastRefreshedAt(new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load active sessions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessions();
    const interval = window.setInterval(fetchSessions, 30000);
    return () => window.clearInterval(interval);
  }, []);

  const activeCount = sessions.filter((session) => session.isActive).length;
  const expiredCount = sessions.filter((session) => !session.isActive && session.isExpired).length;
  const historyCount = sessions.length - activeCount - expiredCount;
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredSessions = sessions.filter((session) => {
    const status = session.isActive ? 'active' : session.isExpired ? 'expired' : 'history';
    const matchesStatus = statusFilter === 'all' || status === statusFilter;
    const matchesSearch = !normalizedSearch || [
      session.name,
      session.username,
      session.roles
    ].some((value) => value.toLowerCase().includes(normalizedSearch));
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="management-container administration-workspace active-sessions-container">
      <header className="administration-header">
        <div>
          <span className="administration-eyebrow">ADMINISTRATION</span>
          <h2>Active Sessions</h2>
          <p>Monitor current sign-ins and review recent account activity.</p>
        </div>
        <div className="administration-header-stat active-sessions-header-stat">
          <span>Sessions tracked</span>
          <strong>{sessions.length}</strong>
        </div>
      </header>
      {error && <div className="error-message">{error}</div>}

      <div className="active-sessions-summary">
        <div className="active-sessions-summary-card active">
          <span className="active-sessions-summary-icon" aria-hidden="true">●</span>
          <div><strong>{activeCount}</strong><span>Currently active</span></div>
        </div>
        <div className="active-sessions-summary-card history">
          <span className="active-sessions-summary-icon" aria-hidden="true">◷</span>
          <div><strong>{historyCount}</strong><span>Recent history</span></div>
        </div>
        <div className="active-sessions-summary-card expired">
          <span className="active-sessions-summary-icon" aria-hidden="true">○</span>
          <div><strong>{expiredCount}</strong><span>Expired</span></div>
        </div>
      </div>

      <div className="management-section">
        <div className="active-sessions-toolbar">
          <div className="active-sessions-toolbar-copy">
            <h3>Session activity</h3>
            <p>
              {filteredSessions.length} of {sessions.length} session{sessions.length === 1 ? '' : 's'}
              {lastRefreshedAt && <span> · Updated {formatDate(lastRefreshedAt)}</span>}
            </p>
          </div>
          <div className="active-sessions-controls">
            <input
              type="search"
              className="active-sessions-search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search users or roles"
              aria-label="Search users or roles"
            />
            <select
              className="active-sessions-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
              aria-label="Filter sessions by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="history">History</option>
              <option value="expired">Expired</option>
            </select>
            <button className="btn btn-secondary active-sessions-refresh" onClick={fetchSessions} disabled={loading}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        {loading && sessions.length === 0 ? (
          <div className="active-sessions-empty">Loading session activity…</div>
        ) : filteredSessions.length === 0 ? (
          <div className="active-sessions-empty">
            {sessions.length === 0 ? 'No active or recent sessions to show.' : 'No sessions match these filters.'}
          </div>
        ) : (
          <div className="active-sessions-table-scroll">
            <table className="management-table active-sessions-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Username</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>Logged In</th>
                  <th>Session Expires</th>
                </tr>
              </thead>
              <tbody>
                {filteredSessions.map((session) => {
                  const statusClass = session.isActive
                    ? 'status-badge status-active'
                    : session.isExpired
                      ? 'status-badge status-expired'
                      : 'status-badge status-history';

                  const statusText = session.isActive ? 'Active' : session.isExpired ? 'Expired' : 'History';
                  const rowClass = session.isActive
                    ? 'session-row session-row-active'
                    : session.isExpired
                      ? 'session-row session-row-expired'
                      : 'session-row';

                  return (
                    <tr key={session.userId} className={rowClass}>
                      <td>
                        <div className="active-session-user">
                          <span className={`active-session-avatar ${session.isActive ? 'online' : ''}`} aria-hidden="true">
                            {(session.name || session.username || '?').trim().charAt(0).toUpperCase()}
                          </span>
                          <strong>{session.name || session.username}</strong>
                        </div>
                      </td>
                      <td>{session.username}</td>
                      <td>
                        <div className="active-session-role-list">
                          {(session.roles || 'user').split(',').map((role) => (
                            <span className="active-session-role" key={role.trim()}>{role.trim()}</span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <span className={statusClass}>{statusText}</span>
                      </td>
                      <td>{formatDate(session.loggedInAt)}</td>
                      <td>{formatDate(session.expiresAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

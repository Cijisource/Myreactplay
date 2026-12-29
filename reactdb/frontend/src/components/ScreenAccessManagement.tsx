import { Fragment, useState } from 'react';
import './ScreenAccessManagement.css';

interface ScreenAccessItem {
  label: string;
  roles: string[];
}

interface ScreenAccessGroup {
  label: string;
  screens: ScreenAccessItem[];
}

interface ScreenAccessManagementProps {
  groups: ScreenAccessGroup[];
  roles: string[];
}

const formatRoleLabel = (role: string): string =>
  role.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function ScreenAccessManagement({
  groups,
  roles
}: ScreenAccessManagementProps): JSX.Element {
  const [searchTerm, setSearchTerm] = useState('');
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      screens: group.screens.filter((screen) =>
        !normalizedSearch || screen.label.toLowerCase().includes(normalizedSearch)
      )
    }))
    .filter((group) => group.screens.length > 0);
  const screenCount = groups.reduce((count, group) => count + group.screens.length, 0);
  const visibleScreenCount = visibleGroups.reduce((count, group) => count + group.screens.length, 0);

  return (
    <div className="screen-access-page">
      <header className="screen-access-header">
        <div>
          <span className="screen-access-eyebrow">ADMINISTRATION</span>
          <h1>Screen Access</h1>
          <p>Review application screen permissions across every role.</p>
        </div>
        <div className="screen-access-summary" aria-label={`${screenCount} configured screens and ${roles.length} roles`}>
          <div>
            <strong>{screenCount}</strong>
            <span>Configured screens</span>
          </div>
          <div>
            <strong>{roles.length}</strong>
            <span>Access roles</span>
          </div>
        </div>
      </header>

      <div className="screen-access-note">
        <span className="screen-access-note-icon" aria-hidden="true">i</span>
        <p><strong>Read-only access overview.</strong> Permissions reflect the current application configuration. Screens available to all signed-in users are marked for every role.</p>
      </div>

      <section className="screen-access-table-card" aria-label="Screen access by role">
        <div className="screen-access-toolbar">
          <div className="screen-access-toolbar-title">
            <h2>Access matrix</h2>
            <span>{visibleScreenCount} of {screenCount} screens</span>
          </div>
          <label className="screen-access-search">
            <span className="screen-access-search-icon" aria-hidden="true">⌕</span>
            <span className="screen-access-visually-hidden">Search screens</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search screens"
            />
          </label>
          <div className="screen-access-legend" aria-label="Access legend">
            <span><i className="allowed" aria-hidden="true">✓</i> Access granted</span>
            <span><i className="restricted" aria-hidden="true">—</i> No access</span>
          </div>
        </div>

        <div className="screen-access-table-scroll">
          <table className="screen-access-table">
            <thead>
              <tr>
                <th scope="col" className="screen-access-screen-heading">Screen</th>
                {roles.map((role) => (
                  <th scope="col" key={role}>
                    <span className="screen-access-role-name">{formatRoleLabel(role)}</span>
                    <span className="screen-access-role-count">
                      {groups.reduce((count, group) => count + group.screens.filter((screen) =>
                        screen.roles.length === 0 || screen.roles.includes(role)
                      ).length, 0)} screens
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleScreenCount === 0 ? (
                <tr>
                  <td className="screen-access-empty" colSpan={roles.length + 1}>
                    No screens match “{searchTerm}”.
                  </td>
                </tr>
              ) : visibleGroups.map((group) => (
                <Fragment key={group.label}>
                  <tr className="screen-access-group-row">
                    <th scope="rowgroup" colSpan={roles.length + 1}>{group.label}</th>
                  </tr>
                  {group.screens.map((screen) => (
                    <tr key={`${group.label}-${screen.label}`}>
                      <th scope="row" className="screen-access-screen-name">{screen.label}</th>
                      {roles.map((role) => {
                        const hasAccess = screen.roles.length === 0 || screen.roles.includes(role);
                        return (
                          <td key={role}>
                            <span
                              className={`screen-access-indicator ${hasAccess ? 'allowed' : 'restricted'}`}
                              aria-label={`${screen.label}: ${hasAccess ? 'available' : 'not available'} for ${formatRoleLabel(role)}`}
                              title={hasAccess ? 'Available' : 'Not available'}
                            >
                              {hasAccess ? '✓' : '—'}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

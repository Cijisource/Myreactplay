import './ReleaseNotes.css';
import frontendPackage from '../../package.json';

const appVersion = frontendPackage.version.split('.').slice(0, 2).join('.');

const releaseUpdates = [
  {
    category: 'Payments & billing',
    title: 'Clearer rental and electricity payment views',
    description:
      'Rental tables now keep the room visible while scrolling and size columns to their content. Electricity payments are grouped by bill month with monthly totals and an improved room-view dialog.'
  },
  {
    category: 'Service management',
    title: 'More useful service details and allocation screens',
    description:
      'Service and allocation views highlight room, category, billing, and consumer details, with clearer search results and counts.'
  },
  {
    category: 'Administration',
    title: 'Expanded system diagnostics',
    description:
      'Diagnostics now show the connected API URL, storage size for updated database tables, and a total table size.'
  },
  {
    category: 'API',
    title: 'Interactive API documentation',
    description:
      'Browse and try the documented API endpoints in Swagger UI at /api/docs.'
  }
];

function ReleaseNotes() {
  return (
    <div className="management-container administration-workspace release-notes-container">
      <header className="administration-header">
        <div>
          <span className="administration-eyebrow">ADMINISTRATION</span>
          <h2>Release Notes</h2>
          <p>Recent improvements to Gnanabi Mansion.</p>
        </div>
        <div className="administration-header-stat">
          <span>Latest release</span>
          <strong>December 2026</strong>
        </div>
      </header>

      <section className="release-notes-release" aria-labelledby="release-notes-title">
        <div className="release-notes-release-heading">
          <div>
            <span className="release-notes-date">December 5, 2026</span>
            <h3 id="release-notes-title">A smoother day-to-day experience</h3>
          </div>
          <span className="release-notes-badge">Latest</span>
        </div>

        <div className="release-notes-build-info" aria-label="Release version and Docker images">
          <div className="release-notes-build-item">
            <span>App version</span>
            <strong>v{appVersion}</strong>
            <small>Major.minor</small>
          </div>
          <div className="release-notes-build-item">
            <span>Frontend Docker image · Compose tag</span>
            <code>555cijaiz555/rfront:v8</code>
          </div>
          <div className="release-notes-build-item">
            <span>Backend Docker image · Compose tag</span>
            <code>555cijaiz555/rback:v8</code>
          </div>
        </div>

        <div className="release-notes-grid">
          {releaseUpdates.map((update) => (
            <article className="release-notes-card" key={update.title}>
              <span className="release-notes-category">{update.category}</span>
              <h4>{update.title}</h4>
              <p>{update.description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

export default ReleaseNotes;

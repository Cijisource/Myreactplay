import './ReleaseNotes.css';
import frontendPackage from '../../package.json';

const appVersion = frontendPackage.version.split('.').slice(0, 2).join('.');

const releaseUpdates = [
  {
    date: 'December 13, 2026',
    category: 'Notifications',
    title: 'Implemented notification system',
    description:
      'Added a notification system to keep users informed about important events, updates, and system activities.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/e20c055a95bb7a0294e466e3219a7aa3c85289cb'
  },
  {
    date: 'December 13, 2026',
    category: 'User Interface',
    title: 'Added right padding to the top notification panel',
    description:
      'Improved spacing and alignment in the top notification panel for a cleaner interface.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/48a5c6225395314526cdb9356110e218c30e4c8e'
  },
  {
    date: 'December 10, 2026',
    category: 'Utilities',
    title: 'Implemented water trends',
    description:
      'Added water trend analytics to help monitor and visualize water usage patterns over time.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/d36b68460fd79988497913be5aae3bc030b76014'
  },
  {
    date: 'December 8, 2026',
    category: 'Navigation',
    title: 'Added icons for easy navigation on vacancy and rental collection',
    description:
      'Added intuitive navigation icons across Vacancy and Rental Collection modules.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/3d5227336a679c980c631dc96d081c69f618116e'
  },
  {
    date: 'December 8, 2026',
    category: 'Documents',
    title: 'Fixed document links',
    description:
      'Resolved document reference and navigation problems so documents open and link correctly.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/6640edb81f7e6c7d711bd9119960310381414e6d'
  },
  {
    date: 'December 7, 2026',
    category: 'Guest Management',
    title: 'Fixed the guest check-in layout',
    description:
      'Refined the guest check-in layout for a smoother and more consistent experience.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/c5c210cbcb08589077d7b5089f1e50f914a572a1'
  },
  {
    date: 'December 7, 2026',
    category: 'Guest Management',
    title: 'Fixed the guest checking auto rent logic',
    description:
      'Corrected automatic rent assignment during guest check-in to improve reliability.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/31c91cc12c45b4bafdefa984ead58cb818bde029'
  },
  {
    date: 'December 6, 2026',
    category: 'Components',
    title: 'Fixed component',
    description:
      'Applied a component fix to improve application behavior.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/fb79ff83851e21f1097fae20318f008b775ea4b1'
  },
  {
    date: 'December 6, 2026',
    category: 'API',
    title: 'Added Swagger',
    description:
      'Added Swagger API documentation support for easier API discovery and integration.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/8ef49fe9387f75ddc11ac6374f8319fc9f98da01'
  },
  {
    date: 'December 6, 2026',
    category: 'Rental Collection',
    title: 'Fixed the desktop style for rental collection',
    description:
      'Improved desktop layout and styling for the rental collection workflow.',
    link: 'https://github.com/Cijisource/Myreactplay/pull/166/changes/51055853f9baa0e15d027ce544a3892fa19a35f5'
  }
];

const releaseDates = [
  'December 13, 2026',
  'December 10, 2026',
  'December 8, 2026',
  'December 7, 2026',
  'December 6, 2026'
];

function ReleaseNotes() {
  return (
    <div className="management-container administration-workspace release-notes-container">
      <header className="administration-header">
        <div>
          <span className="administration-eyebrow">ADMINISTRATION</span>
          <h2>Release Notes</h2>
          <p>
            Recent improvements to Gnanabi Mansion focused on guest
            management, analytics, navigation, and notifications.
          </p>
        </div>
        <div className="administration-header-stat">
          <span>Latest release</span>
          <strong>December 2026</strong>
        </div>
      </header>

      <section
        className="release-notes-release"
        aria-labelledby="release-notes-title"
      >
        <div
          className="release-notes-build-info"
          aria-label="Release version and Docker images"
        >
          <div className="release-notes-build-item">
            <span>App version</span>
            <strong>v{appVersion}</strong>
            <small>Major.minor</small>
          </div>

          <div className="release-notes-build-item">
            <span>Frontend Docker image · Compose tag</span>
            <code>555cijaiz555/rfront:v9</code>
          </div>

          <div className="release-notes-build-item">
            <span>Backend Docker image · Compose tag</span>
            <code>555cijaiz555/rback:v9</code>
          </div>
        </div>

        <div className="release-notes-timeline">
          {releaseDates.map((date) => {
            const updates = releaseUpdates.filter(
              (update) => update.date === date
            );

            return (
              <section
                className="release-notes-date-group"
                key={date}
                aria-labelledby={`release-notes-${date.replace(/[^a-zA-Z0-9]/g, '-')}`}
              >
                <div className="release-notes-date-heading">
                  <span
                    className="release-notes-date"
                    id={`release-notes-${date.replace(/[^a-zA-Z0-9]/g, '-')}`}
                  >
                    {date}
                  </span>
                  {date === 'December 13, 2026' ? (
                    <div className="release-notes-release-heading">
                      <h3 id="release-notes-title">
                        Better guest management and real-time notifications
                      </h3>
                      <span className="release-notes-badge">Latest</span>
                    </div>
                  ) : null}
                </div>
                <div className="release-notes-grid">
                  {updates.map((update) => (
                    <article
                      className="release-notes-card"
                      key={update.title}
                    >
                      <div className="release-notes-card-meta">
                        <span className="release-notes-category">
                          {update.category}
                        </span>
                      </div>
                      <h4>
                        <a
                          href={update.link}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {update.title}
                        </a>
                      </h4>
                      <p>{update.description}</p>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export default ReleaseNotes;
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import '../styles/post-acute-home.css';

const REFRESH_HISTORY = [
  {
    date: 'December 7, 2026',
    title: 'CMS nursing-home data refreshed to December 2026 release',
    notes: 'SNF Care Compare rebuilt from the December 2, 2026 Provider Data Catalog release (November 2026 vintage, processing date 2026-11-01): Provider Info (4pq5-n9py, 14,681 homes), Health Citations (418,221 rows), Fire Safety Citations (200,112), Penalties (14,540 records / 6,702 homes), Ownership, and MDS Quality Measures. data_as_of on state files is 2026-12-02. Roster: 19 CCNs left the CMS active file, 10 added (net 14,690 to 14,681). Deficiency surveys now run through October 2026; penalty coverage through the November 2026 snapshot. Scoring methodology unchanged; new facilities have composite 50 until sub-scores exist.',
    source: 'CMS Provider Info · Health Citations · Fire Safety · Penalties · Ownership · MDS QM',
  },
  {
    date: 'September 15, 2026',
    title: 'CMS nursing-home data refreshed to August 2026 release',
    notes: 'SNF Care Compare rebuilt from the August 26, 2026 Provider Data Catalog release (processing date 2026-08-01): Provider Info (4pq5-n9py, 14,690 homes), Health Citations (419,479 rows), Fire Safety Citations (200,327), Penalties (15,696 records / 6,775 homes), Ownership, and MDS Quality Measures. data_as_of on state files is 2026-08-26. Roster: 28 CCNs left the CMS active file, 19 added (net 14,699 → 14,690); several adds are CCN recodes of the same building. Penalty and deficiency coverage now run through the August 2026 snapshot. Scoring methodology unchanged; new facilities have composite 50 until sub-scores exist.',
    source: 'CMS Provider Info · Health Citations · Fire Safety · Penalties · Ownership · MDS QM',
  },
  {
    date: 'September 14, 2026',
    title: 'Home Health, IRF, and LTACH directories go live',
    notes: 'Searchable national directories and CMS-sourced provider detail pages for Home Health Care Compare (6jpm-sxkc + HHCAHPS), IRF Compare (7t8x-u3ir + v9e4-nwhh), and LTCH Compare (azum-44iv + fp6g-2gsn). SPA routes only — no per-provider static HTML. Rebuild with node scripts/build-postacute-data.js.',
    source: 'CMS Home Health · IRF · LTCH Compare',
  },
  {
    date: 'May 3, 2026',
    title: 'CMS data refreshed to April 2026 release',
    notes: 'Provider Info, health deficiencies, and penalties refreshed to the April 2026 CMS Care Compare release. Penalty coverage now runs through March 2026; deficiency surveys through March 2026. Facility roster updated (25 closures, 11 newly certified). Also corrected a calculation that under-reported serious deficiency counts on some facility pages — counts now reflect the full CMS-published harm/jeopardy citation history.',
    source: 'CMS Provider Info · Health Citations · Penalties',
  },
  {
    date: 'May 3, 2026',
    title: 'Hospice section expansion',
    notes: 'Added per-state hospice directories, chain rollups, and a national investigation hub applying the California State Auditor framework nationally. All hospice downloads remain free.',
    source: 'CMS Hospice',
  },
  {
    date: 'April 29, 2026',
    title: 'Post-acute care hub launched',
    notes: 'Five-setting navigation (SNF · Hospice · Home Health · IRF · LTCH). Hospice section live with 6,943 provider report cards, side-by-side compare, rolling national feed, and the CA State Auditor framework applied nationally.',
    source: 'Site',
  },
  {
    date: 'April 21, 2026',
    title: 'PBJ Q1 + Q2 2025 re-pulled from CMS',
    notes: 'Daily staffing data re-downloaded directly from CMS. Hash-verified. No methodology changes.',
    source: 'CMS Payroll-Based Journal',
  },
  {
    date: 'March 10, 2026',
    title: 'Security audit completed',
    notes: '20-issue audit shipped. Data unchanged.',
    source: 'Infrastructure',
  },
  {
    date: 'March 2, 2026',
    title: 'First post-launch data refresh',
    notes: 'CMS Provider Info Jan 1 2026 snapshot, deficiencies through Dec 2025, penalties through Dec 2025, HCRIS FY2024.',
    source: 'CMS Provider Info · Health Deficiencies · Penalties · HCRIS',
  },
  {
    date: 'February 24, 2026',
    title: 'Site launch',
    notes: '14,699 nursing-home report cards. The Oversight Report goes live, free, with no operator funding. 18 federal datasets integrated.',
    source: 'Site',
  },
];

export default function RefreshLogPage() {
  const currentYear = new Date().getFullYear();
  return (
    <>
      <Helmet>
        <title>Refresh Log | The Oversight Report</title>
        <meta name="description" content="A dated, public record of every CMS data refresh and methodology change on The Oversight Report." />
      </Helmet>

      <div className="pa-home">
        <section className="pa-hero">
          <div className="pa-hero-tagline">Public record · since launch · 2026</div>
          <h1 className="pa-masthead">Refresh Log</h1>
          <div className="pa-masthead-sub">When the data was last updated, by source.</div>
          <hr className="pa-masthead-rule" />
          <p className="pa-hero-sub">
            A dated record of every CMS data refresh, dataset addition, and methodology change since launch.
            Sources refresh on different schedules — provider info quarterly, deficiencies monthly,
            HCRIS cost reports annually.
          </p>
        </section>

        <section style={{ paddingTop: 24, paddingBottom: 80 }}>
          <div style={{ maxWidth: 900, margin: '0 auto', padding: '0 32px' }}>
            {REFRESH_HISTORY.map((entry, i) => (
              <article
                key={i}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #D7E0EA',
                  borderRadius: 12,
                  padding: '24px 28px',
                  marginBottom: 16,
                  boxShadow: '0 1px 2px rgba(0,0,0,.04), 0 2px 6px rgba(29,53,87,.04)',
                }}
              >
                <div style={{
                  fontFamily: '"JetBrains Mono", monospace',
                  fontSize: 11,
                  color: '#64748B',
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  fontWeight: 700,
                  marginBottom: 6,
                }}>
                  {entry.date} · {entry.source}
                </div>
                <h3 style={{
                  fontFamily: '"Source Serif 4", Georgia, serif',
                  fontSize: 22,
                  color: '#1D3557',
                  margin: '0 0 8px',
                  fontWeight: 700,
                }}>
                  {entry.title}
                </h3>
                <p style={{ color: '#334155', margin: 0, fontSize: 14.5, lineHeight: 1.6 }}>
                  {entry.notes}
                </p>
              </article>
            ))}
          </div>
        </section>

        <footer className="pa-footer">
          <div className="pa-footer-inner">
            <span>© {currentYear} DataLink Clinical LLC · oversightreports.com</span>
            <span>Independent. Sourced. Signed.</span>
            <span>
              <Link to="/">Home</Link> · <Link to="/methodology">Methodology</Link> · <Link to="/data-transparency">Data sources</Link>
            </span>
          </div>
        </footer>
      </div>
    </>
  );
}

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { generateComparisonPDF } from '../utils/generateComparisonPDF';
import { checkoutCompareBrief } from '../utils/stripe';
import { compareBriefOfferForCount } from '../utils/compareBriefOffer';
import { track, trackDownload } from '../utils/analytics';
import {
  FREE_REPORT_SIGNUP_BUTTON,
  FREE_REPORT_SIGNUP_LABEL,
  FREE_REPORT_SIGNUP_MISSED,
  captureReportEmail,
  reportListEndpoint,
} from '../utils/reportEmailCapture';
import { FREE_VS_PAID_COPY } from './facilityReportCopy';
import ReportEmailStep from './ReportEmailStep';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
import { CMS_SNF_AS_OF_ISO } from '../data/careSettings';
import {
  cellValue,
  DETAIL_GROUPS,
  FIRST_VIEW_ROWS,
  freshnessLabel,
} from '../utils/compareMetrics';
import { useWatchlist } from '../hooks/useWatchlist';
import { useCompareTray } from '../hooks/useCompareTray';

function MetricSheet({ row, onClose }) {
  if (!row) return null;
  return (
    <div className="wcg-sheet-overlay" onClick={onClose} role="presentation">
      <div
        className="wcg-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wcg-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="wcg-sheet-title">{row.label}</h3>
        <p className="wcg-dir">{row.direction}</p>
        <p>{row.why}</p>
        <p className="wcg-sheet-source">
          Source: CMS Care Compare / Provider Data Catalog.{' '}
          <a href="https://www.medicare.gov/care-compare/" target="_blank" rel="noopener noreferrer">
            Verify on Medicare
          </a>
        </p>
        <button type="button" className="watchlist-compare-cta watchlist-compare-cta--link" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function CompareFacilityCtas({ facility }) {
  const [familyLoading, setFamilyLoading] = useState(false);
  const [familyStepOpen, setFamilyStepOpen] = useState(false);
  const [reportEmail, setReportEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [reportNotice, setReportNotice] = useState('');
  const ccn = facility?.ccn || '';

  const downloadFamilyReport = () => {
    if (!facility || familyLoading) return;
    trackDownload('family', {
      ccn,
      state: facility.state,
      report: 'family',
      placement: 'watchlist-compare',
      composite_score: String(facility.composite || ''),
    }, 'Free-PDF-Download');
    setFamilyLoading(true);
    setTimeout(async () => {
      try {
        const { generatePDF } = await import('../utils/generatePDF');
        generatePDF(facility);
      } catch (err) {
        console.error('Family Report PDF failed:', err);
        alert('Failed to generate report. Please try again.');
      } finally {
        setFamilyLoading(false);
      }
    }, 100);
  };

  const requestFamilyReport = () => {
    if (!facility || familyLoading) return;
    setReportNotice('');
    setFamilyStepOpen(true);
  };

  const submitReportEmail = async (e) => {
    e.preventDefault();
    const value = reportEmail.trim();
    if (!EMAIL_RE.test(value)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    setEmailError('');
    setEmailSubmitting(true);
    let saved = false;
    try {
      const result = await captureReportEmail(value, {
        subject: 'Family Report download — Oversight updates signup',
        source: 'family-report-download',
        ccn,
        facility: facility?.name || '',
        state: facility?.state || '',
        placement: 'watchlist-compare',
      });
      saved = Boolean(result?.ok);
    } catch {
      saved = false;
    } finally {
      setEmailSubmitting(false);
    }
    setFamilyStepOpen(false);
    setReportNotice(saved ? '' : FREE_REPORT_SIGNUP_MISSED);
    downloadFamilyReport();
  };

  return (
    <div className="watchlist-compare-ctas">
      <p className="watchlist-compare-ctas-line">
        <span>{FREE_VS_PAID_COPY.free}</span>
        <span> for this home. The </span>
        <span>{FREE_VS_PAID_COPY.paid}</span>
        <span> stays on the facility page.</span>
      </p>
      <button
        type="button"
        className="watchlist-compare-cta watchlist-compare-cta--free"
        onClick={requestFamilyReport}
        disabled={familyLoading}
        aria-label={`Download Family Report (Free) for ${facility.name}`}
      >
        {familyLoading ? 'Generating…' : 'Download Family Report (Free)'}
      </button>
      {familyStepOpen && (
        <ReportEmailStep
          email={reportEmail}
          onEmailChange={setReportEmail}
          error={emailError}
          onSubmit={submitReportEmail}
          submitting={emailSubmitting}
          label={FREE_REPORT_SIGNUP_LABEL}
          submitLabel={FREE_REPORT_SIGNUP_BUTTON}
          submittingLabel="Downloading…"
        />
      )}
      {reportNotice && !familyStepOpen ? (
        <p className="watchlist-compare-ctas-line" role="status">{reportNotice}</p>
      ) : null}
      <Link to={`/facility/${ccn}`} className="watchlist-compare-cta watchlist-compare-cta--link">
        View full report
      </Link>
    </div>
  );
}

function CompareOffer({
  compact = false,
  count,
  offer,
  snapLoading,
  onFreeDownload,
  onBuy,
}) {
  const priceLabel = offer ? `Get Compare Brief — $${offer.price}` : 'Get Compare Brief';
  const [briefStepOpen, setBriefStepOpen] = useState(false);
  const [briefEmail, setBriefEmail] = useState('');
  const [briefEmailError, setBriefEmailError] = useState('');
  const [briefSubmitting, setBriefSubmitting] = useState(false);
  const emailCaptureEnabled = Boolean(reportListEndpoint());

  // Lightweight capture before the Stripe redirect, same rule as the free
  // report: fire-and-forget only, checkout proceeds either way.
  const requestBuy = () => {
    if (!emailCaptureEnabled) {
      onBuy();
      return;
    }
    setBriefStepOpen(true);
  };

  const submitBriefEmail = async (e) => {
    e.preventDefault();
    const value = briefEmail.trim();
    if (!EMAIL_RE.test(value)) {
      setBriefEmailError('Please enter a valid email address.');
      return;
    }
    setBriefEmailError('');
    setBriefSubmitting(true);
    try {
      await captureReportEmail(value, {
        subject: 'Compare Brief checkout started — email capture',
        source: 'compare-brief-checkout',
        product: count === 3 ? 'Compare Brief 3' : 'Compare Brief 2',
        placement: 'watchlist-compare',
      });
    } catch {
      // Capture is fire-and-forget — checkout proceeds either way.
    } finally {
      setBriefSubmitting(false);
    }
    setBriefStepOpen(false);
    onBuy();
  };

  return (
    <div className={`watchlist-compare-offer${compact ? ' watchlist-compare-offer--compact' : ''}`}>
      {compact ? null : (
        <>
          <p className="watchlist-compare-offer-copy">
            Make sense of the differences before you visit. Get one PDF with a side-by-side decision page, questions tailored to these homes, and space for your notes.
          </p>
          <p className="watchlist-compare-offer-note">
            The free comparison does not require an email or payment. A Compare Brief is one combined PDF ($49 for 2 homes or $69 for 3 homes), not a stack of $29 Facility Briefs.
          </p>
        </>
      )}
      <button
        type="button"
        className="watchlist-compare-cta watchlist-compare-cta--free"
        onClick={onFreeDownload}
        disabled={snapLoading}
        aria-label={`Download free comparison of ${count} homes`}
      >
        {snapLoading ? 'Generating…' : 'Download free comparison'}
      </button>
      <button
        type="button"
        className="watchlist-compare-cta watchlist-compare-cta--outline"
        onClick={requestBuy}
        aria-label={priceLabel}
      >
        {priceLabel}
      </button>
      {briefStepOpen && (
        <ReportEmailStep
          email={briefEmail}
          onEmailChange={setBriefEmail}
          error={briefEmailError}
          onSubmit={submitBriefEmail}
          submitting={briefSubmitting}
          label="Email me my brief and occasional Oversight updates."
          submitLabel="Continue to checkout"
        />
      )}
      <Link
        to="/compare-brief-sample"
        className="watchlist-compare-sample"
        onClick={() => track('compare_brief_sample_opened', { placement: 'watchlist-compare', home_count: count })}
      >
        See sample
      </Link>
    </div>
  );
}

function CompareGrid({ facilities, rows, onExplain }) {
  return (
    <div
      className="wcg-wrap"
      style={{ '--compare-count': facilities.length }}
    >
      {facilities.length > 2 && (
        <p className="watchlist-compare-scroll-cue" aria-hidden="true">
          Swipe to see the next home →
        </p>
      )}
      <div className="wcg" role="table" aria-label="Side-by-side facility comparison">
        <div className="wcg-corner" role="columnheader">Metric</div>
        {facilities.map((facility) => (
          <div key={facility.ccn} className="wcg-head" role="columnheader">
            <div className="wcg-head-name">{facility.name}</div>
            <div className="wcg-head-meta">{facility.city}, {facility.state}</div>
          </div>
        ))}
        {rows.map((row) => (
          <CompareRow key={row.id} row={row} facilities={facilities} onExplain={onExplain} />
        ))}
      </div>
    </div>
  );
}

function CompareRow({ row, facilities, onExplain }) {
  return (
    <>
      <div className="wcg-label" role="rowheader">
        <button type="button" className="wcg-label-btn" onClick={() => onExplain(row)}>
          <span>{row.label}</span>
          <span className="wcg-dir">{row.direction}</span>
        </button>
      </div>
      {facilities.map((facility) => (
        <div key={`${row.id}-${facility.ccn}`} className="wcg-cell" role="cell">
          {cellValue(row, facility)}
        </div>
      ))}
    </>
  );
}

export function WatchlistCompareView({ facilities, onChangeHomes, dataAsOf = CMS_SNF_AS_OF_ISO }) {
  const { isWatched, addFacility, removeFacility } = useWatchlist();
  const { remove } = useCompareTray();
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const [sheetRow, setSheetRow] = useState(null);
  const [snapLoading, setSnapLoading] = useState(false);
  const homes = useMemo(() => (facilities || []).filter(Boolean).slice(0, 3), [facilities]);

  if (!homes.length) return null;

  const asOf = freshnessLabel(dataAsOf);
  const count = homes.length;
  const offer = compareBriefOfferForCount(count);

  const downloadComparison = () => {
    if (snapLoading) return;
    trackDownload('compare-snapshot', {
      report: 'compare-snapshot',
      placement: 'watchlist-compare',
      count: String(count),
    }, 'Free-PDF-Download');
    setSnapLoading(true);
    setTimeout(() => {
      try {
        generateComparisonPDF(homes, { dataAsOf });
      } catch (err) {
        console.error('Comparison PDF failed:', err);
        alert('Failed to generate comparison. Please try again.');
      } finally {
        setSnapLoading(false);
      }
    }, 100);
  };

  const buyCompareBrief = () => {
    const ccns = homes.map((facility) => facility.ccn);
    if (typeof window !== 'undefined' && window.plausible) {
      window.plausible('Compare-Brief-Checkout', {
        props: {
          placement: 'watchlist-compare',
          count: String(count),
          product: offer?.product || '',
          price: String(offer?.price || ''),
        },
      });
    }
    checkoutCompareBrief(ccns, { placement: 'watchlist-compare' });
  };

  const toggleGroup = (id) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="watchlist-compare-view" id="compare-results">
      <div className="watchlist-compare-view-head">
        <h2 className="watchlist-compare-title">Side-by-side comparison</h2>
        <p className="watchlist-compare-lede">
          Same public CMS facts for {count} home{count === 1 ? '' : 's'}. Updated {asOf}.
          Saving a home is separate from this comparison.
        </p>
        <p className="watchlist-compare-fresh">
          CMS data as of {asOf} ·{' '}
          <a href="https://data.cms.gov/provider-data/topics/nursing-homes" target="_blank" rel="noopener noreferrer">
            Source: CMS Provider Data Catalog
          </a>
        </p>
        {onChangeHomes && (
          <button type="button" className="watchlist-compare-change" onClick={onChangeHomes}>
            Change which homes
          </button>
        )}
      </div>

      <div className="wcg-head-actions">
        {homes.map((facility) => {
          const saved = isWatched(facility.ccn);
          return (
            <div key={facility.ccn} className="wcg-head-action">
              <button
                type="button"
                className={`watchlist-compare-check${saved ? ' watchlist-compare-check--on' : ''}`}
                onClick={() => (saved ? removeFacility(facility.ccn) : addFacility(facility.ccn, facility.name))}
              >
                {saved ? 'Saved' : 'Save'}
              </button>
              <button
                type="button"
                className="watchlist-compare-check"
                onClick={() => remove(facility.ccn)}
                aria-label={`Remove ${facility.name} from compare`}
              >
                Remove
              </button>
            </div>
          );
        })}
      </div>

      <CompareGrid facilities={homes} rows={FIRST_VIEW_ROWS} onExplain={setSheetRow} />

      <CompareOffer
        count={count}
        offer={offer}
        snapLoading={snapLoading}
        onFreeDownload={downloadComparison}
        onBuy={buyCompareBrief}
      />

      <div className="wcg-accordions">
        {DETAIL_GROUPS.map((group) => {
          const open = openGroups.has(group.id);
          return (
            <section key={group.id} className="wcg-acc">
              <button
                type="button"
                className="wcg-acc-head"
                aria-expanded={open}
                onClick={() => toggleGroup(group.id)}
              >
                <span>
                  <strong>{group.title}</strong>
                  <span className="wcg-acc-blurb">{group.blurb}</span>
                </span>
                <span className="wcg-acc-count">
                  {group.rows.length} more measure{group.rows.length === 1 ? '' : 's'}
                </span>
              </button>
              {open && (
                <CompareGrid facilities={homes} rows={group.rows} onExplain={setSheetRow} />
              )}
            </section>
          );
        })}
      </div>

      <div className="watchlist-compare-briefs" id="compare-briefs">
        <p className="watchlist-compare-upgrade">
          Each home still has a free Family Report. The $29 Facility Brief stays on that home&apos;s page. The free comparison stays available.
        </p>
        <div className="watchlist-compare-table-ctas">
          {homes.map((facility) => (
            <div key={facility.ccn} className="watchlist-compare-table-cta-col">
              <p className="watchlist-compare-table-cta-name">{facility.name}</p>
              <CompareFacilityCtas facility={facility} />
            </div>
          ))}
        </div>
      </div>

      <div className="watchlist-compare-actionbar">
        <CompareOffer
          compact
          count={count}
          offer={offer}
          snapLoading={snapLoading}
          onFreeDownload={downloadComparison}
          onBuy={buyCompareBrief}
        />
      </div>

      <MetricSheet row={sheetRow} onClose={() => setSheetRow(null)} />
    </div>
  );
}

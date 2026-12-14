import { useState } from 'react';
import { generatePDF } from '../utils/generatePDF';
import { checkoutSingleReport } from '../utils/stripe';
import { trackDownload } from '../utils/analytics';
import {
  FREE_REPORT_SIGNUP_BUTTON,
  FREE_REPORT_SIGNUP_LABEL,
  FREE_REPORT_SIGNUP_MISSED,
  captureReportEmail,
  reportListEndpoint,
} from '../utils/reportEmailCapture';
import { CONTACT_EMAIL, CONTACT_MAILTO } from '../data/contact';
import { FREE_VS_PAID_COPY } from './facilityReportCopy';
import ReportEmailStep from './ReportEmailStep';
import '../styles/facility-downloads.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export { FREE_VS_PAID_COPY };

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function facilityCcn(facility) {
  return facility?.ccn || facility?.provider_number || '';
}

function useFacilityReportActions(facility, nearbyFacilities, allFacilities, antipsychoticData, placement, dataAsOf) {
  const [familyLoading, setFamilyLoading] = useState(false);
  const [familyStepOpen, setFamilyStepOpen] = useState(false);
  const [reportEmail, setReportEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [reportNotice, setReportNotice] = useState('');
  const [briefStepOpen, setBriefStepOpen] = useState(false);
  const [briefEmail, setBriefEmail] = useState('');
  const [briefEmailError, setBriefEmailError] = useState('');
  const [briefSubmitting, setBriefSubmitting] = useState(false);
  // The email step only appears when the list form is configured. Without
  // it, the download works exactly as before — no email collected nowhere.
  const emailCaptureEnabled = Boolean(reportListEndpoint());

  const trackEvent = (name, props) => {
    if (typeof window !== 'undefined' && window.plausible) {
      window.plausible(name, { props });
    }
  };

  const downloadFamilyReport = () => {
    if (!facility || familyLoading) return;
    trackDownload('family', {
      ccn: facilityCcn(facility),
      state: facility.state,
      report: 'family',
      placement,
      composite_score: String(facility.composite || ''),
    }, 'Free-PDF-Download');
    setFamilyLoading(true);
    setTimeout(() => {
      try {
        const doc = generatePDF(facility, { nearbyFacilities, allFacilities, antipsychoticData, dataAsOf, returnDoc: true });
        const cleanName = String(facility.name || 'Facility').replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
        const ccn = facilityCcn(facility);
        doc.save(`Family_Report_${cleanName}${ccn ? `_${ccn}` : ''}.pdf`);
      } catch (err) {
        console.error('Family Report PDF failed:', err);
        alert('Failed to generate report. Please try again.');
      } finally {
        setFamilyLoading(false);
      }
    }, 100);
  };

  // One address, then the PDF downloads on this device. A missing list
  // form or a failed post does not block the download and does not
  // promise an emailed copy.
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
        ccn: facilityCcn(facility),
        facility: facility?.name || '',
        state: facility?.state || '',
        placement,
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

  const familyEmailStep = familyStepOpen ? (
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
  ) : null;

  const familyNotice = reportNotice && !familyStepOpen ? (
    <p className="fd-sent-note" role="status">{reportNotice}</p>
  ) : null;

  const buyFacilityBrief = () => {
    if (!facility) return;
    const ccn = facilityCcn(facility);
    if (!ccn) {
      alert('This facility is missing a CMS ID, so checkout cannot start. Please try another facility or contact support.');
      return;
    }
    trackEvent('Facility-Brief-Checkout', {
      ccn,
      state: facility.state,
      placement,
      composite_score: String(facility.composite || ''),
    });
    checkoutSingleReport(ccn, { placement });
  };

  // Same lightweight capture before the paid checkout redirect: it catches
  // buyers who start checkout but never finish (Stripe still collects the
  // payer email at checkout itself). Best-effort only — a failed or
  // unconfigured post never blocks a paying customer.
  const requestFacilityBrief = () => {
    if (!facility) return;
    if (!emailCaptureEnabled) {
      buyFacilityBrief();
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
        subject: 'Facility Brief checkout started — email capture',
        source: 'facility-brief-checkout',
        product: 'Facility Brief',
        ccn: facilityCcn(facility),
        facility: facility?.name || '',
        state: facility?.state || '',
        placement,
      });
    } catch {
      // Capture is fire-and-forget — checkout proceeds either way.
    } finally {
      setBriefSubmitting(false);
    }
    setBriefStepOpen(false);
    buyFacilityBrief();
  };

  const briefEmailStep = briefStepOpen ? (
    <ReportEmailStep
      email={briefEmail}
      onEmailChange={setBriefEmail}
      error={briefEmailError}
      onSubmit={submitBriefEmail}
      submitting={briefSubmitting}
      label="Email me my brief and occasional Oversight updates."
      submitLabel="Continue to checkout"
    />
  ) : null;

  return {
    familyLoading,
    downloadFamilyReport,
    buyFacilityBrief,
    requestFamilyReport,
    familyEmailStep,
    familyNotice,
    requestFacilityBrief,
    briefEmailStep,
  };
}

const MEDICARE_COMPARE = 'https://www.medicare.gov/care-compare/';

/** Compact sticky Downloads rail — two primary CTAs only. */
export function FacilityCtaRail({
  facility,
  nearbyFacilities = [],
  allFacilities = [],
  antipsychoticData = null,
  dataAsOf = null,
}) {
  const {
    familyLoading,
    requestFamilyReport,
    familyEmailStep,
    familyNotice,
    requestFacilityBrief,
    briefEmailStep,
  } = useFacilityReportActions(
    facility,
    nearbyFacilities,
    allFacilities,
    antipsychoticData,
    'cta-rail',
    dataAsOf
  );

  return (
    <aside className="fp-cta-rail" aria-label="Downloads">
      <div className="fp-cta-rail-card">
        <h2 className="fp-cta-rail-title">Downloads</h2>
        <p className="fp-cta-compare">
          <span className="fp-cta-compare-free">{FREE_VS_PAID_COPY.free}</span>
          <span className="fp-cta-compare-sep" aria-hidden="true">·</span>
          <span className="fp-cta-compare-paid">{FREE_VS_PAID_COPY.paid}</span>
        </p>
        <p className="fp-cta-rail-note">Everything on this page is free to browse. PDFs below are optional.</p>

        <div className="fp-cta-actions">
          <div className="fp-cta-item">
            <div className="fp-cta-item-kicker">1 · Family Report · Free</div>
            <p className="fp-cta-item-desc">1-page plain-language summary for families.</p>
            <button
              type="button"
              className="fp-cta-btn fp-cta-btn--free"
              onClick={requestFamilyReport}
              disabled={familyLoading}
              aria-label="Download Family Report (Free)"
            >
              {familyLoading ? 'Generating…' : (
                <>
                  <DownloadIcon />
                  Download Family Report (Free)
                </>
              )}
            </button>
            {familyEmailStep}
            {familyNotice}
          </div>

          <div className="fp-cta-item fp-cta-item--paid">
            <div className="fp-cta-item-kicker">2 · Facility Brief · $29</div>
            <ul className="fp-cta-item-bullets">
              <li>Scannable brief (not a text wall)</li>
              <li>Inspection story · visit checklist · worksheet</li>
              <li>Same public facts — packaged to share</li>
            </ul>
            <button
              type="button"
              className="fp-cta-btn fp-cta-btn--paid"
              onClick={requestFacilityBrief}
              aria-label="Buy Facility Brief ($29)"
            >
              Buy Facility Brief ($29)
            </button>
            {briefEmailStep}
          </div>
        </div>

        <p className="fp-cta-support">
          Questions about a report?{' '}
          <a href={CONTACT_MAILTO}>Email {CONTACT_EMAIL}</a>
        </p>

        <p className="fp-cta-disclaimer">
          Always verify on <a href={MEDICARE_COMPARE} target="_blank" rel="noopener noreferrer">Medicare Care Compare</a>.
          Not affiliated with or endorsed by HHS/CMS.
        </p>
      </div>
    </aside>
  );
}

/**
 * Plain closing line at the very bottom of a facility page. Same Brief
 * checkout flow as the CTA rail and downloads section (email step, then
 * checkoutSingleReport) — just a quieter surface for readers who reach
 * the end of the page without using the buttons higher up.
 */
export function FacilityBriefFooterLine({
  facility,
  nearbyFacilities = [],
  allFacilities = [],
  antipsychoticData = null,
  dataAsOf = null,
}) {
  const { requestFacilityBrief, briefEmailStep } = useFacilityReportActions(
    facility,
    nearbyFacilities,
    allFacilities,
    antipsychoticData,
    'page-bottom',
    dataAsOf
  );

  if (!facility) return null;

  return (
    <div className="fp-brief-line">
      <p className="fp-brief-line-text">
        Want the full picture? Get the $29 Facility Brief for this home.
      </p>
      <button
        type="button"
        className="fp-brief-line-btn"
        onClick={requestFacilityBrief}
        aria-label="Buy Facility Brief ($29)"
      >
        Buy Facility Brief ($29)
      </button>
      {briefEmailStep}
    </div>
  );
}

export default function FacilityDownloads({
  facility,
  nearbyFacilities = [],
  allFacilities = [],
  antipsychoticData = null,
  dataAsOf = null,
}) {
  const {
    familyLoading,
    requestFamilyReport,
    familyEmailStep,
    familyNotice,
    requestFacilityBrief,
    briefEmailStep,
  } = useFacilityReportActions(
    facility,
    nearbyFacilities,
    allFacilities,
    antipsychoticData,
    'downloads-section',
    dataAsOf
  );

  return (
    <div className="section" id="s-downloads">
      <div className="section-header-row">
        <div className="section-number">10</div>
        <div className="section-title">Take this with you</div>
      </div>
      <p className="section-subtitle">All facility data on this page is free. Optional PDFs if you want a copy to share.</p>

      <div className="fd-grid">
        <div className="fd-card fd-card--family">
          <div className="fd-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </div>
          <div className="fd-title">Family Report</div>
          <div className="fd-audience">Free · for families · plain-language</div>
          <p className="fd-desc">A short summary you can read before a visit or share with relatives. Same public CMS facts as this page.</p>
          <ul className="fd-bullets">
            <li>CMS stars and key alerts</li>
            <li>Bottom line in plain English</li>
            <li>Watch-fors and visit questions</li>
            <li>Soft link to the $29 Facility Brief</li>
          </ul>
          <button
            type="button"
            className="fd-btn"
            onClick={requestFamilyReport}
            disabled={familyLoading}
            aria-label="Download Family Report (Free)"
          >
            {familyLoading ? (
              <span>Generating…</span>
            ) : (
              <>
                <DownloadIcon />
                Download Family Report (Free)
              </>
            )}
          </button>
          {familyEmailStep}
          {familyNotice}
        </div>

        <div className="fd-card fd-card--brief">
          <div className="fd-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </div>
          <div className="fd-title">Facility Brief</div>
          <div className="fd-audience">$29 · printable · for families</div>
          <p className="fd-desc">A printable brief of this facility’s public record — decision snapshot, inspection story, staffing hours, and a visit checklist with answer lines.</p>
          <ul className="fd-bullets">
            <li>Decision snapshot and inspection story</li>
            <li>Staffing hours per resident day (HPRD)</li>
            <li>Visit checklist with blank answer lines</li>
            <li>Nearby comparison + decision worksheet</li>
          </ul>
          <button
            type="button"
            className="fd-btn fd-btn--paid"
            onClick={requestFacilityBrief}
            aria-label="Buy Facility Brief ($29)"
          >
            Buy Facility Brief ($29)
          </button>
          {briefEmailStep}
        </div>
      </div>

      <p className="fd-support">
        Questions about a report?{' '}
        <a href={CONTACT_MAILTO}>Email {CONTACT_EMAIL}</a>
      </p>
    </div>
  );
}

import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { HubSearch } from '../components/HubSearch';
import { focusHubWhere } from '../utils/focusHubWhere';
import { StickyFamilyActions } from '../components/StickyFamilyActions';
import { AfterCareHomeLink } from '../components/afterCare/AfterCareHomeLink';
import { CareAtHomeHomeLink } from '../components/careAtHome/CareAtHomeHomeLink';
import { getCareSetting } from '../data/careSettings';
import { useEffect, useState } from 'react';
import '../styles/family-ia.css';

export default function PostAcuteHomePage() {
  const [showSticky, setShowSticky] = useState(false);
  const snf = getCareSetting('snf');

  useEffect(() => {
    function onScroll() {
      setShowSticky(window.scrollY > 280);
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <Helmet>
        <title>Look up any facility | The Oversight Report</title>
        <meta
          name="description"
          content="Look up skilled nursing, hospice, home health, inpatient rehab, and long-term acute care. Independent CMS public data. Free to search. Not a referral broker."
        />
        <link rel="canonical" href="https://www.oversightreports.com/" />
      </Helmet>

      <div className="ia-page ia-hub">
        <section className="ia-hub-hero" aria-labelledby="ia-hub-heading">
          <p className="ia-eyebrow">
            Independent · CMS public data
            <span className="ia-eyebrow-sep" aria-hidden="true"> · </span>
            <span className="ia-eyebrow-tail">Free to look up</span>
          </p>
          <h1 id="ia-hub-heading">Look up any facility. Get the facts.</h1>
          <p className="ia-hub-sub">
            Nursing homes, hospice, home health, rehab, and long-term acute care — one search, same playbook.
          </p>
          <HubSearch initialSettingId="snf" />
          <p className="ia-product-strip">
            <Link to="/facility/675408">Free Family Report for any home</Link>
            <span className="ia-strip-sep" aria-hidden="true"> · </span>
            <Link to="/pricing">$29 Facility Brief</Link>
            <span className="ia-strip-sep" aria-hidden="true"> · </span>
            <Link to="/watchlist">Compare 2 to 3 homes, $49</Link>
          </p>
        </section>

        <section className="ia-hub-below" aria-label="What you get">
          <div className="ia-mini">
            <h2>Free full pages</h2>
            <p>Inspections, staffing, fines, ownership — sourced from CMS, with as-of dates.</p>
          </div>
          <div className="ia-mini">
            <h2>$29 Facility Brief</h2>
            <p>Printable family PDF when you want something to take on a visit.</p>
          </div>
          <div className="ia-mini">
            <h2>Not a referral broker</h2>
            <p>No advisor forms or paid “best match.” Independent facts only.</p>
          </div>
        </section>

        <section className="ia-preview" aria-label="See what you get">
          <div className="ia-preview-copy">
            <h2>See what you get</h2>
            <p>
              A real Family Report, generated from CMS records for a nursing home in
              Overton, Texas. The same one-page summary — stars, fines, inspection
              flags, and questions to ask on a visit — is free for every home on this site.
            </p>
            <p className="ia-preview-links">
              <Link to="/facility/675408">Get this home&rsquo;s free report →</Link>
              <span aria-hidden="true"> · </span>
              <Link to="/pricing">See the $29 Facility Brief</Link>
            </p>
          </div>
          <Link to="/facility/675408" className="ia-preview-figure">
            <img
              src="/images/family-report-preview.jpg"
              alt="Family Report for Avir at Overton, a nursing home in Overton, Texas — CMS star ratings, $340,621 in fines, 13 Immediate Jeopardy citations, and questions to ask on a visit"
              loading="lazy"
            />
          </Link>
        </section>

        <AfterCareHomeLink />
        <CareAtHomeHomeLink />

        <StickyFamilyActions
          visible={showSticky}
          primaryLabel="Search"
          secondaryLabel="Browse by state"
          onPrimary={focusHubWhere}
          secondaryTo={`${snf.route}#browse-states`}
        />
      </div>
    </>
  );
}

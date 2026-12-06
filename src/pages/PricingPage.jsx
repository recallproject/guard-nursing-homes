import { useEffect, useRef } from 'react';
import { Helmet } from 'react-helmet-async';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useNavigate } from 'react-router-dom';
import '../styles/design.css';
import { track, trackCheckoutStarted } from '../utils/analytics';
import '../styles/pricing.css';

gsap.registerPlugin(ScrollTrigger);

const tiers = [
  {
    name: 'Free Reports',
    price: '$0',
    period: 'forever',
    description: 'For families and attorneys',
    badge: 'ALWAYS FREE',
    features: [
      'Family Report — plain-language safety summary',
      'Browse all facility data with no paywall',
      'All 14,699 Medicare-certified facilities covered',
      'Downloadable Family Report PDF, no login, no email gate',
      'Computed from public CMS federal data',
    ],
    cta: 'Find Your Facility →',
    ctaLink: '/skilled-nursing',
    ctaType: 'primary',
  },
  {
    name: 'Facility Brief',
    price: '$29',
    period: 'one-time',
    description: 'The full decision packet for one facility',
    features: [
      'Everything in the free Family Report, in depth',
      'Full 9-page PDF on the facility you choose',
      'Inspection history, staffing, fines, and quality measures',
      'Plain-language explanation of what the record means',
      'Secure checkout through Stripe',
    ],
    cta: 'Get the Facility Brief →',
    ctaLink: 'https://buy.stripe.com/00wfZh5Z63m53DubNR0x204',
    ctaType: 'secondary',
    product: 'facility_brief',
  },
  {
    name: 'Compare Brief — 2 Homes',
    price: '$49',
    period: 'one-time',
    description: 'Two facilities, side by side',
    features: [
      'One combined PDF for 2 homes on your compare tray',
      'Side-by-side decision page',
      'Questions tailored to these homes',
      'Space for your visit notes',
      'The free comparison stays free — this is the deeper read',
    ],
    cta: 'Compare 2 Homes →',
    ctaLink: '/watchlist',
    ctaType: 'secondary',
    product: 'compare_brief_2',
  },
  {
    name: 'Compare Brief — 3 Homes',
    price: '$69',
    period: 'one-time',
    description: 'Three facilities, side by side',
    features: [
      'One combined PDF for 3 homes on your compare tray',
      'Side-by-side decision page',
      'Questions tailored to these homes',
      'Space for your visit notes',
      'The free comparison stays free — this is the deeper read',
    ],
    cta: 'Compare 3 Homes →',
    ctaLink: '/watchlist',
    ctaType: 'secondary',
    product: 'compare_brief_3',
  },
];

export default function PricingPage() {
  const navigate = useNavigate();
  const heroRef = useRef(null);
  const gridRef = useRef(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    window.plausible && window.plausible('Pricing-Page-View');
    track('pricing_viewed');
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      // Hero title animation
      gsap.fromTo('.pricing-hero h1',
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }
      );

      gsap.fromTo('.pricing-hero p',
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.6, delay: 0.2, ease: 'power3.out' }
      );

      gsap.fromTo('.pricing-mission',
        { opacity: 0, y: 15 },
        { opacity: 1, y: 0, duration: 0.6, delay: 0.25, ease: 'power3.out' }
      );

      // Pricing cards — use from() so CSS default (opacity:1) is the fallback if animation fails
      gsap.from('.pricing-card',
        { opacity: 0, y: 40, duration: 0.7, stagger: 0.1, delay: 0.1, ease: 'power3.out', clearProps: 'all' }
      );

      // Academic section — animate on mount instead of scroll to avoid staying invisible
      gsap.from('.pricing-academic',
        { opacity: 0, y: 30, duration: 0.6, delay: 0.5, ease: 'power3.out', clearProps: 'all' }
      );

      // Transparency section
      gsap.from('.pricing-transparency',
        { opacity: 0, y: 30, duration: 0.6, delay: 0.6, ease: 'power3.out', clearProps: 'all' }
      );
    }, heroRef);

    return () => ctx.revert();
  }, []);

  const handleCtaClick = (tier) => {
    if (tier.ctaLink === '/' || tier.ctaLink === '/skilled-nursing' || tier.ctaLink === '/watchlist') {
      navigate(tier.ctaLink);
    } else if (tier.ctaLink === '/evidence') {
      navigate('/evidence-sample');
    } else if (tier.ctaLink) {
      const leave = async () => {
        if (/^https:\/\/buy\.stripe\.com\//i.test(tier.ctaLink)) {
          const amount = Number(String(tier.price || '').replace(/[^0-9.]/g, ''));
          try {
            await trackCheckoutStarted({
              product: tier.product || 'pricing_plan',
              price: Number.isFinite(amount) ? amount : undefined,
              placement: 'pricing',
            });
          } catch {
            // Continue to Stripe if analytics fails.
          }
        }
        window.location.href = tier.ctaLink;
      };
      leave();
    }
  };

  return (
    <div className="pricing-page" ref={heroRef}>
      <Helmet>
        <title>Pricing — Evidence Packages & Professional Plans | The Oversight Report</title>
        <meta name="description" content="Nursing home evidence packages for families and attorneys. Professional monitoring tools for journalists and care managers." />
        <link rel="canonical" href="https://www.oversightreports.com/pricing" />
      </Helmet>
      {/* Hero Section */}
      <section className="pricing-hero">
        <div className="container-narrow">
          <h1>Safety Data for Every Need</h1>
          <p className="pricing-subtitle">
            From families researching a single facility to institutions managing entire networks.
            Choose the plan that fits your mission.
          </p>

          <div className="pricing-mission">
            <p>
              Safety data is always free. Every family deserves to know if a nursing home is safe — that will never be behind a paywall. Professional analysis tools fund this mission. No ads. No industry money. Just families and professionals who believe in transparency.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing Grid */}
      <section className="pricing-grid-section">
        <div className="container-wide">
          <div className="pricing-grid" ref={gridRef}>
            {tiers.map((tier) => {
              const cardClass = tier.badge ? 'pricing-card-featured' : '';

              return (
                <div
                  key={tier.name}
                  className={`pricing-card ${cardClass}`}
                >
                  {tier.badge && <div className="pricing-badge">{tier.badge}</div>}

                  <div className="pricing-card-header">
                    <h3 className="pricing-tier-name">{tier.name}</h3>
                    <p className="pricing-tier-description">{tier.description}</p>
                  </div>

                  <div className="pricing-price">
                    <div className="pricing-price-amount">
                      <span className="pricing-price-currency">{tier.price}</span>
                      <span className="pricing-price-period">/{tier.period}</span>
                    </div>
                  </div>

                  <button
                    className={`btn ${
                      tier.ctaType === 'primary' ? 'btn-primary' : 'btn-secondary'
                    } pricing-cta`}
                    onClick={(e) => { e.stopPropagation(); track('pricing_cta_clicked', { tier: tier.name, price: tier.price }); handleCtaClick(tier); }}
                  >
                    {tier.cta}
                  </button>

                  <ul className="pricing-features">
                    {tier.inherits && (
                      <li className="pricing-feature pricing-feature-inherits">
                        <span className="pricing-feature-text">{tier.inherits}</span>
                      </li>
                    )}
                    {tier.features.map((feature, idx) => (
                      <li key={idx} className="pricing-feature">
                        <span className="pricing-feature-check">✓</span>
                        <span className="pricing-feature-text">{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why this is free — consolidated trust + support block */}
      <section className="pricing-transparency">
        <div className="container-narrow">
          <div className="pricing-transparency-quote">
            <p>
              &ldquo;Safety data should be free — and it is. Every report card, every Family Report,
              every state page. No ads, and no facility or industry sponsors — nothing a facility
              pays can change how its record reads here.
              I charge for packaged briefs and the time I spend reviewing a facility&rsquo;s record as a clinician,
              and a few caregiver product links in After Care earn a small commission.&rdquo;
            </p>
          </div>
          <div className="pricing-author">
            <div className="pricing-author-name">— Robert Benard, NP</div>
            <div className="pricing-author-title">Founder, DataLink Clinical LLC</div>
          </div>

          <div className="pricing-support-row">
            <div className="pricing-support-item">
              <h4>Academic Access</h4>
              <p>Researchers with a .edu email can request bulk data access. Cite The Oversight Report in your methodology.</p>
              <a
                href="mailto:contact@oversightreports.com?subject=Academic Access Request"
                className="pricing-support-link"
              >
                contact@oversightreports.com →
              </a>
            </div>
            <div className="pricing-support-item">
              <h4>Support the Project</h4>
              <p>If this helped you or someone you love, consider supporting the work. Optional, never required.</p>
              <a
                href="https://ko-fi.com/oversightreports"
                target="_blank"
                rel="noopener noreferrer"
                className="pricing-support-link"
              >
                Support on Ko-fi →
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

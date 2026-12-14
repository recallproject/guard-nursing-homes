import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  COOKIE_SETTINGS_EVENT,
  getCookieConsent,
  setCookieConsent,
} from '../utils/consent';
import '../styles/cookie-consent.css';

/**
 * Cookie consent banner. Shows on a first visit (no stored choice) and
 * again whenever the footer "Cookie settings" link fires
 * COOKIE_SETTINGS_EVENT. Accepting loads the gated trackers (PostHog +
 * Meta Pixel) immediately via window.oversightLoadTrackers; declining
 * means they never load, and declining after an earlier accept stops
 * their capture in this tab as well (see setCookieConsent).
 */
export function CookieConsent() {
  const [visible, setVisible] = useState(() => !getCookieConsent());
  const [hasChoice, setHasChoice] = useState(() => Boolean(getCookieConsent()));
  const bannerRef = useRef(null);
  const focusOnOpenRef = useRef(false);

  useEffect(() => {
    const reopen = () => {
      setHasChoice(Boolean(getCookieConsent()));
      focusOnOpenRef.current = true;
      setVisible(true);
    };
    window.addEventListener(COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  // While the banner is up, lift the other fixed bottom elements (Ask
  // Oversight pill/panel, save toast) above it via a body class, and
  // move focus into the banner when it was reopened from the footer so
  // keyboard and screen-reader users land on it.
  useEffect(() => {
    if (!visible) return undefined;
    document.body.classList.add('cookie-consent-open');
    if (focusOnOpenRef.current) {
      focusOnOpenRef.current = false;
      bannerRef.current?.focus();
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && getCookieConsent()) setVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('cookie-consent-open');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible]);

  if (!visible) return null;

  const choose = (value) => {
    setCookieConsent(value);
    setHasChoice(true);
    setVisible(false);
  };

  return (
    <div
      className="cookie-consent"
      role="region"
      aria-label="Cookie consent"
      ref={bannerRef}
      tabIndex={-1}
    >
      <p className="cookie-consent__text">
        We use cookies for analytics and advertising (PostHog and the Meta
        Pixel) to understand how families use this site. They stay off until
        you accept. See our <Link to="/privacy">Privacy Policy</Link>.
      </p>
      <div className="cookie-consent__actions">
        <button
          type="button"
          className="cookie-consent__btn cookie-consent__btn--decline"
          onClick={() => choose('declined')}
        >
          Decline
        </button>
        <button
          type="button"
          className="cookie-consent__btn cookie-consent__btn--accept"
          onClick={() => choose('accepted')}
        >
          Accept
        </button>
        {hasChoice && (
          <button
            type="button"
            className="cookie-consent__dismiss"
            onClick={() => setVisible(false)}
            aria-label="Close cookie settings"
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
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
 * means they never load. Changing an earlier 'accepted' to 'declined'
 * takes effect on the next page load — scripts already running in this
 * tab cannot be unloaded.
 */
export function CookieConsent() {
  const [visible, setVisible] = useState(() => !getCookieConsent());
  const [hasChoice, setHasChoice] = useState(() => Boolean(getCookieConsent()));

  useEffect(() => {
    const reopen = () => {
      setHasChoice(Boolean(getCookieConsent()));
      setVisible(true);
    };
    window.addEventListener(COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  if (!visible) return null;

  const choose = (value) => {
    setCookieConsent(value);
    setHasChoice(true);
    setVisible(false);
  };

  return (
    <div className="cookie-consent" role="region" aria-label="Cookie consent">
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

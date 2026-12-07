import '../styles/ask-oversight.css';

/**
 * Dead-end rescue line for search results.
 *
 * Rendered inline in the results flow only — when a search comes back
 * empty or overwhelming. It is a plain line of text with a button: no
 * popup, no auto-open, no timer. Tapping it asks the Ask Oversight
 * widget (mounted in App) to open, via a window event so search pages
 * don't need to know about the widget's internals.
 */
function openAskOversight() {
  window.dispatchEvent(new CustomEvent('ask-oversight:open'));
}

export function AskOversightRescue({ text = 'Want help narrowing this down?' }) {
  return (
    <p className="ask-oversight-rescue">
      {text}{' '}
      <button type="button" className="ask-oversight-rescue-btn" onClick={openAskOversight}>
        Ask Oversight →
      </button>
    </p>
  );
}

export default AskOversightRescue;

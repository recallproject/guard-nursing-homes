import { useId } from 'react';
import '../styles/report-email-step.css';

/**
 * Small email step shown before a free Family Report download starts.
 * The parent owns the email state and the submit handler; the handler
 * posts fire-and-forget and always proceeds to the download afterwards.
 */
export default function ReportEmailStep({
  email,
  onEmailChange,
  error,
  onSubmit,
  submitting = false,
  label = 'Email me my report and occasional Oversight updates.',
  submitLabel = 'Send & download',
}) {
  const inputId = useId();
  return (
    <form className="res-step" onSubmit={onSubmit}>
      <label className="res-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="res-row">
        <input
          id={inputId}
          className="res-input"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
        />
        <button type="submit" className="res-submit" disabled={submitting}>
          {submitting ? 'Sending…' : submitLabel}
        </button>
      </div>
      {error && <p className="res-error" role="alert">{error}</p>}
      <p className="res-note">No spam, and we never sell your address.</p>
    </form>
  );
}

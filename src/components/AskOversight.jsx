import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { trackFunnel } from '../utils/analytics';
import '../styles/ask-oversight.css';

/**
 * Ask Oversight — quiet site-navigation agent.
 *
 * - Closed by default everywhere. No auto-popup, no timers, no proactive
 *   greeting. The ONLY auto-open is the explicit deep link (?ask=1 or
 *   #ask), which Rob shares in social posts so the link itself is the
 *   visitor's tap.
 * - The pill label is context-aware (label only, still closed):
 *   facility page -> "Ask about this home", /watchlist -> "Help me
 *   compare", /pricing -> "Which Brief do I need?", else "Ask Oversight".
 * - All answers come from POST /api/ask-oversight. Action buttons perform
 *   REAL in-app navigation (facility page, /watchlist compare with the
 *   discussed homes pre-selected via ?ccns=, /pricing). Navigation only
 *   happens on a visitor tap — never automatically.
 */

const MAX_MESSAGE_CHARS = 500;

function pillLabelForPath(pathname) {
  if (pathname.startsWith('/facility/')) return 'Ask about this home';
  if (pathname.startsWith('/watchlist')) return 'Help me compare';
  if (pathname.startsWith('/pricing')) return 'Which Brief do I need?';
  return 'Ask Oversight';
}

function startersForPath(pathname) {
  if (pathname.startsWith('/facility/')) {
    return ['Tell me about this home', 'Compare this home with others nearby', 'What does a Facility Brief cost?'];
  }
  if (pathname.startsWith('/watchlist')) {
    return ['What is a Compare Brief?', 'See pricing', 'What is free on this site?'];
  }
  if (pathname.startsWith('/pricing')) {
    return ['Which Brief do I need for 2 homes?', 'What is free on this site?', 'What does a Facility Brief cost?'];
  }
  return ['What does a Facility Brief cost?', 'Find hospice near me', 'What is free on this site?'];
}

function facilityCcnsFromPath(pathname) {
  const match = pathname.match(/^\/facility\/(\d{6})\/?$/);
  return match ? [match[1]] : [];
}

/** Funnel AgentNavigate destination types (plan: facility / compare / pricing). */
function destinationTypeForPath(pathname) {
  if (pathname.startsWith('/facility/')) return 'facility';
  if (pathname.startsWith('/watchlist')) return 'compare';
  if (pathname.startsWith('/pricing')) return 'pricing';
  if (/^\/(hospice|home-health|irf|ltach)(\/|$)/.test(pathname)) return 'setting';
  return 'other';
}

function getSessionId() {
  try {
    let id = sessionStorage.getItem('ask_oversight_session');
    if (!id) {
      id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem('ask_oversight_session', id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}

export function AskOversight() {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([]);
  const [discussedCcns, setDiscussedCcns] = useState([]);
  const listRef = useRef(null);
  const greetedRef = useRef(false);

  const label = pillLabelForPath(location.pathname);
  const starters = startersForPath(location.pathname);

  // Dead-end rescues in search results dispatch this event when tapped.
  useEffect(() => {
    const onOpenRequest = () => setOpen(true);
    window.addEventListener('ask-oversight:open', onOpenRequest);
    return () => window.removeEventListener('ask-oversight:open', onOpenRequest);
  }, []);

  // Deep link: ?ask=1 or #ask opens the panel. This is an explicit share
  // link Rob posts (Facebook/Threads) — the click on that link is the
  // visitor's choice to open it. Nothing else auto-opens the panel.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('ask') === '1' || location.hash === '#ask') {
      setOpen(true);
    }
  }, [location.search, location.hash]);

  // Keep the current facility's CCN in context on facility pages.
  useEffect(() => {
    const ccns = facilityCcnsFromPath(location.pathname);
    if (ccns.length) {
      setDiscussedCcns((prev) => [...new Set([...ccns, ...prev])].slice(0, 3));
    }
  }, [location.pathname]);

  // Funnel AgentOpened: once per closed -> open transition, however the
  // panel was opened (pill tap, ?ask=1 deep link, search rescue).
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      trackFunnel('AgentOpened', {});
    }
    wasOpenRef.current = open;
  }, [open ]);

  useEffect(() => {
    if (open && !greetedRef.current) {
      greetedRef.current = true;
      setMessages((prev) => (prev.length ? prev : [{
        role: 'assistant',
        text: 'I can help you find and compare care: nursing homes, inpatient rehab, hospice, home health, and long-term acute care. What are you looking for?',
        facilities: [],
        actions: [],
      }]));
    }
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages]);

  const runAction = useCallback((action) => {
    if (!action) return;
    if (action.kind === 'external' && action.href) {
      window.location.href = action.href;
      return;
    }
    if (action.path) {
      trackFunnel('AgentNavigate', { destination_type: destinationTypeForPath(action.path) });
      setOpen(false);
      navigate(action.path);
    }
  }, [navigate]);

  const send = useCallback(async (rawText) => {
    const text = String(rawText || '').trim().slice(0, MAX_MESSAGE_CHARS);
    if (!text || sending) return;
    setInput('');
    setSending(true);
    const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text, facilities: [], actions: [] }]);
    try {
      const res = await fetch('/api/ask-oversight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history,
          ccns: discussedCcns,
          sessionId: getSessionId(),
        }),
      });
      const data = await res.json();
      if (!res.ok && !data.reply) throw new Error('request failed');
      const facilities = Array.isArray(data.facilities) ? data.facilities : [];
      // Funnel AgentSearch: counts only, never the visitor's message.
      if (data.category === 'search' || data.category === 'search_empty') {
        trackFunnel('AgentSearch', { results_count: facilities.length });
      }
      if (facilities.length) {
        setDiscussedCcns((prev) => [...new Set([...prev, ...facilities.map((f) => String(f.ccn))])].slice(0, 3));
      }
      setMessages((prev) => [...prev, {
        role: 'assistant',
        text: data.reply || 'Sorry, I could not answer that. Try a city, a ZIP code, or a facility name.',
        facilities,
        actions: Array.isArray(data.actions) ? data.actions : [],
      }]);
    } catch {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        text: 'I\'m having trouble connecting right now. You can search from the homepage, or email us at contact@oversightreports.com.',
        facilities: [],
        actions: [
          { label: 'See pricing', kind: 'navigate', path: '/pricing' },
          { label: 'Email us', kind: 'external', href: 'mailto:contact@oversightreports.com' },
        ],
      }]);
    } finally {
      setSending(false);
    }
  }, [messages, discussedCcns, sending]);

  const facilityLine = (f) => {
    const bits = [`${f.name} — ${f.city}, ${f.state}`];
    if (f.stars != null) bits.push(`${f.stars}★ overall`);
    if (f.jeopardyCount > 0) bits.push(`${f.jeopardyCount} immediate-jeopardy citation${f.jeopardyCount === 1 ? '' : 's'}`);
    else if (f.harmCount > 0) bits.push(`${f.harmCount} actual-harm citation${f.harmCount === 1 ? '' : 's'}`);
    else if (f.seriousHarm != null) bits.push('no serious-harm citation on record');
    return bits.join(' · ');
  };

  const panel = useMemo(() => {
    if (!open) return null;
    return (
      <div className="ask-oversight-panel" role="dialog" aria-label="Ask Oversight">
        <div className="ask-oversight-header">
          <div>
            <div className="ask-oversight-title">Ask Oversight</div>
            <div className="ask-oversight-subtitle">Answers from this site&apos;s public data only</div>
          </div>
          <button type="button" className="ask-oversight-close" aria-label="Close Ask Oversight" onClick={() => setOpen(false)}>×</button>
        </div>

        <div className="ask-oversight-messages" ref={listRef}>
          {messages.map((m, i) => (
            <div key={i} className={`ask-oversight-msg ask-oversight-msg-${m.role}`}>
              <div className="ask-oversight-bubble">{m.text}</div>
              {m.facilities && m.facilities.length > 0 && (
                <ul className="ask-oversight-facilities">
                  {m.facilities.map((f) => <li key={f.ccn}>{facilityLine(f)}</li>)}
                </ul>
              )}
              {m.actions && m.actions.length > 0 && (
                <div className="ask-oversight-actions">
                  {m.actions.map((a, j) => (
                    <button
                      key={j}
                      type="button"
                      className={`ask-oversight-action${a.primary ? ' ask-oversight-action-primary' : ''}`}
                      onClick={() => runAction(a)}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {sending && <div className="ask-oversight-msg ask-oversight-msg-assistant"><div className="ask-oversight-bubble">Looking…</div></div>}
        </div>

        {messages.length <= 1 && (
          <div className="ask-oversight-starters">
            {starters.map((s) => (
              <button key={s} type="button" className="ask-oversight-chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}

        <form
          className="ask-oversight-form"
          onSubmit={(e) => { e.preventDefault(); send(input); }}
        >
          <input
            className="ask-oversight-input"
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, MAX_MESSAGE_CHARS))}
            placeholder="Ask a question, or name a city or home…"
            aria-label="Ask Oversight a question"
            maxLength={MAX_MESSAGE_CHARS}
          />
          <button type="submit" className="ask-oversight-send" disabled={sending || !input.trim()}>Send</button>
        </form>
      </div>
    );
  }, [open, messages, sending, starters, input, runAction, send]);

  return (
    <>
      {panel}
      {!open && (
        <button
          type="button"
          className="ask-oversight-pill"
          onClick={() => setOpen(true)}
          aria-label={`${label} — open the Ask Oversight helper`}
        >
          <span aria-hidden="true">💬</span> {label}
        </button>
      )}
    </>
  );
}

export default AskOversight;

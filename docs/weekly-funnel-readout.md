# Weekly Funnel Readout (Build 1)

One page, every Monday, same format every week. This is the scoreboard
for the FREEZE: distribution only, judged on traffic, email captures,
and sales. If a number is not in this readout, it does not get guessed.

North star: **paid Briefs per 1,000 real visitors**.
Supporting: **email captures per 1,000 real visitors**.

## The funnel (8 steps)

All steps are events fired by `trackFunnel` in `src/utils/analytics.js`
to PostHog (plan step name) and Meta Pixel (standard or custom event).

| # | Step (PostHog event) | Meta Pixel event | Where it fires |
|---|---|---|---|
| 1 | `$pageview` (autocapture) | `PageView` | Pixel snippet + PostHog autocapture, every page |
| 2 | `Search` | `Search` | State page + setting home (query + `results_count`, zero-result included), search overlay pick |
| 3 | `FacilityView` | `ViewContent` | Facility page (`facility_name`, `ccn`) |
| 4 | `WatchlistAdd` | `WatchlistAdd` (custom) | Watchlist save (`ccn`) |
| 5 | `CompareView` | `CompareView` (custom) | Compare opens with 2+ homes (`home_count`, `ccns`) |
| 6 | `EmailCapture` | `Lead` | `captureReportEmail` success only (context props, never the address) |
| 7 | `InitiateCheckout` | `InitiateCheckout` | `trackCheckoutStarted`, flushed before the Stripe redirect |
| 8 | `Purchase` | `Purchase` | ONLY the server-verified branch of `/evidence-success` (`/api/send-evidence` confirmed the Stripe payment); deduped per Checkout Session |

Agent events (same scheme): `AgentOpened`, `AgentSearch`
(`results_count` only, never chat text), `AgentNavigate`
(`destination_type`: facility / compare / pricing / setting / other).

## One-time setup: define the PostHog funnel

Code cannot create a PostHog insight; this is a dashboard action.
Do it once (about 2 minutes), save it, and reuse it every week.

1. PostHog → Insights → New insight → **Funnels**.
2. Add these series **in this exact order** (event names are case-sensitive):
   1. `$pageview`
   2. `Search`
   3. `FacilityView`
   4. `WatchlistAdd`
   5. `CompareView`
   6. `EmailCapture`
   7. `InitiateCheckout`
   8. `Purchase`
3. Funnel type: **Steps**. Conversion window: **30 days**.
   Aggregation: **Unique users** (switch to total events only when
   debugging a specific step).
4. Save as: **Oversight Funnel (Build 1)**.
5. Optional second insight, same steps minus step 1, saved as
   **Oversight Funnel — converters** for step-to-step rates without
   raw traffic noise.
6. Agent check (separate insight, Trends or Funnels):
   `AgentOpened` → `AgentSearch` → `AgentNavigate`, plus the share of
   `AgentNavigate` users who later fire `EmailCapture` or `Purchase`.
   This answers the plan's one agent question: do agent users capture
   and buy at a higher rate than search users?

Meta cross-check: Events Manager → dataset "Oversight Reports
Website" (1890092685738883) → confirm the same steps appear
(`Search`, `ViewContent`, `Lead`, `InitiateCheckout`, `Purchase`,
plus custom `WatchlistAdd`, `CompareView`). Counts will not match
PostHog exactly (different bot/consent handling); direction and
step-to-step ratios should agree.

## Producing the readout (Mondays, ~10 minutes)

Data sources, in order of trust for each line:

- **Real visitors**: Plausible (bot-filtered) — the denominator.
- **Funnel steps 2–8**: the saved PostHog funnel above, last 7 days
  (Mon–Sun), unique users. Cross-check step counts against Meta
  Events Manager (7-day, same steps).
- **Top 10 facilities viewed**: PostHog Trends on `FacilityView`,
  breakdown by `ccn` (join names from the site search index).
- **Top search terms**: PostHog Trends on `Search`, breakdown by
  `query`; zero-result terms are the rows where `results_count = 0`
  (filter a copy of the insight to `results_count` equals 0).
- **Email captures**: count of `EmailCapture` (PostHog) — sanity-check
  against new Formspree submissions for the list form.
- **Sales + revenue**: count of `Purchase` and sum of its `price`
  property (PostHog); reconcile against Stripe payouts for the week.
  If they disagree, Stripe wins and the discrepancy gets a line in
  the readout.

No PostHog personal API key exists in this repo or its env, so there
is deliberately **no automated script**: a script would need a
credential we have not created. If one is ever added
(`POSTHOG_PERSONAL_API_KEY`, project id from the PostHog project
settings), this procedure can be automated against the saved insight
IDs — until then, the dashboard steps above ARE the procedure.

## Readout template (copy verbatim, fill in)

```markdown
# Oversight funnel — week of <Mon YYYY-MM-DD>

Real visitors (Plausible): <n>
North star: <sales> Briefs / 1,000 visitors = <x>
Email captures / 1,000 visitors: <x>

| Step | Users | Step-to-step |
|---|---|---|
| 1 Visit | | — |
| 2 Search | | |
| 3 FacilityView | | |
| 4 WatchlistAdd | | |
| 5 CompareView | | |
| 6 EmailCapture | | |
| 7 InitiateCheckout | | |
| 8 Purchase | | |

Email captures: <n> · Sales: <n> · Revenue: $<n> (Stripe-reconciled: yes/no)

Top facilities viewed: <ccn + name ×10>
Top search terms: <term (count) ×10>
Zero-result searches: <term (count) ×10>

Agent: opened <n> · searched <n> · navigated <n>
  (facility <n> / compare <n> / pricing <n> / setting <n>)

CDN/bot line (Build 2): <requests, est. bot share, cost / 1,000 visitors>

One-line read: <where the funnel leaked most this week>
```

## Known limitations (read before trusting a zero)

- `Purchase` covers the three Briefs only, via the verified
  `/evidence-success` path. Subscription purchases on `/success` do
  not fire funnel `Purchase`: that page's tracking fires before
  server verification completes, and an unverified Purchase would
  overstate sales. Legacy `purchase_completed` (PostHog) still
  records those landings, flagged by `has_session_id`.
- `Search` fires when a query term exists. Pure state browsing
  ("Texas" with no city/name/ZIP) lands on a state page with no
  term and is counted as a visit, not a search.
- First-week numbers are a baseline, not a verdict: the plan judges
  later builds against the first full instrumented week.

/**
 * Compare Brief content model.
 *
 * One combined decision aid for 2–3 homes already on the compare tray.
 * Deterministic rules over CMS fields already on the facility record.
 * Does not rank homes, name a winner, or call a small gap a tie.
 */

import { cellValue, DETAIL_GROUPS, FIRST_VIEW_ROWS } from './compareMetrics.js';
import { hasAbuseFlag, hasSffFlag } from './facilityFlags.js';
import { formatDataAsOf, formatReportDate, titleCase } from './facilityBriefContent.js';
import { compareBriefOfferForCount } from './compareBriefOffer.js';
import { pdfSafeText } from './pdfSafeText.js';

export const PRODUCT_LABEL = 'Compare Brief';

export const SHARED_TOUR_QUESTIONS = [
  'How many nurses are on the unit at night and on weekends, and is a registered nurse in the building?',
  'What did the last health inspection find, and what changed afterward?',
  'How do you notify family when a resident falls, loses weight, or goes to the hospital, including after hours?',
  'How do you handle call lights, falls, and pressure injuries?',
  'Who operates the home day to day, and has ownership changed recently?',
  'Can we see the unit, meet the nurse on duty, and review a sample care plan?',
  'What should we verify ourselves on Medicare Care Compare before deciding?',
];

const EXTRA_ROW_IDS = ['weekend-rn', 'zero-rn', 'weight-loss', 'falls', 'pressure', 'beds'];

function displayName(value) {
  if (!value) return '';
  const text = String(value).trim();
  if (!text) return '';
  if (text === text.toUpperCase()) return titleCase(text);
  return text;
}

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function qmPercent(facility, stay, code) {
  const node = facility?.quality_measures?.mds?.[stay]?.[code];
  if (!node || node.s == null || Number.isNaN(Number(node.s))) return null;
  return Number(node.s);
}

function joinNames(names) {
  if (names.length <= 1) return names[0] || 'This home';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function reportsVerb(count) {
  return count === 1 ? 'reports' : 'report';
}

function asciiCell(value) {
  const cleaned = pdfSafeText(String(value ?? '').replace(/[★☆]/g, '')).replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === '-') return '-';
  return cleaned;
}

function money(value) {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function hours(value) {
  return `${Number(value).toFixed(2)} HPRD`;
}

function starsOfFive(value) {
  return `${value} of 5`;
}

function percent(value) {
  const rounded = Math.round(Number(value) * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function homeLabel(home) {
  return home.tableName || home.shortName;
}

function detailList(homes, values, format) {
  return homes.map((home, index) => `${homeLabel(home)} ${format(values[index])}`).join('; ');
}

function narrateSpread(homes, values, format, noun, higherIsBetter, ask) {
  const extreme = higherIsBetter ? Math.max(...values) : Math.min(...values);
  const leaders = homes.filter((_, index) => values[index] === extreme);
  const direction = higherIsBetter ? 'higher' : 'lower';
  const verb = reportsVerb(leaders.length);
  const detail = detailList(homes, values, format);
  const fact = `${joinNames(leaders.map((home) => homeLabel(home)))} ${verb} ${direction} ${noun} (${detail}).`;
  return { fact, ask };
}

function findDetailRow(id) {
  for (const group of DETAIL_GROUPS) {
    const row = group.rows.find((item) => item.id === id);
    if (row) return row;
  }
  return null;
}

function scorecardFrom(rows, homes) {
  return rows.filter(Boolean).map((row) => ({
    id: row.id,
    label: row.label,
    direction: row.direction,
    cells: homes.map((home) => asciiCell(cellValue(row, home.facility))),
  }));
}

function measure(homes, spec) {
  const values = homes.map((home) => spec.read(home.facility));
  if (values.some((value) => value == null)) {
    if (!spec.required) return null;
    const text = `Not enough comparable information on ${spec.label}. At least one home is missing this figure in the CMS extract.`;
    return {
      id: spec.id,
      status: 'insufficient',
      label: spec.label,
      fact: text,
      ask: '',
      text,
    };
  }
  const gap = Math.max(...values) - Math.min(...values);
  if (gap < spec.minGap) return null;
  const narrated = spec.narrate(homes, values);
  return {
    id: spec.id,
    status: 'difference',
    label: spec.label,
    fact: narrated.fact,
    ask: narrated.ask,
    text: `${narrated.fact} ${narrated.ask}`,
  };
}

function flagDifference(homes, id, label, sentence, isOn, ask) {
  const flags = homes.map((home) => Boolean(isOn(home.facility)));
  if (flags.every((on) => on === flags[0])) return null;
  const onNames = homes.filter((_, index) => flags[index]).map((home) => homeLabel(home));
  const offNames = homes.filter((_, index) => !flags[index]).map((home) => homeLabel(home));
  const fact = `${joinNames(onNames)} ${reportsVerb(onNames.length)} ${sentence}. ${joinNames(offNames)} ${offNames.length === 1 ? 'does' : 'do'} not, in this extract.`;
  return {
    id,
    status: 'difference',
    label,
    fact,
    ask,
    text: `${fact} ${ask}`,
  };
}

function chainDifference(homes) {
  const chains = homes.map((home) => String(home.facility?.chain_name || '').trim());
  if (chains.some((chain) => !chain)) return null;
  const unique = new Set(chains.map((chain) => chain.toLowerCase()));
  if (unique.size < 2) return null;
  const detail = homes.map((home) => `${homeLabel(home)}: ${displayName(home.facility.chain_name)}`).join('; ');
  const fact = `These homes report different operators (${detail}).`;
  const ask = 'Ask who manages the building day to day. Operator name is context, not a rating.';
  return {
    id: 'chain',
    status: 'difference',
    label: 'Operator',
    fact,
    ask,
    text: `${fact} ${ask}`,
  };
}

function ownershipChangeDifference(homes) {
  const changed = homes.map((home) => Boolean(home.facility?.ownership_changed_recently));
  if (changed.every((value) => value === changed[0])) return null;
  const yes = homes.filter((_, index) => changed[index]);
  const detail = yes.map((home) => {
    const when = home.facility?.ownership_change_date;
    return when ? `${homeLabel(home)} (${when})` : homeLabel(home);
  }).join('; ');
  const lead = `A recent ownership change is flagged for ${detail}.`;
  const rest = `The other home${homes.length - yes.length === 1 ? ' has' : 's have'} no recent change flagged in this extract.`;
  const ask = 'Ask who is in charge day to day since that change.';
  return {
    id: 'ownership-change',
    status: 'difference',
    label: 'Ownership change',
    fact: `${lead} ${rest}`,
    ask,
    text: `${lead} ${ask} ${rest}`,
  };
}

function facilityQuestions(facility) {
  const questions = [];
  const ij = num(facility?.jeopardy_count) || 0;
  if (ij > 0) {
    questions.push(`Ask what the ${ij} Immediate Jeopardy citation${ij === 1 ? '' : 's'} referred to and what is different on the unit now.`);
  }
  if (hasSffFlag(facility)) {
    questions.push('Ask about Special Focus Facility status and the current improvement plan.');
  }
  if (hasAbuseFlag(facility)) {
    questions.push('Ask what the Care Compare abuse icon refers to and how the home investigates allegations.');
  }
  if ((num(facility?.total_fines) || 0) >= 20000) {
    questions.push('Ask which penalties are still open and what was corrected after the fines.');
  }
  const rn = num(facility?.rn_hprd);
  const zeroRn = num(facility?.zero_rn_pct);
  if ((rn != null && rn < 0.4) || (zeroRn != null && zeroRn >= 15)) {
    questions.push('Ask which shifts have a registered nurse in the building, including nights and weekends.');
  }
  if (facility?.ownership_changed_recently) {
    questions.push('Ask who is in charge day to day since the ownership change.');
  }
  if (facility?.pe_owned || facility?.reit_owned) {
    questions.push('Ask how the operating company decides staffing levels. Ownership structure is context, not a rating.');
  }
  const weight = qmPercent(facility, 'ls', '404');
  if (weight != null && weight >= 8) {
    questions.push('Ask how dining assistance and weight checks work for residents who are losing weight.');
  }
  if (!questions.length) {
    questions.push('Ask what a usual day looks like for a resident with needs like yours, including nights and weekends.');
  }
  return questions.slice(0, 4);
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function monthYear(isoDate) {
  const match = String(isoDate || '').match(/^(\d{4})-(\d{2})-/);
  if (!match) return '';
  const month = MONTH_NAMES[Number(match[2]) - 1];
  return month ? `${month} ${match[1]}` : '';
}

/**
 * State context for one home, computed from every facility record in the
 * same state extract when the caller supplies them (options.stateFacilities).
 * Mirrors the plain context the Ask Oversight chat gives: how this home's
 * rating sits in its state, how common jeopardy citations are, the typical
 * citation count, and the average RN hours. Returns null without peers.
 */
export function stateContextFor(facility, peers) {
  if (!Array.isArray(peers) || peers.length < 20) return null;
  const state = String(facility?.state || '');
  const sameState = peers.filter((peer) => String(peer?.state || '') === state);
  if (sameState.length < 20) return null;
  const context = { state, peerCount: sameState.length };
  const stars = num(facility?.stars);
  const rated = sameState
    .map((peer) => num(peer?.stars))
    .filter((value) => value != null && value > 0);
  if (stars != null && stars > 0 && rated.length >= 20) {
    const lower = rated.filter((value) => value < stars).length;
    context.percentRatedLower = Math.round((lower / rated.length) * 100);
  }
  const withJeopardy = sameState.filter((peer) => (num(peer?.jeopardy_count) || 0) > 0).length;
  context.percentWithJeopardy = Math.round((withJeopardy / sameState.length) * 100);
  const defs = sameState
    .map((peer) => num(peer?.total_deficiencies))
    .filter((value) => value != null)
    .sort((a, b) => a - b);
  if (defs.length) context.medianDeficiencies = defs[Math.floor(defs.length / 2)];
  const rns = sameState
    .map((peer) => num(peer?.rn_hprd))
    .filter((value) => value != null);
  if (rns.length) {
    context.avgRnHprd = rns.reduce((sum, value) => sum + value, 0) / rns.length;
  }
  return context;
}

function penaltySummary(facility) {
  const timeline = Array.isArray(facility?.penalty_timeline) ? facility.penalty_timeline : [];
  const fines = timeline
    .filter((item) => item?.type === 'Fine' && num(item?.amount) != null)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const denials = timeline.filter((item) => item?.type === 'Payment Denial');
  const denialDays = denials.reduce((sum, item) => sum + (num(item?.denial_days) || 0), 0);
  return { fines, denials, denialDays };
}

/**
 * The guidance layer: a plain-English read of one home's record, written
 * for a family deciding where to visit first and what to press on.
 * Describes the record and what to verify; it does not rank the homes
 * or pick one, which stays the family's call.
 */
function homeGuide(facility, context) {
  const sentences = [];
  const stars = num(facility?.stars);
  const inspection = num(facility?.inspection_stars);
  const staffing = num(facility?.staffing_stars);
  const quality = num(facility?.quality_stars);
  const ij = num(facility?.jeopardy_count) || 0;
  const harm = num(facility?.harm_count) || 0;
  const complaints = num(facility?.complaint_investigations);
  const finesTotal = num(facility?.total_fines) || 0;
  const rn = num(facility?.rn_hprd);
  const weekendRn = num(facility?.weekend_rn_hprd);
  const sff = hasSffFlag(facility);
  const abuse = hasAbuseFlag(facility);
  const state = String(facility?.state || '');

  if (stars != null && stars > 0) {
    const parts = [];
    if (inspection != null) parts.push(`inspection ${inspection} of 5`);
    if (staffing != null) parts.push(`staffing ${staffing} of 5`);
    if (quality != null) parts.push(`quality ${quality} of 5`);
    let line = `Rated ${stars} of 5 overall${parts.length ? ` (${parts.join(', ')})` : ''}.`;
    if (context?.percentRatedLower != null) {
      if (context.percentRatedLower === 0) {
        line += ` No rated ${state} home in this extract scores lower.`;
      } else if (context.percentRatedLower <= 40) {
        line += ` Only ${context.percentRatedLower}% of rated ${state} homes score lower.`;
      } else if (context.percentRatedLower >= 60) {
        line += ` ${context.percentRatedLower}% of rated ${state} homes score lower, which puts it in the top part of the state.`;
      } else {
        line += ` ${context.percentRatedLower}% of rated ${state} homes score lower.`;
      }
    }
    sentences.push(line);
  }

  if (sff) {
    sentences.push('CMS lists this home as a Special Focus Facility, the program for homes with a history of serious problems that have not stayed fixed.');
  }
  if (ij > 0) {
    sentences.push(`${ij} Immediate Jeopardy citation${ij === 1 ? '' : 's'} in this extract. Immediate Jeopardy is the most serious finding type, a situation that put residents at risk of serious harm${context ? `; ${context.percentWithJeopardy}% of ${state} homes have one` : ''}.`);
  }
  if (harm > 0 && ij === 0) {
    sentences.push(`${harm} citation${harm === 1 ? '' : 's'} involved actual harm to a resident.`);
  }
  if (abuse) {
    sentences.push('Care Compare shows an abuse icon for this home, which marks a cited abuse or neglect finding.');
  }

  if (complaints != null) {
    if (complaints >= 25) {
      sentences.push(`${complaints} complaint investigations in this extract, a high count. These are visits triggered by someone reporting a problem.`);
    } else if (complaints <= 5) {
      sentences.push(`Only ${complaints} complaint investigations in this extract.`);
    } else {
      sentences.push(`${complaints} complaint investigations in this extract.`);
    }
  }
  const categories = Array.isArray(facility?.top_categories) ? facility.top_categories : [];
  if (categories.length >= 2) {
    sentences.push(`Citations cluster in ${categories[0][0]} (${categories[0][1]}) and ${categories[1][0]} (${categories[1][1]}).`);
  } else if (categories.length === 1) {
    sentences.push(`Citations cluster in ${categories[0][0]} (${categories[0][1]}).`);
  }
  const deficiencies = num(facility?.total_deficiencies);
  if (deficiencies != null && context?.medianDeficiencies != null) {
    sentences.push(`The typical ${state} home in this extract has ${context.medianDeficiencies} citations; this home has ${deficiencies}.`);
  }

  const penalties = penaltySummary(facility);
  if (finesTotal > 0 || penalties.denials.length) {
    const bits = [];
    if (finesTotal > 0) {
      bits.push(`fines total ${money(finesTotal)}`);
      const latest = penalties.fines[0];
      if (latest && monthYear(latest.date)) {
        bits.push(`the most recent was ${money(num(latest.amount))} in ${monthYear(latest.date)}`);
      }
    }
    if (penalties.denials.length) {
      bits.push(`${penalties.denials.length} payment denial${penalties.denials.length === 1 ? '' : 's'}${penalties.denialDays ? ` covering ${penalties.denialDays} days` : ''}, when Medicare withheld payment for new admissions`);
    }
    sentences.push(`Penalties: ${bits.join('; ')}.`);
  } else {
    sentences.push('No fines or payment denials in this extract.');
  }

  if (rn != null) {
    let line = `Reports ${rn.toFixed(2)} RN hours per resident day`;
    if (context?.avgRnHprd != null) {
      line += `, against a ${state} average of ${context.avgRnHprd.toFixed(2)}`;
    }
    if (weekendRn != null) {
      line += `. Weekend RN hours are ${weekendRn.toFixed(2)}`;
    }
    sentences.push(`${line}.`);
  }

  const watch = [];
  if (sff) watch.push('Ask for the Special Focus Facility improvement plan and the result of the most recent survey.');
  if (ij > 0) watch.push('Ask what the Immediate Jeopardy citations were, and what is different on the unit now.');
  if (complaints != null && complaints >= 25) watch.push('With this many complaint investigations, ask how complaints are logged, answered, and tracked over time.');
  if (rn != null && context?.avgRnHprd != null && rn < context.avgRnHprd * 0.75) {
    watch.push('RN coverage is well under the state average. Ask who is in the building at night and on weekends.');
  } else if (rn != null && rn < 0.4) {
    watch.push('RN coverage is thin. Ask which shifts have a registered nurse in the building.');
  }
  if (finesTotal >= 20000) watch.push('Ask which penalties are still open and what was corrected after them.');
  if (facility?.ownership_changed_recently) watch.push('Ownership changed recently. Ask who is in charge day to day since the change.');
  const weight = qmPercent(facility, 'ls', '404');
  if (weight != null && weight >= 8) watch.push('Weight loss runs high here. Ask how meals, dining help, and weight checks work.');

  const strengths = [];
  if (stars != null && stars >= 4) strengths.push(`Overall rating of ${stars} of 5.`);
  if (ij === 0 && harm === 0) strengths.push('No Immediate Jeopardy or actual-harm citations in this extract.');
  if (finesTotal === 0 && !penalties.denials.length) strengths.push('No fines or payment denials in this extract.');
  if (quality != null && quality >= 4) strengths.push(`Quality measures are a strength at ${quality} of 5.`);
  if (complaints != null && complaints <= 5) strengths.push(`Very few complaint investigations (${complaints}).`);
  if (rn != null && context?.avgRnHprd != null && rn >= context.avgRnHprd) {
    strengths.push(`RN hours at or above the ${state} average.`);
  }
  const falls = qmPercent(facility, 'ls', '410');
  if (falls != null && falls === 0) strengths.push('No falls with major injury reported for long-stay residents.');

  let bottomLine;
  if (sff || ij > 0) {
    bottomLine = 'The serious citations are the story here. Get answers on those before anything else.';
  } else if (stars != null && stars <= 2) {
    bottomLine = 'A weak record overall. Go in asking what has changed, and check the answers against what you see on the unit.';
  } else if (stars != null && stars >= 4 && finesTotal === 0) {
    bottomLine = 'A strong record on paper. The visit is about confirming the building matches it.';
  } else {
    bottomLine = 'A middle record. The details below, and what you see on the visit, carry the decision.';
  }

  return {
    bottomLine,
    summary: sentences.join(' '),
    watchItems: watch.slice(0, 3),
    strengths: strengths.slice(0, 4),
  };
}

function shortNames(facilities) {
  const labels = facilities.map((facility) => displayName(facility?.name) || `CCN ${facility?.ccn || ''}`.trim());
  const counts = new Map();
  for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
  return labels.map((label, index) => {
    if ((counts.get(label) || 0) < 2) return label;
    const city = displayName(facilities[index]?.city);
    return city ? `${label} (${city})` : `${label} (${facilities[index]?.ccn || index + 1})`;
  });
}

/** Column header. Full name stays on the home card. */
function tableName(name) {
  const text = String(name || '').trim();
  if (text.length <= 26) return text;
  const trimmed = text
    .replace(/\b(skilled nursing facility|nursing and rehabilitation|nursing & rehabilitation|healthcare center|health center|nursing home|care center|rehabilitation center)\b/ig, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,]+$/g, '')
    .trim();
  if (trimmed.length >= 4) return trimmed;
  return text.split(/\s+/).slice(0, 3).join(' ');
}

/**
 * @param {object[]} facilities 2 or 3 facility records
 * @param {{ dataAsOf?: string, reportDate?: Date }} [options]
 */
export function buildCompareBriefModel(facilities, options = {}) {
  const source = (Array.isArray(facilities) ? facilities : []).filter(Boolean).slice(0, 3);
  const names = shortNames(source);
  const homes = source.map((facility, index) => {
    const stars = num(facility?.stars);
    const shortName = names[index];
    return {
      facility,
      ccn: String(facility?.ccn || ''),
      name: displayName(facility?.name) || `CCN ${facility?.ccn || ''}`,
      shortName,
      tableName: tableName(shortName),
      city: displayName(facility?.city),
      state: facility?.state || '',
      place: [displayName(facility?.city), facility?.state].filter(Boolean).join(', '),
      starsLabel: stars == null ? 'Not rated' : `${stars} of 5`,
    };
  });

  const offer = compareBriefOfferForCount(homes.length);
  const reportDate = options.reportDate instanceof Date ? options.reportDate : new Date();
  const dataAsOfLabel = formatDataAsOf(options.dataAsOf);

  const measures = [
    {
      id: 'overall',
      label: 'overall star rating',
      required: true,
      minGap: 1,
      read: (facility) => {
        const value = num(facility?.stars);
        return value == null || value <= 0 ? null : value;
      },
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        starsOfFive,
        'overall star ratings',
        true,
        'CMS treats a higher overall star as better. Ask what the stars leave out for your family, including distance and the kind of care you need.',
      ),
    },
    {
      id: 'inspections',
      label: 'health inspection stars',
      required: true,
      minGap: 1,
      read: (facility) => {
        const value = num(facility?.inspection_stars);
        return value == null || value <= 0 ? null : value;
      },
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        starsOfFive,
        'health inspection stars',
        true,
        'Ask what the last inspection found and what changed afterward.',
      ),
    },
    {
      id: 'staffing-stars',
      label: 'staffing stars',
      required: true,
      minGap: 1,
      read: (facility) => {
        const value = num(facility?.staffing_stars);
        return value == null || value <= 0 ? null : value;
      },
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        starsOfFive,
        'staffing stars',
        true,
        'Ask how nights and weekends are staffed.',
      ),
    },
    {
      id: 'quality-stars',
      label: 'quality-measure stars',
      required: false,
      minGap: 1,
      read: (facility) => {
        const value = num(facility?.quality_stars);
        return value == null || value <= 0 ? null : value;
      },
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        starsOfFive,
        'quality-measure stars',
        true,
        'Ask which resident outcomes the home is working on.',
      ),
    },
    {
      id: 'deficiencies',
      label: 'health deficiencies',
      required: false,
      minGap: 8,
      read: (facility) => num(facility?.total_deficiencies),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        (value) => String(Math.round(value)),
        'health deficiency counts',
        false,
        'Ask which citations are still open.',
      ),
    },
    {
      id: 'ij',
      label: 'Immediate Jeopardy citations',
      required: true,
      minGap: 1,
      read: (facility) => num(facility?.jeopardy_count),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        (value) => String(Math.round(value)),
        'Immediate Jeopardy citation counts',
        false,
        'Ask what those findings were and what is different on the unit now.',
      ),
    },
    {
      id: 'fines',
      label: 'CMS fines',
      required: true,
      minGap: 10000,
      read: (facility) => num(facility?.total_fines),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        money,
        'reported CMS fines',
        false,
        'Ask which penalties were paid and what was corrected.',
      ),
    },
    {
      id: 'rn',
      label: 'registered-nurse hours',
      required: true,
      minGap: 0.15,
      read: (facility) => num(facility?.rn_hprd),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        hours,
        'registered-nurse hours per resident day',
        true,
        'Ask which shifts have a registered nurse in the building.',
      ),
    },
    {
      id: 'weekend-rn',
      label: 'weekend registered-nurse hours',
      required: false,
      minGap: 0.12,
      read: (facility) => num(facility?.weekend_rn_hprd),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        hours,
        'weekend registered-nurse hours',
        true,
        'Ask who covers Saturday and Sunday.',
      ),
    },
    {
      id: 'zero-rn',
      label: 'days with no registered nurse',
      required: false,
      minGap: 10,
      read: (facility) => num(facility?.zero_rn_pct),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        percent,
        'shares of days with no registered-nurse hours',
        false,
        'Ask how often payroll shows a day with no RN hours, and what you should expect on a tour.',
      ),
    },
    {
      id: 'weight-loss',
      label: 'significant weight loss',
      required: false,
      minGap: 2,
      read: (facility) => qmPercent(facility, 'ls', '404'),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        percent,
        'long-stay significant weight-loss rates',
        false,
        'Ask how the home notices and responds to weight loss.',
      ),
    },
    {
      id: 'falls',
      label: 'falls with major injury',
      required: false,
      minGap: 1,
      read: (facility) => qmPercent(facility, 'ls', '410'),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        percent,
        'long-stay falls with major injury',
        false,
        'Ask how call lights and fall huddles work at night.',
      ),
    },
    {
      id: 'complaints',
      label: 'complaint investigations',
      required: false,
      minGap: 10,
      read: (facility) => num(facility?.complaint_investigations),
      narrate: (rows, values) => narrateSpread(
        rows,
        values,
        (value) => String(Math.round(value)),
        'complaint investigations',
        false,
        'Ask how complaints are logged, answered, and what changed after them.',
      ),
    },
  ];

  const differences = [
    ...measures.map((spec) => measure(homes, spec)).filter(Boolean),
    flagDifference(
      homes,
      'sff',
      'Special Focus Facility',
      'an active Special Focus Facility designation',
      hasSffFlag,
      'Ask what that designation means and what the improvement plan is.',
    ),
    flagDifference(
      homes,
      'abuse',
      'Abuse icon',
      'a Care Compare abuse icon',
      hasAbuseFlag,
      'Ask what the icon refers to and how allegations are investigated.',
    ),
    flagDifference(
      homes,
      'pe',
      'Ownership',
      'private-equity ownership in this extract',
      (facility) => Boolean(facility?.pe_owned),
      'Ask how the operating company makes staffing decisions. Ownership is context, not a rating.',
    ),
    chainDifference(homes),
    ownershipChangeDifference(homes),
  ].filter(Boolean);

  const materialCount = differences.filter((item) => item.status === 'difference').length;

  return {
    productLabel: PRODUCT_LABEL,
    product: offer?.product || '',
    price: offer?.price || null,
    count: homes.length,
    homes: homes.map((home) => ({
      ccn: home.ccn,
      name: home.name,
      shortName: home.shortName,
      city: home.city,
      state: home.state,
      place: home.place,
      starsLabel: home.starsLabel,
      tableName: tableName(home.shortName),
    })),
    dataAsOfLabel,
    reportDateLabel: formatReportDate(reportDate),
    scorecard: scorecardFrom(FIRST_VIEW_ROWS, homes),
    extraScorecard: scorecardFrom(EXTRA_ROW_IDS.map(findDetailRow), homes),
    differences,
    noMaterialDifference: materialCount
      ? ''
      : 'Not enough comparable information to describe a material difference across the CMS fields checked. A small gap is left off this page instead of being described as equal.',
    homeGuides: homes.map((home) => ({
      ccn: home.ccn,
      name: home.tableName || home.shortName,
      ...homeGuide(home.facility, stateContextFor(home.facility, options.stateFacilities)),
    })),
    sharedQuestions: SHARED_TOUR_QUESTIONS,
    facilityQuestions: homes.map((home) => ({
      ccn: home.ccn,
      name: home.tableName || home.shortName,
      questions: facilityQuestions(home.facility),
    })),
    independence: 'The Oversight Report is an independent publication of DataLink Clinical LLC. It is not affiliated with or endorsed by CMS or HHS.',
    paymentDisclosure: 'Nursing homes cannot pay OversightReports to be included, excluded, or shown differently. A family payment buys this document. It does not change the facts.',
    limits: [
      'A decision aid for the homes named here. It does not pick a home or assign a rank.',
      'Stars leave out distance and the kind of care a family needs. Staffing hours are payroll reports. An HHS OIG audit found unsupported RN hours in sampled records. Treat hours as reported, then ask what you will see on a tour.',
      'No live bed availability or private-pay prices. Missing figures say "Not enough comparable information." A small gap is left off rather than called equal.',
    ],
    sources: [
      'CMS Care Compare and the Provider Data Catalog: ratings, inspections, penalties, Payroll-Based Journal staffing, quality measures, and ownership.',
      `CMS data as of ${dataAsOfLabel}. Generated ${formatReportDate(reportDate)}.`,
      'Verify current records at https://www.medicare.gov/care-compare/ before a visit. Ombudsman help: https://theconsumervoice.org/get-help',
    ],
    worksheetPrompts: [
      'Visit date',
      'Who we met',
      'What we saw',
      'Distance and care needs stars do not show',
      'Questions still open',
    ],
  };
}

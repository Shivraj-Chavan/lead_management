import crypto from 'crypto';

export const PIPELINE_STAGES = [
  'New',
  'Contacted',
  'Replied',
  'Interested',
  'Demo',
  'Quotation',
  'Won',
  'Lost'
];

export const DEFAULT_SCORING_RULES = [
  { id: 'no_website', label: 'No Website (High web dev opportunity)', field: 'no_website', operator: 'eq', value: true, points: 30, enabled: true },
  { id: 'no_social_media', label: 'No Social Media Presence', field: 'no_social_media', operator: 'eq', value: true, points: 15, enabled: true },
  { id: 'has_mobile', label: 'Has Valid Mobile Number', field: 'has_mobile', operator: 'eq', value: true, points: 20, enabled: true },
  { id: 'has_email', label: 'Has Valid Email Address', field: 'has_email', operator: 'eq', value: true, points: 15, enabled: true },
  { id: 'whatsapp_opted_in', label: 'WhatsApp Opted-In', field: 'whatsapp_opt_in_status', operator: 'eq', value: 'OPTED_IN', points: 15, enabled: true },
  { id: 'stage_engaged', label: 'Stage is Replied / Interested / Demo / Quotation', field: 'stage', operator: 'in', value: ['Replied', 'Interested', 'Demo', 'Quotation'], points: 25, enabled: true }
];

/**
 * Strip non-digits and normalize phone number for deduplication & WhatsApp
 */
export function normalizePhone(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/[^\d+]/g, '');
  // Remove leading +
  digits = digits.replace(/^\+/, '');
  // Remove leading 00
  digits = digits.replace(/^00/, '');
  return digits;
}

/**
 * Separate mobile vs landline and validate phone number.
 * Supports Indian (10-digit starting 6-9 = mobile, STD 022/080/011/etc. = landline)
 * and general international numbers (7-15 digits).
 */
export function analyzePhone(rawPhone) {
  if (!rawPhone || !String(rawPhone).trim()) {
    return {
      raw: '',
      normalized: '',
      mobileNumber: null,
      landlineNumber: null,
      isValid: true // blank is not invalid, just empty
    };
  }

  const raw = String(rawPhone).trim();
  const digits = normalizePhone(raw);

  // Must be between 7 and 15 digits to be valid
  if (digits.length < 7 || digits.length > 15) {
    return {
      raw,
      normalized: digits,
      mobileNumber: null,
      landlineNumber: null,
      isValid: false
    };
  }

  // Reject obviously fake numbers like 0000000000 or 1111111111
  if (/^(\d)\1{6,}$/.test(digits)) {
    return {
      raw,
      normalized: digits,
      mobileNumber: null,
      landlineNumber: null,
      isValid: false
    };
  }

  // Indian mobile heuristic: 10 digits starting with 6-9, or 91 + 10 digits starting with 6-9
  const isIndianMobile =
    (digits.length === 10 && /^[6-9]/.test(digits)) ||
    (digits.length === 12 && /^91[6-9]/.test(digits)) ||
    (digits.length === 11 && /^0[6-9]/.test(digits));

  // Indian landline heuristic: starts with 0 + area code (e.g. 022, 011, 080, 020) or 91 + 2-4 digit area code not starting with 6-9
  const isIndianLandline =
    (digits.length >= 10 && digits.length <= 12 && /^0[1-5]/.test(digits)) ||
    (digits.length >= 11 && digits.length <= 13 && /^91[1-5]/.test(digits)) ||
    (digits.length >= 7 && digits.length <= 8);

  // Explicit toll-free / landline prefixes (1800, 0800, etc.)
  const isTollFreeOrLandline = /^(1800|1860|0800|800|888|877)/.test(digits);

  if (isIndianMobile) {
    return {
      raw,
      normalized: digits.length === 10 ? `91${digits}` : (digits.length === 11 && digits.startsWith('0') ? `91${digits.slice(1)}` : digits),
      mobileNumber: raw,
      landlineNumber: null,
      isValid: true
    };
  }

  if (isIndianLandline || isTollFreeOrLandline) {
    return {
      raw,
      normalized: digits,
      mobileNumber: null,
      landlineNumber: raw,
      isValid: true
    };
  }

  // Default for other valid international numbers: classify as mobile if >= 10 digits else landline
  if (digits.length >= 10) {
    return {
      raw,
      normalized: digits,
      mobileNumber: raw,
      landlineNumber: null,
      isValid: true
    };
  }

  return {
    raw,
    normalized: digits,
    mobileNumber: null,
    landlineNumber: raw,
    isValid: true
  };
}

export function validateEmail(rawEmail) {
  if (!rawEmail || !String(rawEmail).trim()) {
    return { email: '', isValid: true };
  }
  const email = String(rawEmail).trim().toLowerCase();
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return { email, isValid: regex.test(email) };
}

export function parseSocialLinks(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const cleaned = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v && String(v).trim()) cleaned[k] = String(v).trim();
    }
    return cleaned;
  }
  const str = String(raw).trim();
  if (!str) return {};
  try {
    const parsed = JSON.parse(str);
    if (typeof parsed === 'object' && parsed !== null) return parsed;
  } catch (e) {}

  // Comma or space separated URLs
  const links = {};
  str.split(/[\s,;]+/).forEach((part, idx) => {
    const p = part.trim();
    if (!p) return;
    const lower = p.toLowerCase();
    if (lower.includes('facebook.com') || lower.includes('fb.com')) links.facebook = p;
    else if (lower.includes('instagram.com')) links.instagram = p;
    else if (lower.includes('linkedin.com')) links.linkedin = p;
    else if (lower.includes('twitter.com') || lower.includes('x.com')) links.twitter = p;
    else if (lower.includes('youtube.com')) links.youtube = p;
    else links[`social_${idx + 1}`] = p;
  });
  return links;
}

export function parseTags(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t).trim()).filter(Boolean))];
  }
  const str = String(raw).trim();
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) return [...new Set(parsed.map((t) => String(t).trim()).filter(Boolean))];
  } catch (e) {}
  return [...new Set(str.split(/[,;|]+/).map((t) => t.trim()).filter(Boolean))];
}

/**
 * Compute lead score and Hot/Warm/Cold priority using Admin-editable rules
 */
export function calculateLeadScore(lead, rules = DEFAULT_SCORING_RULES, hotThreshold = 60, warmThreshold = 30) {
  const activeRules = Array.isArray(rules) && rules.length > 0 ? rules : DEFAULT_SCORING_RULES;
  let score = 0;

  const evalObj = {
    ...lead,
    no_website: Boolean(lead.no_website || !lead.website || !String(lead.website).trim()),
    no_social_media: Boolean(
      lead.no_social_media ||
      !lead.social_links ||
      Object.keys(typeof lead.social_links === 'string' ? parseSocialLinks(lead.social_links) : lead.social_links).length === 0
    ),
    has_mobile: Boolean(lead.mobile_number && lead.phone_valid !== 0 && lead.phone_valid !== false),
    has_email: Boolean(lead.email && lead.email_valid !== 0 && lead.email_valid !== false)
  };

  for (const rule of activeRules) {
    if (rule.enabled === false) continue;
    const fieldVal = evalObj[rule.field];
    let matched = false;

    switch (rule.operator) {
      case 'eq':
        matched = fieldVal === rule.value || String(fieldVal).toLowerCase() === String(rule.value).toLowerCase();
        break;
      case 'neq':
        matched = fieldVal !== rule.value;
        break;
      case 'contains':
        matched = String(fieldVal || '').toLowerCase().includes(String(rule.value || '').toLowerCase());
        break;
      case 'in':
        matched = Array.isArray(rule.value) && rule.value.includes(fieldVal);
        break;
      default:
        matched = Boolean(fieldVal);
    }

    if (matched) {
      score += Number(rule.points) || 0;
    }
  }

  score = Math.max(0, Math.min(100, score));
  let priority = 'Cold';
  if (score >= (Number(hotThreshold) || 60)) priority = 'Hot';
  else if (score >= (Number(warmThreshold) || 30)) priority = 'Warm';

  return { score, priority };
}

/**
 * Render template with {{business_name}}, {{city}}, {{category}}, etc.
 */
export function renderTemplate(templateStr, lead = {}, sender = {}) {
  if (!templateStr) return '';
  const vars = {
    business_name: lead.business_name || lead.businessName || '',
    category: lead.category || '',
    city: lead.city || '',
    address: lead.address || '',
    phone: lead.mobile_number || lead.phone || '',
    email: lead.email || '',
    website: lead.website || '',
    source: lead.source || '',
    sender_name: sender.name || 'Sales Team',
    sender_email: sender.email || ''
  };

  return String(templateStr).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const k = key.toLowerCase();
    return vars[k] !== undefined ? vars[k] : '';
  });
}

export function generateUnsubscribeToken() {
  return crypto.randomBytes(24).toString('hex');
}

export function safeJsonParse(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch (e) {
    return fallback;
  }
}

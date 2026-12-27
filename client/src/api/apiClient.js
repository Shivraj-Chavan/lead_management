export const STORAGE_KEYS = {
  AUTH_TOKEN: 'leadflow_auth_token',
  ACTIVE_USER: 'leadflow_active_user',
  ACTIVE_BIZ: 'leadflow_active_biz'
};

export const apiRequest = async (endpoint, method = 'GET', body = null, isFormData = false) => {
  const token = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
  const activeBizId = localStorage.getItem(STORAGE_KEYS.ACTIVE_BIZ) || '';

  const headers = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (activeBizId) {
    headers['x-business-id'] = activeBizId;
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const options = { method, headers };
  if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
    options.body = isFormData ? body : JSON.stringify(body);
  }

  const response = await fetch(endpoint, options);
  if (response.status === 401) {
    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_USER);
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    throw new Error('Session expired. Please log in again.');
  }

  const data = await response.json().catch(() => ({ success: response.ok }));
  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }
  return data;
};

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

export const STAGE_COLORS = {
  New: 'bg-sky-50 text-sky-700 border-sky-200',
  Contacted: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Replied: 'bg-violet-50 text-violet-700 border-violet-200',
  Interested: 'bg-amber-50 text-amber-700 border-amber-200',
  Demo: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  Quotation: 'bg-orange-50 text-orange-700 border-orange-200',
  Won: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Lost: 'bg-rose-50 text-rose-700 border-rose-200'
};

export const PRIORITY_COLORS = {
  Hot: 'bg-rose-100 text-rose-700 border-rose-200',
  Warm: 'bg-amber-100 text-amber-700 border-amber-200',
  Cold: 'bg-slate-100 text-slate-600 border-slate-200'
};

export const LOST_REASONS = [
  'Not interested right now',
  'Already has a website / vendor',
  'Budget too high',
  'Unreachable / No response',
  'Wrong / Invalid contact info',
  'Business closed',
  'Chose competitor',
  'Other'
];

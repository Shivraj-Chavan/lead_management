import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import { Users, Flame, Mail, Save, RefreshCw, UserPlus, Send } from 'lucide-react';

export default function AdminSettingsView({ showToast }) {
  const { teamUsers, refreshTeam } = useAuth();
  const [tab, setTab] = useState('scoring'); // 'scoring' | 'smtp' | 'users'
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);

  // New user form
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'SALES' });

  useEffect(() => {
    apiRequest('/api/v1/settings', 'GET')
      .then((res) => setSettings(res.settings))
      .catch((e) => showToast?.(e.message, 'error'));
  }, []);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/v1/settings', 'PUT', settings);
      showToast?.('Settings saved successfully', 'success');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecalculate = async () => {
    try {
      const res = await apiRequest('/api/v1/settings/recalculate-scores', 'POST');
      showToast?.(res.message, 'success');
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleTestSmtp = async () => {
    try {
      const res = await apiRequest('/api/v1/settings/test-smtp', 'POST', {});
      showToast?.(res.message, 'success');
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleAddUser = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/auth/users', 'POST', newUser);
      setNewUser({ name: '', email: '', password: '', role: 'SALES' });
      showToast?.('Team user added successfully', 'success');
      refreshTeam();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  if (!settings) return <div className="p-8 text-center text-xs text-slate-400">Loading settings...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">Admin Settings</h1>
          <p className="text-xs text-slate-500">Edit Hot/Warm/Cold scoring rules, connect your SMTP email account, and manage sales reps.</p>
        </div>

        <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 self-start">
          {[
            { id: 'scoring', label: 'Lead Scoring', icon: Flame },
            { id: 'smtp', label: 'Email Account (SMTP)', icon: Mail },
            { id: 'users', label: 'Sales Team', icon: Users }
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                  tab === t.id ? 'bg-brand-600 text-white' : 'text-slate-500'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. Scoring Rules */}
      {tab === 'scoring' && (
        <form onSubmit={handleSaveSettings} className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200">
              <label className="block text-xs font-bold text-rose-800 mb-1">🔥 Hot Lead Threshold (Min Score)</label>
              <input
                type="number"
                value={settings.hotThreshold}
                onChange={(e) => setSettings({ ...settings, hotThreshold: Number(e.target.value) })}
                className="w-full px-3 py-1.5 text-sm font-bold bg-white border border-rose-200 rounded-xl"
              />
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200">
              <label className="block text-xs font-bold text-amber-800 mb-1">Warm Lead Threshold (Min Score)</label>
              <input
                type="number"
                value={settings.warmThreshold}
                onChange={(e) => setSettings({ ...settings, warmThreshold: Number(e.target.value) })}
                className="w-full px-3 py-1.5 text-sm font-bold bg-white border border-amber-200 rounded-xl"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase text-slate-400">Scoring Rules (Points)</h3>
            {(settings.scoringRules || []).map((rule, idx) => (
              <div key={rule.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <label className="flex items-center gap-2.5 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rule.enabled !== false}
                    onChange={(e) => {
                      const next = [...settings.scoringRules];
                      next[idx] = { ...rule, enabled: e.target.checked };
                      setSettings({ ...settings, scoringRules: next });
                    }}
                  />
                  <span>{rule.label}</span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-slate-400">+</span>
                  <input
                    type="number"
                    value={rule.points}
                    onChange={(e) => {
                      const next = [...settings.scoringRules];
                      next[idx] = { ...rule, points: Number(e.target.value) };
                      setSettings({ ...settings, scoringRules: next });
                    }}
                    className="w-16 px-2 py-1 text-center font-bold bg-white border border-slate-200 rounded-lg"
                  />
                  <span className="text-slate-400">pts</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={handleRecalculate}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Recalculate All Existing Leads
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-md"
            >
              <Save className="w-3.5 h-3.5" /> Save Scoring Rules
            </button>
          </div>
        </form>
      )}

      {/* 2. SMTP Settings */}
      {tab === 'smtp' && (
        <form onSubmit={handleSaveSettings} className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">SMTP Host</label>
              <input
                value={settings.smtpHost}
                onChange={(e) => setSettings({ ...settings, smtpHost: e.target.value })}
                placeholder="smtp.gmail.com / smtp.zoho.com"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">SMTP Port</label>
              <input
                type="number"
                value={settings.smtpPort}
                onChange={(e) => setSettings({ ...settings, smtpPort: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">SMTP Username / Email</label>
              <input
                value={settings.smtpUser}
                onChange={(e) => setSettings({ ...settings, smtpUser: e.target.value })}
                placeholder="sales@youragency.com"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                SMTP Password / App Password {settings.smtpPassConfigured ? '(Saved)' : ''}
              </label>
              <input
                type="password"
                value={settings.smtpPass || ''}
                onChange={(e) => setSettings({ ...settings, smtpPass: e.target.value })}
                placeholder={settings.smtpPassConfigured ? 'Leave blank to keep existing' : 'Enter App Password'}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Sender Name</label>
              <input
                value={settings.fromName}
                onChange={(e) => setSettings({ ...settings, fromName: e.target.value })}
                placeholder="Vortex Sales Team"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Daily Sending Limit</label>
              <input
                type="number"
                min={1}
                value={settings.dailyEmailLimit}
                onChange={(e) => setSettings({ ...settings, dailyEmailLimit: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleTestSmtp}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <Send className="w-3.5 h-3.5" /> Send Test Email
            </button>
            <button type="submit" disabled={saving} className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold">
              <Save className="w-3.5 h-3.5" /> Save SMTP Config
            </button>
          </div>
        </form>
      )}

      {/* 3. Team & Sales Users */}
      {tab === 'users' && (
        <div className="space-y-4">
          <form onSubmit={handleAddUser} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            <input
              required
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              placeholder="Full Name"
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              required
              type="email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              placeholder="Email"
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <input
              required
              type="password"
              minLength={6}
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="Initial Password"
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
            >
              <option value="SALES">Sales User (Assigned Leads Only)</option>
              <option value="ADMIN">Admin (Full Access)</option>
            </select>
            <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold flex items-center justify-center gap-1">
              <UserPlus className="w-3.5 h-3.5" /> Add User
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {teamUsers.map((u) => (
              <div key={u.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-slate-900">{u.name} <span className="ml-1.5 text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{u.role}</span></p>
                  <p className="text-[11px] text-slate-500">{u.email} • {u.assignedLeadsCount || 0} assigned leads</p>
                </div>
                <button
                  onClick={async () => {
                    const nextRole = u.role === 'ADMIN' ? 'SALES' : 'ADMIN';
                    await apiRequest(`/api/v1/auth/users/${u.id}`, 'PATCH', { role: nextRole });
                    showToast?.(`Changed ${u.name} to ${nextRole}`, 'success');
                    refreshTeam();
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Switch to {u.role === 'ADMIN' ? 'Sales' : 'Admin'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

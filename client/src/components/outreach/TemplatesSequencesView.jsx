import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import { Mail, MessageCircle, Plus, Trash2, Play, Sparkles, Send } from 'lucide-react';

const MERGE_VARS = ['{{business_name}}', '{{category}}', '{{city}}', '{{phone}}', '{{sender_name}}'];

export default function TemplatesSequencesView({ showToast }) {
  const { isAdmin } = useAuth();
  const [subTab, setSubTab] = useState('templates'); // 'templates' | 'sequences'
  const [templates, setTemplates] = useState([]);
  const [sequences, setSequences] = useState([]);
  const [dailyUsage, setDailyUsage] = useState({ sentToday: 0, dailyLimit: 100, smtpConfigured: false });

  // New Template form
  const [tplForm, setTplForm] = useState({ channel: 'EMAIL', name: '', subject: '', body: '' });

  // New Sequence form
  const [seqName, setSeqName] = useState('');
  const [seqDesc, setSeqDesc] = useState('');
  const [seqSteps, setSeqSteps] = useState([
    { delayDays: 0, subject: 'Quick idea for {{business_name}}', body: 'Hi {{business_name}},\n\nI saw your {{category}} business in {{city}}...' },
    { delayDays: 3, subject: 'Following up — {{business_name}}', body: 'Hi {{business_name}},\n\nJust bumping this up in case you missed it!' }
  ]);

  const loadAll = async () => {
    try {
      const [tRes, sRes] = await Promise.all([
        apiRequest('/api/v1/templates', 'GET'),
        apiRequest('/api/v1/sequences', 'GET')
      ]);
      setTemplates(tRes.templates || []);
      setSequences(sRes.sequences || []);
      if (sRes.dailyEmailUsage) setDailyUsage(sRes.dailyEmailUsage);
    } catch (e) {
      showToast?.(e.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateTemplate = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/templates', 'POST', tplForm);
      setTplForm({ channel: 'EMAIL', name: '', subject: '', body: '' });
      showToast?.('Template saved', 'success');
      loadAll();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleCreateSequence = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/sequences', 'POST', { name: seqName, description: seqDesc, steps: seqSteps });
      setSeqName('');
      setSeqDesc('');
      showToast?.('Email sequence created', 'success');
      loadAll();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleRunDueNow = async () => {
    try {
      const res = await apiRequest('/api/v1/sequences/run-due', 'POST');
      showToast?.(`Sequence run: ${res.sentCount} sent, ${res.stoppedCount} auto-stopped`, 'success');
      loadAll();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">Templates & Email Sequences</h1>
          <p className="text-xs text-slate-500">
            Merge fields auto-fill business name, city, and category. Every sequence email includes a 1-click unsubscribe link.
          </p>
        </div>

        <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 self-start">
          <button
            onClick={() => setSubTab('templates')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${subTab === 'templates' ? 'bg-brand-600 text-white' : 'text-slate-500'}`}
          >
            Templates ({templates.length})
          </button>
          <button
            onClick={() => setSubTab('sequences')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${subTab === 'sequences' ? 'bg-brand-600 text-white' : 'text-slate-500'}`}
          >
            Email Sequences ({sequences.length})
          </button>
        </div>
      </div>

      {/* Daily Email Limit Banner */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div>
          <span className="font-bold text-slate-800">
            Daily Email Quota: {dailyUsage.sentToday} / {dailyUsage.dailyLimit} sent today
          </span>
          <span className={`ml-2 px-2 py-0.5 rounded-full font-bold text-[10px] ${dailyUsage.smtpConfigured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
            {dailyUsage.smtpConfigured ? 'SMTP Connected' : 'Configure SMTP in Admin Settings'}
          </span>
        </div>
        {isAdmin && subTab === 'sequences' && (
          <button
            onClick={handleRunDueNow}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand-600 text-white font-bold text-xs self-start sm:self-auto"
          >
            <Play className="w-3.5 h-3.5" /> Process Due Emails Now
          </button>
        )}
      </div>

      {subTab === 'templates' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Template List */}
          <div className="lg:col-span-2 space-y-3">
            {templates.map((t) => (
              <div key={t.id} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${t.channel === 'WHATSAPP' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}>
                      {t.channel}
                    </span>
                    <h3 className="font-bold text-sm text-slate-900">{t.name}</h3>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={async () => {
                        await apiRequest(`/api/v1/templates/${t.id}`, 'DELETE');
                        loadAll();
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {t.subject && <p className="text-xs font-semibold text-slate-700">Subject: {t.subject}</p>}
                <p className="text-xs text-slate-500 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">{t.body}</p>
              </div>
            ))}
          </div>

          {/* Create Template Form (Admin) */}
          {isAdmin && (
            <form onSubmit={handleCreateTemplate} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 self-start">
              <h3 className="font-black text-sm text-slate-900">New Template</h3>
              <select
                value={tplForm.channel}
                onChange={(e) => setTplForm({ ...tplForm, channel: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              >
                <option value="EMAIL">Email Template</option>
                <option value="WHATSAPP">WhatsApp Template (1-to-1 Manual)</option>
              </select>
              <input
                required
                value={tplForm.name}
                onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                placeholder="Template Name"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
              {tplForm.channel === 'EMAIL' && (
                <input
                  required
                  value={tplForm.subject}
                  onChange={(e) => setTplForm({ ...tplForm, subject: e.target.value })}
                  placeholder="Email Subject (supports {{business_name}})"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              )}
              <textarea
                rows={5}
                required
                value={tplForm.body}
                onChange={(e) => setTplForm({ ...tplForm, body: e.target.value })}
                placeholder="Write message body..."
                className="w-full p-3 text-xs border border-slate-200 rounded-xl"
              />
              <div className="flex flex-wrap gap-1">
                {MERGE_VARS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setTplForm({ ...tplForm, body: tplForm.body + ' ' + v })}
                    className="text-[10px] font-mono bg-slate-100 hover:bg-brand-50 text-slate-700 px-2 py-0.5 rounded-md"
                  >
                    + {v}
                  </button>
                ))}
              </div>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold">
                Save Template
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Existing Sequences */}
          <div className="space-y-3">
            {sequences.length === 0 ? (
              <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                No email sequences yet. Create one to follow up automatically (auto-stops on reply, unsubscribe, or bounce).
              </div>
            ) : (
              sequences.map((seq) => (
                <div key={seq.id} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-bold text-sm text-slate-900">{seq.name}</h3>
                      {seq.description && <p className="text-xs text-slate-500">{seq.description}</p>}
                    </div>
                    {isAdmin && (
                      <button
                        onClick={async () => {
                          await apiRequest(`/api/v1/sequences/${seq.id}`, 'DELETE');
                          loadAll();
                        }}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded bg-brand-50 text-brand-700">Active: {seq.stats.activeCount}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">Completed: {seq.stats.completedCount}</span>
                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700">Auto-Stopped: {seq.stats.stoppedCount}</span>
                  </div>
                  <div className="space-y-1.5 border-t border-slate-100 pt-2">
                    {seq.steps.map((st) => (
                      <div key={st.id} className="text-xs p-2 rounded-xl bg-slate-50">
                        <span className="font-bold text-brand-700">Step {st.stepOrder} (Wait {st.delayDays}d):</span>{' '}
                        <span className="font-semibold text-slate-800">{st.subject}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Create Sequence Form (Admin) */}
          {isAdmin && (
            <form onSubmit={handleCreateSequence} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 self-start">
              <h3 className="font-black text-sm text-slate-900">Create Email Sequence</h3>
              <p className="text-[11px] text-slate-400">
                Auto-stops on Reply, Unsubscribe, Bounce, or DNC. Unsubscribe link is appended automatically.
              </p>
              <input
                required
                value={seqName}
                onChange={(e) => setSeqName(e.target.value)}
                placeholder="Sequence Name (e.g. No-Website 3-Step Outreach)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
              <div className="space-y-3">
                {seqSteps.map((st, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>Step {idx + 1}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500 font-normal">Delay (days):</span>
                        <input
                          type="number"
                          min={0}
                          value={st.delayDays}
                          onChange={(e) => {
                            const copy = [...seqSteps];
                            copy[idx].delayDays = e.target.value;
                            setSeqSteps(copy);
                          }}
                          className="w-16 px-2 py-1 border border-slate-200 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                    <input
                      required
                      value={st.subject}
                      onChange={(e) => {
                        const copy = [...seqSteps];
                        copy[idx].subject = e.target.value;
                        setSeqSteps(copy);
                      }}
                      placeholder="Email subject"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                    <textarea
                      rows={3}
                      required
                      value={st.body}
                      onChange={(e) => {
                        const copy = [...seqSteps];
                        copy[idx].body = e.target.value;
                        setSeqSteps(copy);
                      }}
                      className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSeqSteps([...seqSteps, { delayDays: 4, subject: 'Final follow-up — {{business_name}}', body: '' }])}
                className="text-xs font-bold text-brand-600 hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Another Step
              </button>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold">
                Create Sequence
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

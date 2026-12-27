import React, { useState, useEffect } from 'react';
import {
  apiRequest,
  PIPELINE_STAGES,
  STAGE_COLORS,
  PRIORITY_COLORS,
  LOST_REASONS
} from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import {
  X,
  Phone,
  Mail,
  MessageCircle,
  Globe,
  Share2,
  MapPin,
  Calendar,
  FileText,
  Upload,
  Send,
  ShieldBan,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Paperclip,
  Download,
  StopCircle
} from 'lucide-react';

function renderClientTemplate(tpl, lead, user) {
  if (!tpl) return '';
  const map = {
    business_name: lead?.businessName || '',
    category: lead?.category || '',
    city: lead?.city || '',
    address: lead?.address || '',
    phone: lead?.mobileNumber || lead?.phone || '',
    email: lead?.email || '',
    website: lead?.website || '',
    sender_name: user?.name || 'Sales Team'
  };
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => map[k.toLowerCase()] ?? '');
}

export default function LeadDetailDrawer({ leadId, initialAction = null, onClose, onUpdated, showToast }) {
  const { user, isAdmin, teamUsers } = useAuth();
  const [detail, setDetail] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [sequences, setSequences] = useState([]);
  const [loading, setLoading] = useState(true);

  // Activity Log Form
  const [actTab, setActTab] = useState(initialAction || 'note'); // 'note' | 'call' | 'email' | 'whatsapp'
  const [noteText, setNoteText] = useState('');
  const [nextFollowUp, setNextFollowUp] = useState('');

  // Email Composer
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  // WhatsApp Composer (manual 1-to-1 redirect with pre-filled template text)
  const [selectedWaTemplateId, setSelectedWaTemplateId] = useState('');
  const [waMessage, setWaMessage] = useState('');
  const [waPendingLog, setWaPendingLog] = useState(false);

  // Consent Editor
  const [editingConsent, setEditingConsent] = useState(false);
  const [consentForm, setConsentForm] = useState({ status: 'NOT_ASKED', date: '', source: '' });

  // Lost Reason modal
  const [showLostPrompt, setShowLostPrompt] = useState(false);
  const [lostReason, setLostReason] = useState(LOST_REASONS[0]);
  const [lostNotes, setLostNotes] = useState('');

  const loadDetail = async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const [dRes, tRes, sRes] = await Promise.all([
        apiRequest(`/api/v1/leads/${leadId}`, 'GET'),
        apiRequest('/api/v1/templates', 'GET').catch(() => ({ templates: [] })),
        apiRequest('/api/v1/sequences', 'GET').catch(() => ({ sequences: [] }))
      ]);
      const loadedTemplates = tRes.templates || [];
      setDetail(dRes);
      setTemplates(loadedTemplates);
      setSequences(sRes.sequences || []);
      setNextFollowUp(dRes.lead?.nextFollowUpDate || new Date().toLocaleDateString('en-CA'));
      setConsentForm({
        status: dRes.lead?.whatsappOptInStatus || 'NOT_ASKED',
        date: dRes.lead?.whatsappOptInDate || new Date().toLocaleDateString('en-CA'),
        source: dRes.lead?.whatsappOptInSource || ''
      });

      // Auto-populate default WhatsApp template message with lead merge fields
      const firstWa = loadedTemplates.find((t) => t.channel === 'WHATSAPP');
      if (firstWa && dRes.lead) {
        setSelectedWaTemplateId(firstWa.id);
        setWaMessage(renderClientTemplate(firstWa.body, dRes.lead, user));
      } else if (dRes.lead) {
        setWaMessage(
          `Hi ${dRes.lead.businessName}! We noticed your ${dRes.lead.category || 'business'}${dRes.lead.city ? ` in ${dRes.lead.city}` : ''} and wanted to connect. - ${user?.name || 'Sales Team'}`
        );
      }
    } catch (e) {
      showToast?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [leadId]);

  if (!leadId) return null;

  const lead = detail?.lead;
  const activities = detail?.activities || [];
  const files = detail?.files || [];
  const enrollments = detail?.enrollments || [];
  const emailTemplates = templates.filter((t) => t.channel === 'EMAIL');
  const waTemplates = templates.filter((t) => t.channel === 'WHATSAPP');

  const canSendWhatsApp = Boolean(
    lead &&
    !lead.isDnc &&
    lead.whatsappOptInStatus !== 'OPTED_OUT' &&
    lead.phoneNormalized
  );

  const handleUpdateField = async (patch) => {
    if (patch.stage === 'Lost') {
      setShowLostPrompt(true);
      return;
    }
    try {
      await apiRequest(`/api/v1/leads/${lead.id}`, 'PATCH', patch);
      showToast?.('Lead updated', 'success');
      await loadDetail();
      onUpdated?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleLogActivity = async (e, type) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    try {
      await apiRequest(`/api/v1/leads/${lead.id}/activities`, 'POST', {
        type,
        title: type === 'CALL' ? 'Phone Call Logged' : 'Note Added',
        description: noteText,
        nextFollowUpDate: nextFollowUp || undefined
      });
      setNoteText('');
      showToast?.(`${type === 'CALL' ? 'Call' : 'Note'} added to timeline`, 'success');
      await loadDetail();
      onUpdated?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    if (!emailSubject.trim() || !emailBody.trim()) return;
    setSendingEmail(true);
    try {
      const res = await apiRequest('/api/v1/sequences/send-email', 'POST', {
        leadId: lead.id,
        subject: emailSubject,
        body: emailBody
      });
      showToast?.(res.message, 'success');
      setEmailSubject('');
      setEmailBody('');
      await loadDetail();
      onUpdated?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleOpenWhatsApp = () => {
    if (!canSendWhatsApp) return;
    const text = waMessage.trim() || `Hi ${lead.businessName}, `;
    const url = `https://wa.me/${lead.phoneNormalized}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setWaPendingLog(true);
  };

  const handleConfirmWhatsAppSent = async () => {
    try {
      await apiRequest(`/api/v1/leads/${lead.id}/activities`, 'POST', {
        type: 'WHATSAPP',
        title: 'WhatsApp Message Sent (Manual 1-to-1)',
        description: waMessage || 'Sent via WhatsApp chat',
        nextFollowUpDate: nextFollowUp || undefined
      });
      setWaPendingLog(false);
      setWaMessage('');
      showToast?.('WhatsApp message logged to timeline', 'success');
      await loadDetail();
      onUpdated?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleSaveConsent = async (e) => {
    e.preventDefault();
    await handleUpdateField({
      whatsappOptInStatus: consentForm.status,
      whatsappOptInDate: consentForm.status === 'OPTED_IN' ? (consentForm.date || new Date().toLocaleDateString('en-CA')) : null,
      whatsappOptInSource: consentForm.source
    });
    setEditingConsent(false);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiRequest(`/api/v1/leads/${lead.id}/files`, 'POST', fd, true);
      showToast?.(`Uploaded ${file.name}`, 'success');
      await loadDetail();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleAddDnc = async () => {
    const reason = window.prompt('Reason for adding to Do-Not-Contact list (blocks all outreach & survives re-imports):', 'Requested Do Not Contact');
    if (!reason) return;
    try {
      await apiRequest('/api/v1/dnc', 'POST', {
        leadId: lead.id,
        phone: lead.phone || lead.mobileNumber,
        email: lead.email,
        businessName: lead.businessName,
        reason
      });
      showToast?.('Added to Do-Not-Contact list. All outreach blocked.', 'info');
      await loadDetail();
      onUpdated?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-slate-50 h-full shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          {loading || !lead ? (
            <span className="text-xs text-slate-400">Loading lead details...</span>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-black text-slate-900 truncate">{lead.businessName}</h2>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${PRIORITY_COLORS[lead.priority]}`}>
                  {lead.priority} ({lead.score})
                </span>
                {lead.isDnc && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">DO NOT CONTACT</span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {lead.category || 'Local Business'} {lead.city ? `• ${lead.city}` : ''} • Source: {lead.source}
              </p>
            </div>
          )}
          <button onClick={onClose} className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        {!loading && lead && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* DNC Warning Banner */}
            {lead.isDnc && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
                <ShieldBan className="w-4 h-4 shrink-0 text-rose-600" />
                <span>This lead is on the Do-Not-Contact list. All Email, Sequence, and WhatsApp outreach is blocked.</span>
              </div>
            )}

            {/* Stage, Follow-up Date & Assignment Controls */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Pipeline Stage</label>
                <select
                  value={lead.stage}
                  onChange={(e) => handleUpdateField({ stage: e.target.value })}
                  className={`w-full text-xs font-bold px-2.5 py-2 rounded-xl border ${STAGE_COLORS[lead.stage]}`}
                >
                  {PIPELINE_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Next Follow-Up Date *</label>
                <input
                  type="date"
                  value={lead.nextFollowUpDate || ''}
                  onChange={(e) => handleUpdateField({ nextFollowUpDate: e.target.value })}
                  disabled={lead.stage === 'Won' || lead.stage === 'Lost'}
                  className="w-full text-xs font-mono font-bold px-2.5 py-2 rounded-xl border border-slate-200 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Assigned Rep</label>
                {isAdmin ? (
                  <select
                    value={lead.assignedTo || ''}
                    onChange={(e) => handleUpdateField({ assignedTo: e.target.value || null })}
                    className="w-full text-xs font-semibold px-2.5 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="">Unassigned</option>
                    {teamUsers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                ) : (
                  <p className="text-xs font-bold text-slate-700 py-2">{lead.assignedToName || user?.name}</p>
                )}
              </div>
            </div>

            {/* Contact Info & Opportunity Flags */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase text-slate-400">Contact & Digital Presence</h3>
                {!lead.isDnc && (
                  <button onClick={handleAddDnc} className="text-[11px] font-bold text-rose-600 hover:underline flex items-center gap-1">
                    <ShieldBan className="w-3 h-3" /> Add to Do-Not-Contact
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Mobile / Landline</span>
                  <div className="font-mono font-bold text-slate-800 mt-0.5 space-y-0.5">
                    {lead.mobileNumber && <p>📱 Mobile: {lead.mobileNumber}</p>}
                    {lead.landlineNumber && <p>☎️ Landline: {lead.landlineNumber}</p>}
                    {!lead.mobileNumber && !lead.landlineNumber && <p>{lead.phone || 'Not available'}</p>}
                    {!lead.phoneValid && <p className="text-rose-600 font-sans text-[11px]">⚠️ Flagged Invalid Number</p>}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Email</span>
                  <p className="font-mono font-bold text-slate-800 mt-0.5 truncate">{lead.email || 'Not available'}</p>
                  {!lead.emailValid && <p className="text-rose-600 text-[11px] font-bold">⚠️ Invalid Email</p>}
                  {lead.unsubscribed && <p className="text-rose-600 text-[11px] font-bold">Unsubscribed</p>}
                  {lead.emailBounced && <p className="text-rose-600 text-[11px] font-bold">Bounced</p>}
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Website</span>
                  {lead.noWebsite ? (
                    <p className="text-amber-700 font-bold mt-0.5 flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> No Website Flag</p>
                  ) : (
                    <a href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline font-semibold block truncate mt-0.5">
                      {lead.website}
                    </a>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Social Media</span>
                  {lead.noSocialMedia ? (
                    <p className="text-purple-700 font-bold mt-0.5 flex items-center gap-1"><Share2 className="w-3.5 h-3.5" /> No Social Media Flag</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 mt-0.5">
                      {Object.entries(lead.socialLinks || {}).map(([k, v]) => (
                        <a key={k} href={v} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-indigo-600 hover:underline capitalize">{k}</a>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {lead.address && (
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" /> {lead.address}
                </p>
              )}
            </div>

            {/* WhatsApp Consent Card */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <h3 className="text-xs font-extrabold uppercase text-slate-600">WhatsApp Opt-In Consent</h3>
                </div>
                <button
                  onClick={() => setEditingConsent(!editingConsent)}
                  className="text-xs font-bold text-brand-600 hover:underline"
                >
                  {editingConsent ? 'Cancel' : 'Update Consent'}
                </button>
              </div>

              {!editingConsent ? (
                <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                  <div>
                    <span
                      className={`font-bold px-2.5 py-0.5 rounded-full border ${
                        lead.whatsappOptInStatus === 'OPTED_IN'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : lead.whatsappOptInStatus === 'OPTED_OUT'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {lead.whatsappOptInStatus.replace('_', ' ')}
                    </span>
                    {lead.whatsappOptInDate && (
                      <span className="ml-2 text-slate-500">on {lead.whatsappOptInDate}</span>
                    )}
                    {lead.whatsappOptInSource && (
                      <span className="ml-2 text-slate-500">({lead.whatsappOptInSource})</span>
                    )}
                  </div>
                  {canSendWhatsApp ? (
                    <button
                      onClick={() => setActTab('whatsapp')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> Send on WhatsApp
                    </button>
                  ) : (
                    <span className="text-[11px] text-rose-500 italic">
                      WhatsApp disabled (DNC, Opted Out, or no phone)
                    </span>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveConsent} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <select
                    value={consentForm.status}
                    onChange={(e) => setConsentForm({ ...consentForm, status: e.target.value })}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl"
                  >
                    <option value="NOT_ASKED">Not Asked</option>
                    <option value="OPTED_IN">Opted In</option>
                    <option value="OPTED_OUT">Opted Out</option>
                  </select>
                  <input
                    type="date"
                    value={consentForm.date}
                    onChange={(e) => setConsentForm({ ...consentForm, date: e.target.value })}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl"
                  />
                  <input
                    type="text"
                    value={consentForm.source}
                    onChange={(e) => setConsentForm({ ...consentForm, source: e.target.value })}
                    placeholder="Source (e.g. Call, Form)"
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl"
                  />
                  <div className="sm:col-span-3 flex justify-end">
                    <button type="submit" className="px-4 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold">
                      Save Consent
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Active Email Sequences */}
            {enrollments.length > 0 && (
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
                <h3 className="text-xs font-extrabold uppercase text-slate-400">Email Sequences</h3>
                {enrollments.map((enr) => (
                  <div key={enr.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div>
                      <p className="font-bold text-slate-800">{enr.sequenceName}</p>
                      <p className="text-[11px] text-slate-500">
                        Status: <strong>{enr.status}</strong> {enr.stop_reason ? `(${enr.stop_reason})` : `• Step ${enr.current_step_order}`}
                      </p>
                    </div>
                    {enr.status === 'ACTIVE' && (
                      <button
                        onClick={async () => {
                          await apiRequest(`/api/v1/sequences/enrollments/${enr.id}/stop`, 'POST', { reason: 'Stopped by user' });
                          showToast?.('Sequence stopped', 'info');
                          loadDetail();
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 font-bold text-[11px]"
                      >
                        <StopCircle className="w-3.5 h-3.5" /> Stop
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Quick Action Composer Tabs */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="flex border-b border-slate-100 bg-slate-50/70 text-xs font-bold">
                {[
                  { id: 'note', label: 'Note' },
                  { id: 'call', label: 'Log Call' },
                  { id: 'email', label: 'Send Email' },
                  { id: 'whatsapp', label: 'Send WhatsApp' }
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActTab(t.id)}
                    className={`flex-1 py-2.5 text-center border-b-2 transition ${
                      actTab === t.id
                        ? t.id === 'whatsapp'
                          ? 'border-emerald-600 text-emerald-700 bg-white'
                          : 'border-brand-600 text-brand-700 bg-white'
                        : 'border-transparent text-slate-500'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="p-4">
                {(actTab === 'note' || actTab === 'call') && (
                  <form onSubmit={(e) => handleLogActivity(e, actTab === 'call' ? 'CALL' : 'NOTE')} className="space-y-3">
                    <textarea
                      rows={3}
                      required
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder={actTab === 'call' ? 'Summary of call outcome...' : 'Add internal note about this lead...'}
                      className="w-full p-3 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500 font-semibold">Next follow-up:</span>
                        <input
                          type="date"
                          value={nextFollowUp}
                          onChange={(e) => setNextFollowUp(e.target.value)}
                          className="px-2 py-1 border border-slate-200 rounded-lg font-mono text-xs"
                        />
                      </div>
                      <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold">
                        Save to Timeline
                      </button>
                    </div>
                  </form>
                )}

                {actTab === 'email' && (
                  lead.isDnc || lead.unsubscribed ? (
                    <p className="text-xs text-rose-600 font-bold">Email outreach is blocked (DNC or Unsubscribed).</p>
                  ) : (
                    <form onSubmit={handleSendEmail} className="space-y-2.5">
                      {emailTemplates.length > 0 && (
                        <select
                          onChange={(e) => {
                            const tpl = emailTemplates.find((t) => t.id === e.target.value);
                            if (tpl) {
                              setEmailSubject(renderClientTemplate(tpl.subject, lead, user));
                              setEmailBody(renderClientTemplate(tpl.body, lead, user));
                            }
                          }}
                          className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50"
                        >
                          <option value="">Insert an Email Template...</option>
                          {emailTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      )}
                      <input
                        type="text"
                        required
                        value={emailSubject}
                        onChange={(e) => setEmailSubject(e.target.value)}
                        placeholder="Subject line"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                      />
                      <textarea
                        rows={4}
                        required
                        value={emailBody}
                        onChange={(e) => setEmailBody(e.target.value)}
                        placeholder="Write your email (unsubscribe link is automatically appended)..."
                        className="w-full p-3 text-xs border border-slate-200 rounded-xl"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={sendingEmail}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" /> {sendingEmail ? 'Sending...' : 'Send Email'}
                        </button>
                      </div>
                    </form>
                  )
                )}

                {actTab === 'whatsapp' && (
                  lead.isDnc || lead.whatsappOptInStatus === 'OPTED_OUT' ? (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                      <ShieldBan className="w-4 h-4 shrink-0" />
                      <span>Blocked: This lead is on the Do-Not-Contact list or has Opted Out of WhatsApp.</span>
                    </div>
                  ) : !lead.phoneNormalized ? (
                    <p className="text-xs text-amber-700 font-semibold">
                      This lead does not have a valid phone number yet. Add a mobile number to send via WhatsApp.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] bg-emerald-50/70 border border-emerald-200/80 px-3 py-2 rounded-xl">
                        <span className="font-bold text-emerald-800">
                          WhatsApp To: <span className="font-mono">+{lead.phoneNormalized}</span>
                        </span>
                        {lead.whatsappOptInStatus === 'OPTED_IN' ? (
                          <span className="text-emerald-700 font-bold">✓ Opted-In</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateField({
                                whatsappOptInStatus: 'OPTED_IN',
                                whatsappOptInDate: new Date().toLocaleDateString('en-CA'),
                                whatsappOptInSource: 'Direct WhatsApp Chat'
                              })
                            }
                            className="text-amber-700 hover:underline font-bold"
                          >
                            Status: Not Asked (Click to Mark Opted-In)
                          </button>
                        )}
                      </div>

                      {waTemplates.length > 0 && (
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            WhatsApp Template
                          </label>
                          <select
                            value={selectedWaTemplateId}
                            onChange={(e) => {
                              setSelectedWaTemplateId(e.target.value);
                              const tpl = waTemplates.find((t) => t.id === e.target.value);
                              if (tpl) setWaMessage(renderClientTemplate(tpl.body, lead, user));
                            }}
                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 font-medium"
                          >
                            <option value="">-- Custom Message --</option>
                            {waTemplates.map((t) => (
                              <option key={t.id} value={t.id}>{t.name}</option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                          Message Text (Auto-filled in WhatsApp)
                        </label>
                        <textarea
                          rows={4}
                          value={waMessage}
                          onChange={(e) => setWaMessage(e.target.value)}
                          placeholder="Type or customize your WhatsApp message..."
                          className="w-full p-3 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={handleOpenWhatsApp}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Send on WhatsApp
                        </button>

                        {waPendingLog && (
                          <button
                            type="button"
                            onClick={handleConfirmWhatsAppSent}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> I Sent It — Log to Timeline
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Files Section */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase text-slate-400 flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5" /> Files & Quotations ({files.length})
                </h3>
                <label className="text-xs font-bold text-brand-600 hover:underline cursor-pointer flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Upload File
                  <input type="file" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
              {files.length > 0 && (
                <div className="space-y-1.5">
                  {files.map((f) => (
                    <div key={f.id} className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <span className="font-semibold text-slate-700 truncate">{f.originalName}</span>
                      <a
                        href={`/api/v1/leads/files/${f.id}?token=${encodeURIComponent(localStorage.getItem('leadflow_auth_token') || '')}`}
                        className="text-brand-600 hover:underline flex items-center gap-1 shrink-0 font-bold"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Unified Timeline */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-xs font-extrabold uppercase text-slate-400">Unified Activity Timeline ({activities.length})</h3>
              <div className="space-y-3">
                {activities.map((a) => (
                  <div key={a.id} className="flex gap-3 text-xs border-l-2 border-slate-200 pl-3 pb-1">
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{a.title}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(a.created_at).toLocaleString()}
                        </span>
                      </div>
                      {a.description && <p className="text-slate-600 mt-0.5 whitespace-pre-wrap">{a.description}</p>}
                      <p className="text-[10px] text-slate-400 mt-0.5">by {a.user_name || 'System'} • {a.type}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Lost Reason Modal inside Drawer */}
        {showLostPrompt && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiRequest(`/api/v1/leads/${lead.id}`, 'PATCH', { stage: 'Lost', lostReason, lostNotes });
                setShowLostPrompt(false);
                showToast?.('Lead marked as Lost', 'info');
                await loadDetail();
                onUpdated?.();
              }}
              className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3"
            >
              <h3 className="font-black text-sm text-slate-900">Why was this lead Lost?</h3>
              <select value={lostReason} onChange={(e) => setLostReason(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl">
                {LOST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <textarea rows={2} value={lostNotes} onChange={(e) => setLostNotes(e.target.value)} placeholder="Optional details..." className="w-full p-2.5 text-xs border border-slate-200 rounded-xl" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowLostPrompt(false)} className="px-3 py-1.5 text-xs font-bold text-slate-500">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold">Mark Lost</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

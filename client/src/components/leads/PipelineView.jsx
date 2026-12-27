import React, { useState, useEffect, useMemo } from 'react';
import {
  apiRequest,
  PIPELINE_STAGES,
  STAGE_COLORS,
  PRIORITY_COLORS,
  LOST_REASONS
} from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import {
  Search,
  LayoutGrid,
  Table2,
  Plus,
  Filter,
  Bookmark,
  Trash2,
  Globe,
  Share2,
  ShieldBan,
  AlertCircle,
  MessageCircle,
  X,
  CheckSquare,
  Users,
  Tag,
  Mail
} from 'lucide-react';

export default function PipelineView({ onOpenLead, showToast }) {
  const { isAdmin, teamUsers } = useAuth();
  const [viewMode, setViewMode] = useState('board'); // 'board' | 'table'
  const [leads, setLeads] = useState([]);
  const [savedViews, setSavedViews] = useState([]);
  const [sequences, setSequences] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [filters, setFilters] = useState({
    search: '',
    stage: 'ALL',
    priority: 'ALL',
    assignedTo: 'ALL',
    noWebsite: false,
    noSocialMedia: false,
    whatsappOptedIn: false,
    invalidContact: false
  });
  const [showFilters, setShowFilters] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkModal, setBulkModal] = useState(null); // 'ASSIGN' | 'STAGE' | 'TAG' | 'SEQUENCE'
  const [bulkValue, setBulkValue] = useState('');

  // Add Lead Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newLead, setNewLead] = useState({
    businessName: '',
    category: '',
    city: '',
    address: '',
    phone: '',
    email: '',
    website: '',
    socialLinks: '',
    source: 'MapsLeads (Bing Maps)',
    tags: '',
    nextFollowUpDate: new Date().toLocaleDateString('en-CA')
  });

  // Lost Reason Modal (enforced whenever moving a lead to Lost)
  const [lostModal, setLostModal] = useState(null); // { leadId, businessName }
  const [lostReason, setLostReason] = useState(LOST_REASONS[0]);
  const [lostNotes, setLostNotes] = useState('');

  // Save View Modal
  const [saveViewName, setSaveViewName] = useState('');
  const [showSaveView, setShowSaveView] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (filters.search) q.append('search', filters.search);
      if (filters.stage !== 'ALL') q.append('stage', filters.stage);
      if (filters.priority !== 'ALL') q.append('priority', filters.priority);
      if (filters.assignedTo !== 'ALL') q.append('assignedTo', filters.assignedTo);
      if (filters.noWebsite) q.append('noWebsite', 'true');
      if (filters.noSocialMedia) q.append('noSocialMedia', 'true');
      if (filters.whatsappOptedIn) q.append('whatsappOptedIn', 'true');
      if (filters.invalidContact) q.append('invalidContact', 'true');

      const [leadsRes, viewsRes, seqRes] = await Promise.all([
        apiRequest(`/api/v1/leads?${q.toString()}`, 'GET'),
        apiRequest('/api/v1/leads/views', 'GET').catch(() => ({ views: [] })),
        apiRequest('/api/v1/sequences', 'GET').catch(() => ({ sequences: [] }))
      ]);
      setLeads(leadsRes.leads || []);
      setSavedViews(viewsRes.views || []);
      setSequences(seqRes.sequences || []);
    } catch (e) {
      showToast?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters]);

  const handleStageChange = async (lead, nextStage) => {
    if (lead.stage === nextStage) return;
    if (nextStage === 'Lost') {
      setLostModal({ leadId: lead.id, businessName: lead.businessName });
      setLostReason(LOST_REASONS[0]);
      setLostNotes('');
      return;
    }
    try {
      const payload = { stage: nextStage };
      if (nextStage !== 'Won' && !lead.nextFollowUpDate) {
        payload.nextFollowUpDate = new Date().toLocaleDateString('en-CA');
      }
      await apiRequest(`/api/v1/leads/${lead.id}`, 'PATCH', payload);
      showToast?.(`Moved "${lead.businessName}" to ${nextStage}`, 'success');
      loadData();
    } catch (e) {
      showToast?.(e.message, 'error');
    }
  };

  const confirmLostStage = async (e) => {
    e.preventDefault();
    if (!lostModal) return;
    try {
      await apiRequest(`/api/v1/leads/${lostModal.leadId}`, 'PATCH', {
        stage: 'Lost',
        lostReason,
        lostNotes
      });
      showToast?.(`Marked "${lostModal.businessName}" as Lost`, 'info');
      setLostModal(null);
      loadData();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleCreateLead = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/leads', 'POST', newLead);
      showToast?.('Lead created successfully', 'success');
      setAddModalOpen(false);
      setNewLead({
        businessName: '',
        category: '',
        city: '',
        address: '',
        phone: '',
        email: '',
        website: '',
        socialLinks: '',
        source: 'MapsLeads (Bing Maps)',
        tags: '',
        nextFollowUpDate: new Date().toLocaleDateString('en-CA')
      });
      loadData();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleBulkExecute = async () => {
    if (selectedIds.length === 0) return;
    try {
      if (bulkModal === 'SEQUENCE') {
        const res = await apiRequest(`/api/v1/sequences/${bulkValue}/enroll`, 'POST', { leadIds: selectedIds });
        showToast?.(res.message, 'success');
      } else {
        const payload =
          bulkModal === 'ASSIGN'
            ? { assignedTo: bulkValue }
            : bulkModal === 'STAGE'
            ? { stage: bulkValue, lostReason: bulkValue === 'Lost' ? 'Bulk marked lost' : undefined }
            : bulkModal === 'TAG'
            ? { tag: bulkValue }
            : {};
        const res = await apiRequest('/api/v1/leads/bulk', 'POST', {
          leadIds: selectedIds,
          action: bulkModal,
          payload
        });
        showToast?.(res.message, 'success');
      }
      setSelectedIds([]);
      setBulkModal(null);
      setBulkValue('');
      loadData();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const handleSaveView = async (e) => {
    e.preventDefault();
    if (!saveViewName.trim()) return;
    try {
      await apiRequest('/api/v1/leads/views', 'POST', { name: saveViewName, filters, isShared: isAdmin });
      setSaveViewName('');
      setShowSaveView(false);
      showToast?.('Saved view created', 'success');
      loadData();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const groupedByStage = useMemo(() => {
    const map = {};
    PIPELINE_STAGES.forEach((s) => (map[s] = []));
    leads.forEach((l) => {
      if (map[l.stage]) map[l.stage].push(l);
      else map.New.push(l);
    });
    return map;
  }, [leads]);

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">Leads & Sales Pipeline</h1>
          <p className="text-xs text-slate-500">{leads.length} leads matching current view</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setViewMode('board')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                viewMode === 'board' ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Board
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                viewMode === 'table' ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Table
            </button>
          </div>

          <button
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm transition"
          >
            <Plus className="w-4 h-4" /> Add Lead
          </button>
        </div>
      </div>

      {/* Search, Quick Filter Chips & Saved Views */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Search business name, phone, email, city, or category..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={filters.priority}
              onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
              className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="ALL">All Priorities</option>
              <option value="Hot">🔥 Hot</option>
              <option value="Warm">Warm</option>
              <option value="Cold">Cold</option>
            </select>

            {isAdmin && (
              <select
                value={filters.assignedTo}
                onChange={(e) => setFilters({ ...filters, assignedTo: e.target.value })}
                className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white"
              >
                <option value="ALL">All Reps</option>
                <option value="UNASSIGNED">Unassigned</option>
                {teamUsers.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            )}

            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${
                showFilters ? 'bg-brand-50 text-brand-700 border-brand-200' : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              <Filter className="w-3.5 h-3.5" /> Flags
            </button>

            <button
              onClick={() => setShowSaveView(!showSaveView)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
            >
              <Bookmark className="w-3.5 h-3.5" /> Save View
            </button>
          </div>
        </div>

        {/* Toggleable Flag Chips */}
        {showFilters && (
          <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100">
            {[
              { key: 'noWebsite', label: '🌐 No Website' },
              { key: 'noSocialMedia', label: '📱 No Social Media' },
              { key: 'whatsappOptedIn', label: '💬 WhatsApp Opted-In' },
              { key: 'invalidContact', label: '⚠️ Invalid Phone/Email' }
            ].map((flag) => (
              <button
                key={flag.key}
                onClick={() => setFilters({ ...filters, [flag.key]: !filters[flag.key] })}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                  filters[flag.key]
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {flag.label}
              </button>
            ))}
            <button
              onClick={() =>
                setFilters({
                  search: '',
                  stage: 'ALL',
                  priority: 'ALL',
                  assignedTo: 'ALL',
                  noWebsite: false,
                  noSocialMedia: false,
                  whatsappOptedIn: false,
                  invalidContact: false
                })
              }
              className="text-xs font-semibold text-rose-600 hover:underline ml-2"
            >
              Reset all
            </button>
          </div>
        )}

        {/* Save View inline form */}
        {showSaveView && (
          <form onSubmit={handleSaveView} className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              required
              value={saveViewName}
              onChange={(e) => setSaveViewName(e.target.value)}
              placeholder="View name (e.g. Hot Leads - No Website)"
              className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
            />
            <button type="submit" className="px-3 py-1.5 bg-brand-600 text-white rounded-xl text-xs font-bold">
              Save
            </button>
          </form>
        )}

        {/* Saved Views Pills */}
        {savedViews.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
            <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Saved Views:</span>
            {savedViews.map((v) => (
              <div key={v.id} className="inline-flex items-center bg-indigo-50 border border-indigo-200 rounded-full pl-2.5 pr-1 py-0.5 text-[11px] font-bold text-indigo-700">
                <button onClick={() => setFilters({ ...filters, ...v.filters })} className="hover:underline">
                  {v.name}
                </button>
                <button
                  onClick={async () => {
                    await apiRequest(`/api/v1/leads/views/${v.id}`, 'DELETE');
                    loadData();
                  }}
                  className="ml-1 p-0.5 text-indigo-400 hover:text-rose-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-slate-900 text-white px-4 py-2.5 rounded-2xl flex items-center justify-between flex-wrap gap-2 shadow-lg">
          <span className="text-xs font-bold flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-brand-400" />
            {selectedIds.length} lead(s) selected
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            {isAdmin && (
              <button onClick={() => setBulkModal('ASSIGN')} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1">
                <Users className="w-3.5 h-3.5" /> Assign
              </button>
            )}
            <button onClick={() => setBulkModal('STAGE')} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold">
              Move Stage
            </button>
            <button onClick={() => setBulkModal('TAG')} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1">
              <Tag className="w-3.5 h-3.5" /> Tag
            </button>
            {sequences.length > 0 && (
              <button onClick={() => setBulkModal('SEQUENCE')} className="px-2.5 py-1 rounded-lg bg-brand-600 hover:bg-brand-500 text-xs font-semibold flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" /> Enroll Sequence
              </button>
            )}
            {isAdmin && (
              <button
                onClick={async () => {
                  if (!window.confirm(`Delete ${selectedIds.length} selected leads?`)) return;
                  await apiRequest('/api/v1/leads/bulk', 'POST', { leadIds: selectedIds, action: 'DELETE' });
                  setSelectedIds([]);
                  loadData();
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
            <button onClick={() => setSelectedIds([])} className="text-xs text-slate-400 hover:text-white ml-1">
              Clear
            </button>
          </div>
        </div>
      )}

      {/* BOARD VIEW (KANBAN) */}
      {viewMode === 'board' ? (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {PIPELINE_STAGES.map((stage) => {
            const stageLeads = groupedByStage[stage] || [];
            return (
              <div
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const draggedId = e.dataTransfer.getData('leadId');
                  const lead = leads.find((l) => l.id === draggedId);
                  if (lead) handleStageChange(lead, stage);
                }}
                className="w-72 shrink-0 bg-slate-100/80 rounded-2xl p-2.5 border border-slate-200/80 flex flex-col max-h-[72vh]"
              >
                <div className="flex items-center justify-between px-1.5 pb-2.5 mb-2 border-b border-slate-200/70">
                  <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${STAGE_COLORS[stage]}`}>
                    {stage}
                  </span>
                  <span className="text-xs font-bold text-slate-500">{stageLeads.length}</span>
                </div>

                <div className="space-y-2 overflow-y-auto flex-1 pr-0.5">
                  {stageLeads.length === 0 ? (
                    <div className="p-4 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-xl">
                      Drop lead here
                    </div>
                  ) : (
                    stageLeads.map((lead) => (
                      <div
                        key={lead.id}
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData('leadId', lead.id)}
                        onClick={() => onOpenLead(lead.id)}
                        className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs hover:border-brand-400 hover:shadow-sm transition cursor-pointer space-y-2"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <h4 className="font-bold text-xs text-slate-900 leading-snug">{lead.businessName}</h4>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${PRIORITY_COLORS[lead.priority]}`}>
                            {lead.priority}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-500 truncate">
                          {lead.category || 'Business'} {lead.city ? `• ${lead.city}` : ''}
                        </p>

                        <div className="flex items-center gap-1 flex-wrap">
                          {lead.noWebsite && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                              No Website
                            </span>
                          )}
                          {lead.noSocialMedia && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                              No Social
                            </span>
                          )}
                          {lead.whatsappOptInStatus === 'OPTED_IN' && !lead.isDnc && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              WA Opt-In
                            </span>
                          )}
                          {lead.isDnc && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                              DNC
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[10px] text-slate-400">
                          <span className="truncate">{lead.assignedToName || 'Unassigned'}</span>
                          {lead.nextFollowUpDate && (
                            <span className="font-mono font-semibold text-slate-600">
                              Due {lead.nextFollowUpDate.slice(5)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* TABLE VIEW */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[850px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <th className="p-3 w-10">
                  <input
                    type="checkbox"
                    checked={leads.length > 0 && selectedIds.length === leads.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? leads.map((l) => l.id) : [])}
                  />
                </th>
                <th className="p-3">Business & Flags</th>
                <th className="p-3">Contact</th>
                <th className="p-3">Priority</th>
                <th className="p-3">Stage</th>
                <th className="p-3">Follow-Up</th>
                <th className="p-3">Assigned</th>
                <th className="p-3 text-right">Outreach</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    No leads found. Try clearing filters or importing a MapsLeads CSV/Excel file.
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => onOpenLead(lead.id)}
                    className="hover:bg-slate-50 cursor-pointer transition"
                  >
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                      />
                    </td>
                    <td className="p-3">
                      <p className="font-bold text-slate-900">{lead.businessName}</p>
                      <p className="text-[11px] text-slate-400">{lead.category} {lead.city ? `• ${lead.city}` : ''}</p>
                      <div className="flex items-center gap-1 mt-1 flex-wrap">
                        {lead.noWebsite && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">No Website</span>}
                        {lead.noSocialMedia && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">No Social</span>}
                        {lead.isDnc && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">DNC</span>}
                      </div>
                    </td>
                    <td className="p-3 font-mono text-[11px]">
                      {lead.mobileNumber && <p className="text-slate-800">📱 {lead.mobileNumber}</p>}
                      {lead.landlineNumber && <p className="text-slate-500">☎️ {lead.landlineNumber}</p>}
                      {!lead.phoneValid && <p className="text-rose-600 font-sans font-bold">⚠️ Invalid phone</p>}
                      {lead.email && <p className="text-slate-500 truncate max-w-[180px]">{lead.email}</p>}
                      {!lead.emailValid && <p className="text-rose-600 font-sans font-bold">⚠️ Invalid email</p>}
                    </td>
                    <td className="p-3">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${PRIORITY_COLORS[lead.priority]}`}>
                        {lead.priority} ({lead.score})
                      </span>
                    </td>
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={lead.stage}
                        onChange={(e) => handleStageChange(lead, e.target.value)}
                        className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer ${STAGE_COLORS[lead.stage]}`}
                      >
                        {PIPELINE_STAGES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-600">
                      {lead.nextFollowUpDate || '—'}
                    </td>
                    <td className="p-3 text-slate-600 font-medium">
                      {lead.assignedToName || 'Unassigned'}
                    </td>
                    <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        {!lead.isDnc && lead.email && lead.emailValid && !lead.unsubscribed && (
                          <button
                            onClick={() => onOpenLead(lead.id, 'email')}
                            className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
                            title="Send Email"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!lead.isDnc && lead.whatsappOptInStatus !== 'OPTED_OUT' && lead.phoneNormalized && (
                          <button
                            onClick={() => onOpenLead(lead.id, 'whatsapp')}
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition"
                            title="Send on WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Lost Reason Modal */}
      {lostModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={confirmLostStage} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-black text-base text-slate-900">Mark "{lostModal.businessName}" as Lost</h3>
            <p className="text-xs text-slate-500">Please select why this lead was lost (required for sales reports).</p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Lost Reason *</label>
              <select
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              >
                {LOST_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Notes (optional)</label>
              <textarea
                rows={2}
                value={lostNotes}
                onChange={(e) => setLostNotes(e.target.value)}
                placeholder="Any helpful context..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLostModal(null)} className="px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">Confirm Lost</button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Action Modal */}
      {bulkModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <h3 className="font-black text-sm text-slate-900">
              Bulk {bulkModal} ({selectedIds.length} leads)
            </h3>
            {bulkModal === 'ASSIGN' && (
              <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl">
                <option value="">Select sales user...</option>
                {teamUsers.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
              </select>
            )}
            {bulkModal === 'STAGE' && (
              <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl">
                <option value="">Select stage...</option>
                {PIPELINE_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            )}
            {bulkModal === 'TAG' && (
              <input
                type="text"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                placeholder="Enter tag (e.g. Mumbai-Q1)"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            )}
            {bulkModal === 'SEQUENCE' && (
              <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl">
                <option value="">Select email sequence...</option>
                {sequences.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.steps.length} steps)</option>)}
              </select>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => { setBulkModal(null); setBulkValue(''); }} className="px-3 py-1.5 text-xs font-bold text-slate-500">Cancel</button>
              <button disabled={!bulkValue} onClick={handleBulkExecute} className="px-4 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold disabled:opacity-50">Apply</button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Lead Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleCreateLead} className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-3 my-8">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-black text-base text-slate-900">Add New Lead</h3>
              <button type="button" onClick={() => setAddModalOpen(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Business Name *</label>
                <input required value={newLead.businessName} onChange={(e) => setNewLead({ ...newLead, businessName: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Category</label>
                <input value={newLead.category} onChange={(e) => setNewLead({ ...newLead, category: e.target.value })} placeholder="e.g. Dental Clinic" className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">City</label>
                <input value={newLead.city} onChange={(e) => setNewLead({ ...newLead, city: e.target.value })} placeholder="e.g. Pune" className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Phone</label>
                <input value={newLead.phone} onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })} placeholder="+91 9876543210" className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Email</label>
                <input type="email" value={newLead.email} onChange={(e) => setNewLead({ ...newLead, email: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Website</label>
                <input value={newLead.website} onChange={(e) => setNewLead({ ...newLead, website: e.target.value })} placeholder="Leave blank if none" className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Next Follow-Up Date *</label>
                <input type="date" required value={newLead.nextFollowUpDate} onChange={(e) => setNewLead({ ...newLead, nextFollowUpDate: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Address</label>
                <input value={newLead.address} onChange={(e) => setNewLead({ ...newLead, address: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Social Links</label>
                <input value={newLead.socialLinks} onChange={(e) => setNewLead({ ...newLead, socialLinks: e.target.value })} placeholder="Instagram/FB URL" className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Tags (comma separated)</label>
                <input value={newLead.tags} onChange={(e) => setNewLead({ ...newLead, tags: e.target.value })} placeholder="BingMaps, HighValue" className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-500">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold">Save Lead</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { apiRequest, PRIORITY_COLORS, STAGE_COLORS } from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import {
  Flame,
  AlertTriangle,
  CalendarCheck,
  Sparkles,
  Phone,
  Mail,
  MessageCircle,
  Globe,
  Share2,
  ArrowRight,
  RefreshCw,
  Upload,
  Plus,
  ShieldBan
} from 'lucide-react';

export default function TodaysWorkView({ onOpenLead, onNavigateTab, showToast }) {
  const { user, isAdmin } = useAuth();
  const [data, setData] = useState({ overdue: [], dueToday: [], newAssigned: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [onlyMine, setOnlyMine] = useState(!isAdmin);

  const loadWork = async () => {
    setLoading(true);
    try {
      const today = new Date().toLocaleDateString('en-CA');
      const res = await apiRequest(`/api/v1/leads/todays-work?date=${today}&onlyMine=${onlyMine}`, 'GET');
      setData(res);
    } catch (e) {
      showToast?.(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWork();
  }, [onlyMine]);

  const handleQuickReschedule = async (e, lead, daysOffset) => {
    e.stopPropagation();
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    const nextDate = d.toLocaleDateString('en-CA');
    try {
      await apiRequest(`/api/v1/leads/${lead.id}`, 'PATCH', { nextFollowUpDate: nextDate });
      showToast?.(`Follow-up moved to ${nextDate}`, 'success');
      loadWork();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  const renderLeadRow = (lead, badgeTone) => (
    <div
      key={lead.id}
      onClick={() => onOpenLead(lead.id)}
      className="p-3.5 sm:p-4 bg-white hover:bg-slate-50/80 border border-slate-200/80 rounded-2xl transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
    >
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-sm text-slate-900 group-hover:text-brand-600 truncate">
            {lead.businessName}
          </span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${PRIORITY_COLORS[lead.priority] || ''}`}>
            {lead.priority === 'Hot' ? '🔥 ' : ''}{lead.priority} ({lead.score})
          </span>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${STAGE_COLORS[lead.stage] || ''}`}>
            {lead.stage}
          </span>
          {lead.isDnc && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white inline-flex items-center gap-1">
              <ShieldBan className="w-2.5 h-2.5" /> DNC
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-xs text-slate-500 flex-wrap">
          {lead.category && <span>{lead.category}</span>}
          {lead.city && <span>• {lead.city}</span>}
          {lead.mobileNumber && <span className="font-mono text-slate-700">• {lead.mobileNumber}</span>}
          {!lead.mobileNumber && lead.landlineNumber && <span className="font-mono text-slate-500">• Landline: {lead.landlineNumber}</span>}
          {lead.noWebsite && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 inline-flex items-center gap-1">
              <Globe className="w-2.5 h-2.5" /> No Website
            </span>
          )}
          {lead.noSocialMedia && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 inline-flex items-center gap-1">
              <Share2 className="w-2.5 h-2.5" /> No Social
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {lead.nextFollowUpDate && (
          <span
            className={`text-[11px] font-mono font-bold px-2 py-1 rounded-lg border ${
              badgeTone === 'overdue'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            Due: {lead.nextFollowUpDate}
          </span>
        )}

        {!lead.isDnc && (lead.mobileNumber || lead.phone) && (
          <a
            href={`tel:${lead.mobileNumber || lead.phone}`}
            onClick={(e) => e.stopPropagation()}
            className="p-2 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-600 hover:text-brand-700 transition"
            title="Call Lead"
          >
            <Phone className="w-3.5 h-3.5" />
          </a>
        )}

        {!lead.isDnc && lead.whatsappOptInStatus !== 'OPTED_OUT' && lead.phoneNormalized && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenLead(lead.id, 'whatsapp');
            }}
            className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition"
            title="Send on WhatsApp"
          >
            <MessageCircle className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          onClick={(e) => handleQuickReschedule(e, lead, 1)}
          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition"
          title="Move follow-up to tomorrow"
        >
          +1d
        </button>

        <button
          onClick={() => onOpenLead(lead.id)}
          className="p-2 rounded-xl bg-brand-50 text-brand-700 hover:bg-brand-100 transition"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  const stats = data.stats || {};

  return (
    <div className="space-y-6">
      {/* Greeting & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Today's Work — {user?.name?.split(' ')[0]}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Focus on overdue follow-ups, scheduled calls today, and newly assigned Bing Maps leads.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && (
            <button
              onClick={() => setOnlyMine(!onlyMine)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                onlyMine
                  ? 'bg-brand-50 text-brand-700 border-brand-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {onlyMine ? 'Showing: My Leads' : 'Showing: All Team'}
            </button>
          )}
          <button
            onClick={() => onNavigateTab('import')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 transition"
          >
            <Upload className="w-3.5 h-3.5" />
            Import MapsLeads
          </button>
          <button
            onClick={() => onNavigateTab('leads')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Open Pipeline
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-rose-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-rose-600 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Overdue</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900">{stats.overdueCount || 0}</p>
          <p className="text-[11px] text-slate-400">Needs immediate follow-up</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-amber-600 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Due Today</span>
            <CalendarCheck className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900">{stats.dueTodayCount || 0}</p>
          <p className="text-[11px] text-slate-400">Scheduled for today</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-brand-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-brand-600 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Hot Priority</span>
            <Flame className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900">{stats.hotCount || 0}</p>
          <p className="text-[11px] text-slate-400">{stats.noWebsiteCount || 0} without a website</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-600 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">New Assigned</span>
            <Sparkles className="w-4 h-4" />
          </div>
          <p className="text-2xl font-black text-slate-900">{stats.newAssignedCount || 0}</p>
          <p className="text-[11px] text-slate-400">{stats.totalOpen || 0} total open leads</p>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading today's follow-ups...
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Overdue */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-rose-700 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                Overdue Follow-ups ({data.overdue.length})
              </h2>
            </div>
            {data.overdue.length === 0 ? (
              <div className="p-5 rounded-2xl bg-white border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                All caught up! Zero overdue follow-ups.
              </div>
            ) : (
              <div className="space-y-2">{data.overdue.map((l) => renderLeadRow(l, 'overdue'))}</div>
            )}
          </section>

          {/* 2. Due Today */}
          <section className="space-y-2.5">
            <h2 className="text-sm font-extrabold text-amber-700 flex items-center gap-2">
              <CalendarCheck className="w-4 h-4" />
              Due Today ({data.dueToday.length})
            </h2>
            {data.dueToday.length === 0 ? (
              <div className="p-5 rounded-2xl bg-white border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                No follow-ups scheduled for today.
              </div>
            ) : (
              <div className="space-y-2">{data.dueToday.map((l) => renderLeadRow(l, 'today'))}</div>
            )}
          </section>

          {/* 3. New Assigned */}
          <section className="space-y-2.5">
            <h2 className="text-sm font-extrabold text-brand-700 flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              New Assigned Leads ({data.newAssigned.length})
            </h2>
            {data.newAssigned.length === 0 ? (
              <div className="p-5 rounded-2xl bg-white border border-dashed border-slate-200 text-xs text-slate-400 text-center">
                No untouched new leads. Import a MapsLeads Excel/CSV file to get started!
              </div>
            ) : (
              <div className="space-y-2">{data.newAssigned.map((l) => renderLeadRow(l, 'new'))}</div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

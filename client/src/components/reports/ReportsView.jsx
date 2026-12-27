import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/apiClient';
import { BarChart3, Trophy, Users, TrendingDown } from 'lucide-react';

export default function ReportsView() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/api/v1/reports/overview', 'GET')
      .then((res) => setReport(res.report))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-8 text-center text-xs text-slate-400">Loading reports...</div>;
  if (!report) return null;

  const s = report.summary || {};
  const maxFunnel = Math.max(1, ...(report.funnel || []).map((f) => f.count));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-slate-900">Sales & Pipeline Reports</h1>
        <p className="text-xs text-slate-500">Live conversion funnel, team performance, and lost reason analysis.</p>
      </div>

      {/* Top KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <p className="text-[11px] font-bold uppercase text-slate-400">Total Leads</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{s.totalLeads}</p>
          <p className="text-[11px] text-amber-600 font-semibold">{s.noWebsiteLeads} without website</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <p className="text-[11px] font-bold uppercase text-slate-400">Won Deals</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{s.wonLeads}</p>
          <p className="text-[11px] text-slate-500">Win Rate: {s.winRate}%</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <p className="text-[11px] font-bold uppercase text-slate-400">WhatsApp Opted-In</p>
          <p className="text-2xl font-black text-brand-600 mt-1">{s.whatsappOptedIn}</p>
          <p className="text-[11px] text-rose-500">{s.dncCount} DNC blocked</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <p className="text-[11px] font-bold uppercase text-slate-400">Emails Sent Today</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{s.emailsSentToday} / {s.dailyEmailLimit}</p>
          <p className="text-[11px] text-slate-400">Daily sending quota</p>
        </div>
      </div>

      {/* Funnel & Lost Reasons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-xs font-extrabold uppercase text-slate-500 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-brand-600" /> Pipeline Funnel
          </h3>
          <div className="space-y-2.5">
            {(report.funnel || []).map((f) => (
              <div key={f.stage} className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-slate-700">{f.stage}</span>
                  <span className="text-slate-900">{f.count}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-600 rounded-full"
                    style={{ width: `${Math.round((f.count / maxFunnel) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <h3 className="text-xs font-extrabold uppercase text-slate-500 flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4 text-rose-600" /> Lost Reasons Breakdown
          </h3>
          {(report.lostReasons || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No lost leads recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {report.lostReasons.map((lr) => (
                <div key={lr.reason} className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/50 border border-rose-100 text-xs">
                  <span className="font-semibold text-slate-800">{lr.reason}</span>
                  <span className="font-black text-rose-700">{lr.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sales Team Performance */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h3 className="text-xs font-extrabold uppercase text-slate-500 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600" /> Sales Rep Leaderboard
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 font-bold border-b">
              <tr>
                <th className="p-3">Sales Rep</th>
                <th className="p-3">Total Assigned</th>
                <th className="p-3">Open</th>
                <th className="p-3">Hot Leads</th>
                <th className="p-3">Won</th>
                <th className="p-3">Lost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(report.bySalesRep || []).map((r) => (
                <tr key={r.repName}>
                  <td className="p-3 font-bold text-slate-900">{r.repName}</td>
                  <td className="p-3">{r.totalLeads}</td>
                  <td className="p-3">{r.openCount}</td>
                  <td className="p-3 text-rose-600 font-bold">{r.hotCount}</td>
                  <td className="p-3 text-emerald-600 font-bold">{r.wonCount}</td>
                  <td className="p-3 text-slate-500">{r.lostCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

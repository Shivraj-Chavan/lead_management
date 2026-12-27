import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  Target,
  Sun,
  Kanban,
  Upload,
  FileText,
  Mail,
  ShieldBan,
  BarChart3,
  Settings,
  LogOut,
  Building2,
  Grid3X3,
  Menu,
  X
} from 'lucide-react';

const getBiz360HubUrl = () => {
  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') return 'http://localhost:5173';
    if (hostname === '69.62.84.113') return 'http://69.62.84.113:5173';
    if (hostname.includes('vortexwebtechnologies.com')) return 'https://biz360.vortexwebtechnologies.com';
    return `${protocol}//${hostname}:5173`;
  }
  return 'http://localhost:5173';
};

export default function Layout({ activeTab, onSelectTab, toast, children }) {
  const { user, isAdmin, business, businesses, switchBusiness, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;

  const navItems = [
    { id: 'today', label: "Today's Work", icon: Sun },
    { id: 'leads', label: 'Leads & Pipeline', icon: Kanban },
    { id: 'import', label: 'Import CSV/Excel', icon: Upload },
    { id: 'templates', label: 'Templates & Sequences', icon: Mail },
    { id: 'dnc', label: 'Do-Not-Contact', icon: ShieldBan },
    ...(isAdmin
      ? [
          { id: 'reports', label: 'Reports', icon: BarChart3 },
          { id: 'settings', label: 'Admin Settings', icon: Settings }
        ]
      : [])
  ];

  const mobileBottomItems = [
    { id: 'today', label: 'Today', icon: Sun },
    { id: 'leads', label: 'Pipeline', icon: Kanban },
    { id: 'import', label: 'Import', icon: Upload },
    { id: 'templates', label: 'Outreach', icon: Mail }
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Standalone Top Navbar (hidden when embedded inside Biz360 Core Shell iframe) */}
      {!isEmbedded && (
        <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-brand-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
                <Target className="w-4 h-4" />
              </div>
              <div>
                <span className="font-black text-sm text-slate-900 tracking-tight">Biz360 LeadFlow</span>
                <span className="hidden sm:inline-block ml-2 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-200">
                  {isAdmin ? 'Admin' : 'Sales'}
                </span>
              </div>
            </div>

            {businesses.length > 1 && (
              <div className="hidden md:flex items-center gap-1.5 ml-3 pl-3 border-l border-slate-200">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={business?.id || ''}
                  onChange={(e) => switchBusiness(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 focus:outline-none"
                >
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`${getBiz360HubUrl()}/dashboard`}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-brand-600 hover:bg-brand-50 transition"
              title="Back to Biz360 Core Hub"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Biz360 Hub</span>
            </a>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="text-right hidden sm:block">
                <p className="text-xs font-bold text-slate-800 leading-none">{user?.name}</p>
                <p className="text-[10px] text-slate-400">{business?.name || 'Workspace'}</p>
              </div>
              <button
                onClick={logout}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-56 shrink-0 bg-white border-r border-slate-200 flex-col p-3 justify-between sticky top-14 h-[calc(100vh-3.5rem)]">
          <nav className="space-y-1">
            <p className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
              Sales Workspace
            </p>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
                    active
                      ? 'bg-brand-600 text-white shadow-md shadow-brand-500/20'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-white' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
            <p className="text-[11px] font-bold text-slate-700 truncate">{business?.name || 'My Sales Team'}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              {isAdmin ? 'Admin — All Leads & Settings' : 'Sales Rep — Assigned Leads'}
            </p>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
            <div className="relative w-64 max-w-[80vw] bg-white h-full p-4 flex flex-col justify-between shadow-2xl">
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-3">
                  <span className="font-black text-sm text-slate-900">Biz360 LeadFlow</span>
                  <button onClick={() => setMobileMenuOpen(false)} className="p-1 text-slate-400">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          onSelectTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold ${
                          active ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
              <button
                onClick={logout}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 bg-rose-50"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6 pb-20 lg:pb-6 overflow-x-hidden">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-2 py-1.5 flex items-center justify-around">
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center py-1 px-3 rounded-xl ${
                active ? 'text-brand-600 font-bold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5">{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center py-1 px-3 rounded-xl text-slate-500"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] mt-0.5">More</span>
        </button>
      </nav>

      {/* Global Toast */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-5 right-5 z-50 animate-in fade-in slide-in-from-bottom-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold flex items-center gap-2 ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white border-rose-700'
                : toast.type === 'info'
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-emerald-600 text-white border-emerald-700'
            }`}
          >
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}

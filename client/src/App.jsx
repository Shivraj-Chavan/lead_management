import React, { useState } from 'react';
import { useAuth } from './context/AuthContext';
import LoginView from './components/auth/LoginView';
import Layout from './components/common/Layout';
import TodaysWorkView from './components/todays-work/TodaysWorkView';
import PipelineView from './components/leads/PipelineView';
import LeadDetailDrawer from './components/leads/LeadDetailDrawer';
import ImportWizardView from './components/import/ImportWizardView';
import TemplatesSequencesView from './components/outreach/TemplatesSequencesView';
import DncView from './components/dnc/DncView';
import ReportsView from './components/reports/ReportsView';
import AdminSettingsView from './components/settings/AdminSettingsView';

export default function App() {
  const { user, isAdmin, loading } = useAuth();
  const [activeTab, setActiveTab] = useState('today');
  const [selectedLead, setSelectedLead] = useState(null); // { id, action }
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => setToast(null), 4000);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <div className="w-9 h-9 border-4 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-500">Loading Biz360 LeadFlow...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  const openLead = (id, action = null) => setSelectedLead({ id, action });

  return (
    <Layout activeTab={activeTab} onSelectTab={setActiveTab} toast={toast}>
      {activeTab === 'today' && (
        <TodaysWorkView
          key={`today-${refreshKey}`}
          onOpenLead={openLead}
          onNavigateTab={setActiveTab}
          showToast={showToast}
        />
      )}
      {activeTab === 'leads' && (
        <PipelineView
          key={`leads-${refreshKey}`}
          onOpenLead={openLead}
          showToast={showToast}
        />
      )}
      {activeTab === 'import' && (
        <ImportWizardView
          showToast={showToast}
          onImportComplete={() => setRefreshKey((k) => k + 1)}
        />
      )}
      {activeTab === 'templates' && <TemplatesSequencesView showToast={showToast} />}
      {activeTab === 'dnc' && <DncView showToast={showToast} />}
      {activeTab === 'reports' && isAdmin && <ReportsView />}
      {activeTab === 'settings' && isAdmin && <AdminSettingsView showToast={showToast} />}

      {selectedLead && (
        <LeadDetailDrawer
          leadId={selectedLead.id}
          initialAction={selectedLead.action}
          onClose={() => setSelectedLead(null)}
          onUpdated={() => setRefreshKey((k) => k + 1)}
          showToast={showToast}
        />
      )}
    </Layout>
  );
}

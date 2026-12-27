import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import { ShieldBan, Plus, Trash2 } from 'lucide-react';

export default function DncView({ showToast }) {
  const { isAdmin } = useAuth();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ businessName: '', phone: '', email: '', reason: 'Requested Do Not Contact' });

  const loadDnc = async () => {
    try {
      const res = await apiRequest('/api/v1/dnc', 'GET');
      setItems(res.items || []);
    } catch (e) {}
  };

  useEffect(() => {
    loadDnc();
  }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/v1/dnc', 'POST', form);
      showToast?.(`Added to Do-Not-Contact (${res.affectedLeads} existing lead(s) blocked)`, 'success');
      setForm({ businessName: '', phone: '', email: '', reason: 'Requested Do Not Contact' });
      loadDnc();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
          <ShieldBan className="w-5 h-5 text-rose-600" /> Do-Not-Contact (DNC) List
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Contacts on this list are blocked from all Email, Sequence, and WhatsApp outreach — and remain blocked even if re-imported.
        </p>
      </div>

      <form onSubmit={handleAdd} className="bg-white p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-2.5">
        <input
          value={form.businessName}
          onChange={(e) => setForm({ ...form, businessName: e.target.value })}
          placeholder="Business Name"
          className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
        />
        <input
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          placeholder="Phone Number"
          className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
        />
        <input
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          placeholder="Email Address"
          className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
        />
        <input
          value={form.reason}
          onChange={(e) => setForm({ ...form, reason: e.target.value })}
          placeholder="Reason"
          className="px-3 py-2 text-xs border border-slate-200 rounded-xl"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1">
          <Plus className="w-4 h-4" /> Block Contact
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No contacts on Do-Not-Contact list.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-slate-900">{item.businessName || 'Blocked Contact'}</p>
                  <p className="font-mono text-[11px] text-slate-600">
                    {item.phoneNormalized && `Phone: ${item.phoneNormalized}`}{' '}
                    {item.email && `• Email: ${item.email}`}
                  </p>
                  <p className="text-[10px] text-slate-400">Reason: {item.reason} • Added by {item.addedByName}</p>
                </div>
                {isAdmin && (
                  <button
                    onClick={async () => {
                      await apiRequest(`/api/v1/dnc/${item.id}`, 'DELETE');
                      showToast?.('Removed from DNC list', 'info');
                      loadDnc();
                    }}
                    className="p-2 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

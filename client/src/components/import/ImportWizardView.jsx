import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { apiRequest } from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import {
  Upload,
  FileSpreadsheet,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ShieldBan,
  Sparkles
} from 'lucide-react';

const LEAD_FIELDS = [
  { key: 'businessName', label: 'Business Name *', hints: ['business', 'name', 'company', 'title'] },
  { key: 'category', label: 'Category', hints: ['category', 'type', 'industry', 'niche'] },
  { key: 'address', label: 'Address', hints: ['address', 'street', 'location'] },
  { key: 'city', label: 'City', hints: ['city', 'town', 'area'] },
  { key: 'phone', label: 'Phone', hints: ['phone', 'mobile', 'contact', 'tel', 'number'] },
  { key: 'email', label: 'Email', hints: ['email', 'mail'] },
  { key: 'website', label: 'Website', hints: ['website', 'url', 'web', 'site', 'domain'] },
  { key: 'socialLinks', label: 'Social Links', hints: ['social', 'facebook', 'instagram', 'linkedin'] },
  { key: 'source', label: 'Source', hints: ['source', 'origin'] },
  { key: 'tags', label: 'Tags', hints: ['tag', 'label', 'keyword'] }
];

export default function ImportWizardView({ showToast, onImportComplete }) {
  const { isAdmin, teamUsers } = useAuth();
  const [step, setStep] = useState(1); // 1: Upload, 2: Column Map, 3: Preview & Clean
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState([]);
  const [rawRows, setRawRows] = useState([]);
  const [mapping, setMapping] = useState({});
  const [previewData, setPreviewData] = useState(null);
  const [duplicateMode, setDuplicateMode] = useState('skip'); // 'skip' | 'merge'
  const [assignTo, setAssignTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);

  const loadHistory = async () => {
    try {
      const res = await apiRequest('/api/v1/imports/history', 'GET');
      setHistory(res.imports || []);
    } catch (e) {}
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target.result, { type: 'binary' });
        const sheetName = wb.SheetNames[0];
        const json = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
        if (!json.length) {
          showToast?.('The uploaded file is empty', 'error');
          return;
        }
        const cols = Object.keys(json[0]);
        setHeaders(cols);
        setRawRows(json);

        // Smart auto-mapping for MapsLeads / Bing Maps headers
        const autoMap = {};
        LEAD_FIELDS.forEach((f) => {
          const match = cols.find((c) => {
            const lower = c.toLowerCase();
            return f.hints.some((h) => lower.includes(h));
          });
          if (match) autoMap[f.key] = match;
        });
        setMapping(autoMap);
        setStep(2);
      } catch (err) {
        showToast?.('Failed to parse Excel/CSV file', 'error');
      }
    };
    reader.readAsBinaryString(file);
  };

  const buildMappedRows = () =>
    rawRows.map((row) => {
      const obj = {};
      LEAD_FIELDS.forEach((f) => {
        const col = mapping[f.key];
        obj[f.key] = col ? row[col] : '';
      });
      return obj;
    });

  const handleRunPreview = async () => {
    if (!mapping.businessName) {
      showToast?.('Please map the Business Name column first', 'error');
      return;
    }
    setLoading(true);
    try {
      const mapped = buildMappedRows();
      const res = await apiRequest('/api/v1/imports/preview', 'POST', { rows: mapped });
      setPreviewData(res);
      setStep(3);
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    setLoading(true);
    try {
      const mapped = buildMappedRows();
      const res = await apiRequest('/api/v1/imports/execute', 'POST', {
        fileName,
        rows: mapped,
        duplicateMode,
        assignTo: assignTo || null
      });
      const rec = res.importRecord;
      showToast?.(
        `Imported ${rec.importedCount} new leads (${rec.mergedCount} merged, ${rec.skippedCount} skipped)`,
        'success'
      );
      setStep(1);
      setRawRows([]);
      setPreviewData(null);
      loadHistory();
      onImportComplete?.();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async (importId) => {
    if (!window.confirm('Undo this import? All newly added leads from this file will be removed.')) return;
    try {
      const res = await apiRequest(`/api/v1/imports/${importId}/undo`, 'POST');
      showToast?.(res.message, 'info');
      loadHistory();
    } catch (err) {
      showToast?.(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-slate-900">Import MapsLeads (Excel / CSV)</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Upload Bing Maps exports, map columns, auto-split mobile/landline, detect duplicates & respect Do-Not-Contact.
        </p>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-2 text-xs font-bold">
        {[
          { num: 1, label: '1. Upload File' },
          { num: 2, label: '2. Map Columns' },
          { num: 3, label: '3. Clean & Preview' }
        ].map((s) => (
          <div
            key={s.num}
            className={`px-3 py-1.5 rounded-xl border ${
              step === s.num
                ? 'bg-brand-600 text-white border-brand-600'
                : step > s.num
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-white text-slate-400 border-slate-200'
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {/* STEP 1: Upload */}
      {step === 1 && (
        <label className="block bg-white border-2 border-dashed border-slate-300 hover:border-brand-500 rounded-3xl p-10 text-center cursor-pointer transition group">
          <div className="w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition">
            <FileSpreadsheet className="w-7 h-7" />
          </div>
          <p className="text-sm font-black text-slate-800">Click to upload Excel (.xlsx, .xls) or CSV</p>
          <p className="text-xs text-slate-400 mt-1">
            Supports MapsLeads / Bing Maps exports with Business Name, Category, Address, City, Phone, Email, Website, Social Links
          </p>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
        </label>
      )}

      {/* STEP 2: Column Mapping */}
      {step === 2 && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900">Map Columns from "{fileName}"</h2>
              <p className="text-xs text-slate-500">{rawRows.length} rows detected. We auto-matched common MapsLeads headers.</p>
            </div>
            <button onClick={() => setStep(1)} className="text-xs font-bold text-slate-500 hover:text-slate-800">
              Choose another file
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {LEAD_FIELDS.map((f) => (
              <div key={f.key} className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">{f.label}</label>
                <select
                  value={mapping[f.key] || ''}
                  onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value="">-- Ignore --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              onClick={handleRunPreview}
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md"
            >
              <span>{loading ? 'Analyzing...' : 'Preview & Detect Duplicates'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Cleaning & Duplicate Preview */}
      {step === 3 && previewData && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-lg font-black text-slate-900">{previewData.summary.totalRows}</p>
              <p className="text-[10px] font-bold text-slate-500 uppercase">Total Rows</p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
              <p className="text-lg font-black text-emerald-700">{previewData.summary.newCount}</p>
              <p className="text-[10px] font-bold text-emerald-600 uppercase">Ready New</p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
              <p className="text-lg font-black text-amber-700">{previewData.summary.duplicatesCount}</p>
              <p className="text-[10px] font-bold text-amber-600 uppercase">Duplicates</p>
            </div>
            <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200">
              <p className="text-lg font-black text-indigo-700">{previewData.summary.mobileCount}</p>
              <p className="text-[10px] font-bold text-indigo-600 uppercase">Mobile</p>
            </div>
            <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200">
              <p className="text-lg font-black text-sky-700">{previewData.summary.landlineCount}</p>
              <p className="text-[10px] font-bold text-sky-600 uppercase">Landline</p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200">
              <p className="text-lg font-black text-rose-700">
                {previewData.summary.invalidPhoneCount + previewData.summary.invalidEmailCount}
              </p>
              <p className="text-[10px] font-bold text-rose-600 uppercase">Invalid Info</p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-600 text-white">
              <p className="text-lg font-black">{previewData.summary.dncCount}</p>
              <p className="text-[10px] font-bold uppercase opacity-90">DNC Blocked</p>
            </div>
          </div>

          {/* Duplicate & Assignment Options */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-wrap text-xs">
              <span className="font-bold text-slate-700">If duplicate found (Phone / Email / Name+Address):</span>
              <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                <input type="radio" checked={duplicateMode === 'skip'} onChange={() => setDuplicateMode('skip')} />
                Skip duplicate
              </label>
              <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                <input type="radio" checked={duplicateMode === 'merge'} onChange={() => setDuplicateMode('merge')} />
                Merge missing fields
              </label>
            </div>

            {isAdmin && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-700">Assign to:</span>
                <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white">
                  <option value="">Myself</option>
                  {teamUsers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
            )}
          </div>

          {/* Preview Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-2xl max-h-80">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 sticky top-0 text-[10px] font-bold uppercase text-slate-500 border-b">
                <tr>
                  <th className="p-2.5">Business</th>
                  <th className="p-2.5">Phone Split</th>
                  <th className="p-2.5">Email</th>
                  <th className="p-2.5">Flags</th>
                  <th className="p-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewData.previewRows.map((r) => (
                  <tr key={r.rowIndex} className={r.isDnc ? 'bg-rose-50/40' : r.isDuplicate ? 'bg-amber-50/40' : ''}>
                    <td className="p-2.5">
                      <p className="font-bold text-slate-900">{r.businessName || '(Missing Name)'}</p>
                      <p className="text-[10px] text-slate-400">{r.category} {r.city ? `• ${r.city}` : ''}</p>
                    </td>
                    <td className="p-2.5 font-mono text-[11px]">
                      {r.mobileNumber && <span className="text-emerald-700">📱 {r.mobileNumber}</span>}
                      {r.landlineNumber && <span className="text-sky-700">☎️ {r.landlineNumber}</span>}
                      {!r.phoneValid && <span className="text-rose-600 font-sans font-bold">⚠️ Invalid ({r.phone})</span>}
                    </td>
                    <td className="p-2.5 text-[11px]">
                      {r.email || '—'}
                      {!r.emailValid && <span className="ml-1 text-rose-600 font-bold">⚠️ Invalid</span>}
                    </td>
                    <td className="p-2.5 space-x-1">
                      {r.noWebsite && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">No Web</span>}
                      {r.noSocialMedia && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">No Social</span>}
                    </td>
                    <td className="p-2.5">
                      {r.isDnc ? (
                        <span className="text-[10px] font-bold text-rose-600">DNC Blocked</span>
                      ) : r.isDuplicate ? (
                        <span className="text-[10px] font-bold text-amber-700">Dup ({r.duplicateReason})</span>
                      ) : (
                        <span className="text-[10px] font-bold text-emerald-700">New</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <button onClick={() => setStep(2)} className="px-4 py-2 text-xs font-bold text-slate-600">
              Back to Mapping
            </button>
            <button
              onClick={handleConfirmImport}
              disabled={loading}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{loading ? 'Importing...' : `Confirm & Import ${rawRows.length} Rows`}</span>
            </button>
          </div>
        </div>
      )}

      {/* Import History & Undo */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Import History & Undo</h3>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No imports yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.map((h) => (
              <div key={h.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-slate-900">
                    {h.fileName}{' '}
                    <span
                      className={`ml-1.5 text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        h.status === 'UNDONE' ? 'bg-slate-100 text-slate-500' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {h.status}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Imported: <strong>{h.importedCount}</strong> • Merged: {h.mergedCount} • Skipped: {h.skippedCount} • Invalid: {h.invalidCount} • DNC: {h.dncBlockedCount}
                  </p>
                  <p className="text-[10px] text-slate-400">by {h.importedByName} • {new Date(h.createdAt).toLocaleString()}</p>
                </div>
                {isAdmin && h.status === 'COMPLETED' && (
                  <button
                    onClick={() => handleUndo(h.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold border border-rose-200 self-start sm:self-center"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Undo Import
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

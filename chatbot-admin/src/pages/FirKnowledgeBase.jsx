import { useRef, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Upload, RefreshCw, Loader, X, RotateCcw, FileText, Search } from 'lucide-react';
import api from '../utils/api';
import Pagination from '../components/Pagination';

const ACCEPT = '.pdf,.jpg,.jpeg,.png';
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_SIZE = 50 * 1024 * 1024;
const MAX_FILES = 20;

const STATUS_STYLE = {
  uploaded: { label: 'Uploaded', bg: '#e0f2fe', color: '#17368d' },
  processing: { label: 'Processing', bg: '#fef3c7', color: '#92400e' },
  succeeded: { label: 'Processed', bg: '#dcfce7', color: '#11623f' },
  partially_succeeded: { label: 'Partly processed', bg: '#fef9c3', color: '#854d0e' },
  failed: { label: 'Failed', bg: '#fee2e2', color: '#991b1b' },
};

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function formatSize(bytes) {
  if (bytes == null || Number.isNaN(Number(bytes))) return '—';
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// The AI server may return a plain array or an object wrapping the list.
function normaliseList(data) {
  if (Array.isArray(data)) return { items: data, total: null };
  if (!data || typeof data !== 'object') return { items: [], total: 0 };
  const items = data.items || data.uploads || data.results || data.data || data.documents || [];
  const total = data.total ?? data.count ?? data.total_count ?? null;
  return { items: Array.isArray(items) ? items : [], total };
}

const idOf = (u) => u.upload_id || u.id || u.uploadId;
const nameOf = (u) => u.filename || u.original_filename || u.file_name || u.stored_filename || idOf(u) || 'FIR file';
const statusOf = (u) => u.extraction_status || u.status || 'uploaded';

function StatusBadge({ status, stage }) {
  const s = STATUS_STYLE[status] || { label: status, bg: '#e5e7eb', color: '#374151' };
  return (
    <span className="badge" style={{ background: s.bg, color: s.color }}>
      {s.label}{status === 'processing' && stage ? ` · ${stage}` : ''}
    </span>
  );
}

export default function FirKnowledgeBase() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);
  const [selected, setSelected] = useState([]);
  const [uploadError, setUploadError] = useState('');
  const [uploadMessage, setUploadMessage] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [search, setSearch] = useState('');
  const [statusOverrides, setStatusOverrides] = useState({});
  const [busyIds, setBusyIds] = useState({});

  const offset = (page - 1) * limit;
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['fir-uploads', limit, offset],
    queryFn: async () => (await api.get('/api/fir/uploads', { params: { limit, offset } })).data,
    placeholderData: keepPreviousData,
  });

  const { items, total } = normaliseList(data);
  const knownTotal = total ?? (items.length < limit ? offset + items.length : offset + items.length + 1);
  const rows = items.filter((u) => !search || nameOf(u).toLowerCase().includes(search.toLowerCase()));

  const handleSelect = (e) => {
    setUploadError('');
    setUploadMessage('');
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const bad = files.find((f) => !ALLOWED.includes(f.type));
    if (bad) return setUploadError(`"${bad.name}" is not a PDF, JPG or PNG file`);
    const big = files.find((f) => f.size > MAX_SIZE);
    if (big) return setUploadError(`"${big.name}" is larger than 50MB`);
    const next = [...selected, ...files].slice(0, MAX_FILES);
    if (selected.length + files.length > MAX_FILES) setUploadError(`Only ${MAX_FILES} files can be uploaded at a time`);
    setSelected(next);
  };

  const handleUpload = async () => {
    if (!selected.length) return;
    setIsUploading(true);
    setUploadError('');
    setUploadMessage('');
    try {
      const form = new FormData();
      selected.forEach((f) => form.append('files', f));
      await api.post('/api/fir/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      setUploadMessage(`${selected.length} FIR file(s) uploaded. Processing will start on the SAATHI AI server.`);
      setSelected([]);
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ['fir-uploads'] });
    } catch (err) {
      setUploadError(err.response?.data?.error || 'Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const checkStatus = async (id) => {
    setBusyIds((b) => ({ ...b, [id]: 'status' }));
    try {
      const { data: st } = await api.get(`/api/fir/uploads/${encodeURIComponent(id)}/status`);
      setStatusOverrides((s) => ({ ...s, [id]: st }));
    } catch (err) {
      setStatusOverrides((s) => ({ ...s, [id]: { extraction_status: 'failed', error: err.response?.data?.error || 'Status check failed' } }));
    } finally {
      setBusyIds((b) => ({ ...b, [id]: null }));
    }
  };

  const retryExtract = async (id) => {
    setBusyIds((b) => ({ ...b, [id]: 'extract' }));
    try {
      await api.post(`/api/fir/uploads/${encodeURIComponent(id)}/extract`);
      setStatusOverrides((s) => ({ ...s, [id]: { extraction_status: 'processing' } }));
    } catch (err) {
      setStatusOverrides((s) => ({ ...s, [id]: { ...(s[id] || {}), error: err.response?.data?.error || 'Retry failed' } }));
    } finally {
      setBusyIds((b) => ({ ...b, [id]: null }));
    }
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">AI Training</p>
          <h1 className="page-title">FIR Knowledge Base</h1>
        </div>
      </div>

      <section className="panel upload-panel">
        <div className="panel-header">
          <h2>Upload FIR files</h2>
        </div>
        <div className="upload-area">
          <div className="upload-prompt">
            <Upload size={32} />
            <p>Click to choose FIR files</p>
            <small>PDF, JPG or PNG · up to 50MB each · {MAX_FILES} files at a time</small>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            className="file-input-hidden"
            accept={ACCEPT}
            multiple
            disabled={isUploading}
            onChange={handleSelect}
          />
          <button type="button" className="btn-action" onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
            <FileText size={18} /> Choose files
          </button>
        </div>

        {selected.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 12px', display: 'grid', gap: 6 }}>
              {selected.map((f, i) => (
                <li key={`${f.name}-${i}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span className="filename-cell">{f.type === 'application/pdf' ? '📄' : '🖼️'} {f.name} <small>({formatSize(f.size)})</small></span>
                  {!isUploading && (
                    <button type="button" className="btn-icon" title="Remove" onClick={() => setSelected(selected.filter((_, j) => j !== i))}>
                      <X size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" className="btn-action" onClick={handleUpload} disabled={isUploading}>
              {isUploading ? (<><Loader size={18} className="spin" /> Uploading…</>) : (<><Upload size={18} /> Upload {selected.length} file(s)</>)}
            </button>
          </div>
        )}
        {uploadError && <div className="error-text">{uploadError}</div>}
        {uploadMessage && <div style={{ marginTop: 10, color: '#1F7A4D', fontWeight: 700 }}>{uploadMessage}</div>}
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2>Uploaded FIRs</h2>
          <div className="header-actions" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', opacity: 0.6 }} />
              <input
                type="text"
                placeholder="Search file name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 32 }}
              />
            </div>
            <button type="button" className="btn-icon" title="Refresh" onClick={() => { setStatusOverrides({}); refetch(); }}>
              <RefreshCw size={18} className={isFetching ? 'spin' : ''} />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="empty-state">Loading FIR uploads…</div>
        ) : error ? (
          <div className="empty-state">
            <p className="error-text">{error.response?.data?.error || 'Could not load FIR uploads from the SAATHI AI server.'}</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="empty-state">{search ? 'No FIR matches this search.' : 'No FIR files uploaded yet.'}</div>
        ) : (
          <>
            <div className="table-wrap scrollable">
              <table>
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Type</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th>Uploaded</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => {
                    const id = idOf(u);
                    const o = statusOverrides[id] || {};
                    const status = o.extraction_status || statusOf(u);
                    const err = o.error || u.error;
                    return (
                      <tr key={id || nameOf(u)}>
                        <td className="filename-cell" title={id}>{(u.media_type || '').includes('pdf') ? '📄' : '🖼️'} {nameOf(u)}</td>
                        <td>{u.media_type || '—'}</td>
                        <td>{formatSize(u.size_bytes)}</td>
                        <td>
                          <StatusBadge status={status} stage={o.stage || u.stage} />
                          {err && <div className="error-text" style={{ fontSize: '0.75rem' }}>{typeof err === 'string' ? err : JSON.stringify(err)}</div>}
                        </td>
                        <td>{formatDate(u.created_at || u.uploaded_at || u.extracted_at || u.updated_at)}</td>
                        <td>
                          <div className="action-buttons">
                            {id && (
                              <button type="button" className="btn-icon" title="Check status" disabled={!!busyIds[id]} onClick={() => checkStatus(id)}>
                                {busyIds[id] === 'status' ? <Loader size={18} className="spin" /> : <RefreshCw size={18} />}
                              </button>
                            )}
                            {id && (status === 'uploaded' || status === 'failed' || status === 'partially_succeeded') && (
                              <button type="button" className="btn-icon" title="Process again" disabled={!!busyIds[id]} onClick={() => retryExtract(id)}>
                                {busyIds[id] === 'extract' ? <Loader size={18} className="spin" /> : <RotateCcw size={18} />}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              limit={limit}
              total={knownTotal}
              onPageChange={setPage}
              onLimitChange={(n) => { setLimit(n); setPage(1); }}
            />
          </>
        )}
      </section>
    </div>
  );
}

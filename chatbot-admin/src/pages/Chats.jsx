import { useState, useMemo, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Copy, Download, Eye, EyeOff, Search, Trash2, ShieldAlert } from 'lucide-react';
import api from '../utils/api';
import { useDebounce } from '../hooks/useDebounce';
import { useAuth } from '../hooks/useAuth';
import { useTranslate } from '../contexts/LanguageContext';
import Pagination from '../components/Pagination';
import ViewChatModal from '../components/ViewChatModal';
import LoadingSkeleton from '../components/LoadingSkeleton';
import { maskEmail } from '../utils/masking';
import { formatRelativeTime } from '../utils/dateFormatter';

const LANG_COLORS = {
  English: '#dbe3f9',
  Hindi: '#ced9f7',
  Gujarati: '#b5c6f3',
};

function hasDownloadAccess(user) {
  return !!user?.permissions?.can_download;
}

function hasDeleteAccess(user) {
  return !!user?.permissions?.can_manage_users;
}

function AllConversationsTab({ onViewSession }) {
  const t = useTranslate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-chat-sessions-all', debouncedSearch, page, limit],
    queryFn: async () => {
      const params = new URLSearchParams({
        scope: 'all',
        page: String(page),
        limit: String(limit),
        includeDeleted: 'false',
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      const { data: res } = await api.get(`/api/admin/chat/sessions?${params.toString()}`);
      return res;
    },
  });

  const sessions = data?.sessions || [];
  const total = data?.total || 0;

  const downloadConversation = async (sessionId) => {
    const res = await api.get(`/api/admin/chat/sessions/${sessionId}/download`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `conversation-${sessionId.slice(0, 8)}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="toolbar">
        <label className="search-box">
          <Search size={17} />
          <input
            type="search"
            placeholder={t('searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('conversation')}</th>
              <th>{t('userColumn')}</th>
              <th>{t('messagesColumn')}</th>
              <th>{t('lastActivity')}</th>
              <th>{t('statusColumn')}</th>
              <th>{t('actionsColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && <LoadingSkeleton />}
            {!isLoading && sessions.length === 0 && (
              <tr>
                <td colSpan={6} className="empty-state">
                  No conversations available
                </td>
              </tr>
            )}
            {!isLoading &&
              sessions.map((s) => (
                <tr key={s.session_id}>
                  <td>{s.title}</td>
                  <td>{s.owner_name || s.owner_email || '—'}</td>
                  <td>{s.message_count}</td>
                  <td>{formatRelativeTime(s.last_message_at)}</td>
                  <td>
                    {s.deleted ? (
                      <span className="badge badge-no">{t('deleted')}</span>
                    ) : (
                      <span className="badge badge-yes">{t('active')}</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-icon"
                      title="View"
                      onClick={() => onViewSession(s.session_id)}
                    >
                      <Eye size={18} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      title="Download"
                      onClick={() => downloadConversation(s.session_id)}
                    >
                      <Download size={18} />
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <Pagination
        page={page}
        limit={limit}
        total={total}
        onPageChange={setPage}
        onLimitChange={(newLimit) => {
          setLimit(newLimit);
          setPage(1);
        }}
      />
    </>
  );
}

export default function Chats() {
  const { user } = useAuth();
  const t = useTranslate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewSession, setViewSession] = useState(null);
  const [revealedEmails, setRevealedEmails] = useState({});
  const canAccessPage = !!user?.permissions?.can_view_all_admin_chats;
  const canSeeVisitorChats = !!user?.permissions?.can_view_all_chats;
  const [activeTab, setActiveTab] = useState('others');

  const toggleRevealEmail = (sessionId) => {
    setRevealedEmails((prev) => ({
      ...prev,
      [sessionId]: !prev[sessionId],
    }));
  };

  const page = Number(searchParams.get('page')) || 1;
  const limit = Number(searchParams.get('limit')) || 20;
  const search = searchParams.get('search') || '';
  const language = searchParams.get('language') || 'All';
  const lead_status = searchParams.get('lead_status') || 'all';
  const date_from = searchParams.get('date_from') || '';
  const date_to = searchParams.get('date_to') || '';
  const sortBy = searchParams.get('sortBy') || 'created_at';
  const sortOrder = searchParams.get('sortOrder') || 'desc';

  const [searchInput, setSearchInput] = useState(search);
  const debouncedSearch = useDebounce(searchInput, 300);

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('limit', String(limit));
    if (debouncedSearch) p.set('search', debouncedSearch);
    if (language !== 'All') p.set('language', language);
    if (lead_status !== 'all') p.set('lead_status', lead_status);
    if (date_from) p.set('date_from', date_from);
    if (date_to) p.set('date_to', date_to);
    p.set('sortBy', sortBy);
    p.set('sortOrder', sortOrder);
    return p.toString();
  }, [page, limit, debouncedSearch, language, lead_status, date_from, date_to, sortBy, sortOrder]);

  // Sync debounced search to URL
  useEffect(() => {
    const current = searchParams.get('search') || '';
    if (debouncedSearch === current) return;
    const next = new URLSearchParams(searchParams);
    if (debouncedSearch) next.set('search', debouncedSearch);
    else next.delete('search');
    next.set('page', '1');
    setSearchParams(next, { replace: true });
  }, [debouncedSearch]);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-chats', queryString, activeTab],
    queryFn: async () => {
      if (activeTab === 'deleted') {
        // Fetch both deleted visitor chats and deleted admin chats
        const [visitorChats, adminChats] = await Promise.all([
          api.get(`/api/admin/chats?${queryString}&deleted=true`),
          canAccessPage
            ? api.get(`/api/admin/chat/sessions?scope=all&includeDeleted=true&page=1&limit=100`)
            : Promise.resolve({ data: { sessions: [] } }),
        ]);

        // Combine and merge deleted chats
        const visitorsData = visitorChats.data?.data || [];
        const adminData = adminChats.data?.sessions || [];

        // Filter only DELETED admin chats
        const deletedAdminChats = adminData.filter((s) => s.deleted);

        // Convert admin sessions to same format as visitor chats for consistency
        // Add a flag to indicate this is a user chat (admin chat)
        const adminAsVisitorFormat = deletedAdminChats.map((s) => ({
          session_id: s.session_id,
          name: s.owner_name,
          email: s.owner_email,
          message_count: s.message_count,
          created_at: s.created_at,
          title: s.title,
          is_user_chat: true, // Mark as admin/user chat
        }));

        // Mark visitor chats as visitor chats
        const visitorsWithFlag = visitorsData.map((v) => ({
          ...v,
          is_user_chat: false, // Mark as visitor chat
        }));

        return {
          data: [...visitorsWithFlag, ...adminAsVisitorFormat],
          total: visitorsWithFlag.length + adminAsVisitorFormat.length,
        };
      }

      let url = `/api/admin/chats?${queryString}`;
      const { data: res } = await api.get(url);
      return res;
    },
    enabled: canAccessPage && canSeeVisitorChats,
  });

  const updateParams = (updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k);
      else next.set(k, String(v));
    });
    setSearchParams(next);
  };

  const copyId = (id) => {
    navigator.clipboard.writeText(id);
  };

  const downloadSession = async (sessionId) => {
    const res = await api.get(`/api/admin/export/session/${sessionId}`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chat-${sessionId.slice(0, 8)}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const downloadAll = async () => {
    const res = await api.get(`/api/admin/export/all?${queryString}`, {
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chatbot-all-sessions-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const handleDelete = async (sessionId) => {
    if (!window.confirm(t('deleteSession'))) return;
    await api.delete(`/api/admin/chats/${sessionId}`);
    refetch();
  };

  const rows = data?.data || [];

  if (!canAccessPage) {
    return (
      <div className="empty-state" style={{ padding: '4rem 2rem' }}>
        <ShieldAlert size={32} style={{ marginBottom: 12, color: 'var(--muted)' }} />
        <p style={{ fontWeight: 600, color: 'var(--ink)', marginBottom: 4 }}>{t('accessRestricted')}</p>
        <p>{t('chatHistoryAdminOnly')}</p>
      </div>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{t('conversationIntelligence')}</p>
          <h1 className="page-title">{t('chatHistoryTitle')}</h1>
        </div>
      </div>

      <div className="section-buttons-group">
        <button
          type="button"
          className={`section-button ${activeTab === 'others' ? 'active' : ''}`}
          onClick={() => setActiveTab('others')}
        >
          All Conversations
        </button>
        <button
          type="button"
          className={`section-button ${activeTab === 'deleted' ? 'active' : ''}`}
          onClick={() => setActiveTab('deleted')}
        >
          {t('deletedChats')}
        </button>
      </div>

      {activeTab === 'others' && <AllConversationsTab onViewSession={(sessionId) => setViewSession({ sessionId, isUserChat: true })} />}

      {activeTab === 'deleted' && (
        <>
          <div className="toolbar">
            <label className="search-box">
              <Search size={17} />
              <input
                type="search"
                placeholder={t('searchNameEmail')}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </label>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('conversation')}</th>
                  <th>{t('userColumn')}</th>
                  <th>{t('messagesColumn')}</th>
                  <th>{t('lastActivity')}</th>
                  <th>{t('statusColumn')}</th>
                  <th>{t('actionsColumn')}</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && <LoadingSkeleton />}
                {!isLoading && data?.data?.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty-state">
                      {t('noDeletedChats')}
                    </td>
                  </tr>
                )}
                {!isLoading &&
                  data?.data?.map((row) => (
                    <tr key={row.session_id}>
                      <td>{row.name || row.title || '—'}</td>
                      <td>{row.email || '—'}</td>
                      <td>{row.message_count || 0}</td>
                      <td>{row.created_at ? formatRelativeTime(row.created_at) : '—'}</td>
                      <td>
                        <span className="badge badge-no">{t('deleted')}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-icon"
                          title={t('view')}
                          onClick={() => setViewSession({ sessionId: row.session_id, isUserChat: row.is_user_chat ?? false })}
                        >
                          <Eye size={18} />
                        </button>
                        {hasDownloadAccess(user) && (
                          <button
                            type="button"
                            className="btn-icon"
                            title={t('downloadCsv')}
                            onClick={() => downloadSession(row.session_id)}
                          >
                            <Download size={18} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={page}
            limit={limit}
            total={data?.total ?? 0}
            onPageChange={(p) => updateParams({ page: p })}
            onLimitChange={(l) => updateParams({ limit: l, page: 1 })}
          />
        </>
      )}


      {viewSession && (
        <ViewChatModal
          sessionId={viewSession.sessionId}
          isUserChat={viewSession.isUserChat}
          onClose={() => setViewSession(null)}
        />
      )}
    </>
  );
}

import { Activity } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import api from '../utils/api';
import { useAuth } from '../hooks/useAuth';
import { useTranslate } from '../contexts/LanguageContext';
import { useCurrency } from '../hooks/useCurrency';
import LanguagePie from '../components/LanguagePie';
import DailyActivityChart from '../components/DailyActivityChart';
import HourlyActivityChart from '../components/HourlyActivityChart';

export default function Dashboard() {
  const { user } = useAuth();
  const t = useTranslate();
  const { exchangeRate, convertAndFormat } = useCurrency();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const { data: stats } = await api.get('/api/admin/stats');
      return stats;
    },
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: tokenData } = useQuery({
    queryKey: ['token-usage-summary'],
    queryFn: async () => {
      try {
        const { data } = await api.get('/api/admin/ai-usage', {
          params: { period: 'daily' },
        });
        return data;
      } catch (error) {
        console.error('Failed to fetch token usage:', error);
        return null;
      }
    },
    refetchInterval: 10 * 60 * 1000,
  });

  // Calculate LLM and Embedding costs
  const llmData = tokenData?.by_vendor_model?.filter((v) => v.call_type === 'llm') || [];
  const embeddingData = tokenData?.by_vendor_model?.filter((v) => v.call_type === 'embedding') || [];
  const llmCost = llmData.reduce((sum, v) => sum + (v.cost_usd || 0), 0);
  const embeddingCost = embeddingData.reduce((sum, v) => sum + (v.cost_usd || 0), 0);
  const totalTokenCost = llmCost + embeddingCost;

  if (isLoading) {
    return (
      <>
        <h1 className="page-title">{t('dashboard')}</h1>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="stat-card">
              <div className="skeleton" style={{ height: 40, marginBottom: 8 }} />
              <div className="skeleton" style={{ height: 16, width: '60%' }} />
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{t('enterpriseInsights')}</p>
          <h1 className="page-title">{t('dashboard')}</h1>
        </div>
      </div>

      {/* Top Row: 3 Cards - Total Conversations, Ingested Documents, Ingested URLs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
        <div className="stat-card">
          <div className="value">{data?.total_chats ?? 0}</div>
          <div className="label">{t('totalConversations')}</div>
        </div>
        <div className="stat-card">
          <div className="value">{data?.total_documents ?? 0}</div>
          <div className="label">{t('ingestedDocuments')}</div>
        </div>
        <div className="stat-card">
          <div className="value">{data?.total_urls ?? 0}</div>
          <div className="label">{t('ingestedURLs')}</div>
        </div>
      </div>

      {/* Bottom Row: 3 Cards - Token Usage, Language Breakdown, Deleted Chats (Admin Only) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
        <div className="stat-card">
          <div className="value">{convertAndFormat(totalTokenCost)}</div>
          <div className="label">{t('tokenUsageCost')}</div>
          <div style={{ fontSize: '0.75rem', color: '#999', marginTop: '4px' }}>
            ≈ ${totalTokenCost.toFixed(2)} USD
          </div>
        </div>
        <div className="stat-card">
          <div className="label" style={{ marginBottom: 8 }}>
            {t('languageBreakdown')}
          </div>
          <LanguagePie data={data?.language_breakdown} />
        </div>
        <div className="stat-card">
          <div className="value">{data?.user_chats_count ?? 0}</div>
          <div className="label">My Chats</div>
        </div>
      </div>

      <div className="chart-card">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>
          <Activity size={18} /> {t('dailyActivityChart')} (last 30 days)
        </h2>
        <DailyActivityChart dailyStats={data?.daily_stats} />
      </div>

      <div className="chart-card">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>
          <Activity size={18} /> {t('hourlyActivityChart')} (last 30 days)
        </h2>
        <HourlyActivityChart
          distribution={data?.dashboard_cards?.avg_chat_time?.distribution}
          peakHour={data?.dashboard_cards?.avg_chat_time?.peak_hour}
        />
      </div>
    </>
  );
}

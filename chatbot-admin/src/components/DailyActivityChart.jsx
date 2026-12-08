import {
  Line,
  LineChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

/**
 * Line chart for daily conversation activity over last 30 days.
 */
export default function DailyActivityChart({ dailyStats = [] }) {
  const data = [...dailyStats].reverse().map((d) => ({
    date: d.date?.slice(5) || d.date,
    total: d.total,
  }));

  if (!data.length) {
    return <p className="empty-state">No activity data yet</p>;
  }

  return (
    <ResponsiveContainer width="100%" height={360}>
      <LineChart data={data} margin={{ top: 10, right: 30, left: 0, bottom: 20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11, fill: '#6b7280' }}
          axisLine={{ stroke: '#e5e7eb' }}
        />
        <YAxis
          tick={{ fontSize: 11, fill: '#6b7280' }}
          axisLine={{ stroke: '#e5e7eb' }}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: 'rgba(255, 255, 255, 0.98)',
            border: '1px solid #e5e7eb',
            borderRadius: '8px',
            padding: '12px',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)',
          }}
          cursor={{ stroke: '#3B63C4', strokeWidth: 2 }}
        />
        <Legend wrapperStyle={{ paddingTop: '1.5rem' }} />
        <Line
          type="monotone"
          dataKey="total"
          stroke="#3B63C4"
          strokeWidth={2}
          dot={{ fill: '#3B63C4', r: 4 }}
          activeDot={{ r: 6 }}
          name="Total Conversations"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

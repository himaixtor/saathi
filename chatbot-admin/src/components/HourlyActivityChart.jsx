import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

export default function HourlyActivityChart({ distribution = [], peakHour }) {
  // Format hour to 12-hour format
  const formatHour = (hour) => {
    if (hour === 0) return '12 AM';
    if (hour < 12) return `${hour} AM`;
    if (hour === 12) return '12 PM';
    return `${hour - 12} PM`;
  };

  // Prepare data for chart - ensure all 24 hours are included
  const allHours = Array.from({ length: 24 }, (_, i) => i);
  const dataMap = new Map(distribution.map(item => [item.hour, item]));

  const data = allHours.map((hour) => {
    const item = dataMap.get(hour);
    return {
      hour: hour,
      hourLabel: formatHour(hour),
      count: item?.count || 0,
      percentage: item ? parseFloat(item.percentage) : 0,
    };
  });

  if (!data || data.length === 0) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#6D6E70' }}>
        No hourly data available yet
      </div>
    );
  }

  const peakData = data.find(d => d.hour === peakHour);

  return (
    <>
      {/* Chart */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h3 style={{ margin: '0 0 1rem 0', fontSize: '1rem', fontWeight: 600, color: '#0F172A' }}>
          💬 Chat Activity by Hour
        </h3>
        <ResponsiveContainer width="100%" height={320}>
          <AreaChart
            data={data}
            margin={{ top: 10, right: 30, left: 0, bottom: 60 }}
          >
            <defs>
              <linearGradient id="colorHourly" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3B63C4" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#3B63C4" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
            <XAxis
              dataKey="hourLabel"
              tick={{ fontSize: 12, fill: '#6b7280' }}
              tickInterval={2}
              angle={-45}
              textAnchor="end"
              height={80}
              axisLine={{ stroke: '#e5e7eb' }}
            />
            <YAxis
              label={{ value: 'Chats', angle: -90, position: 'insideLeft', offset: 10, style: { fontSize: 12, fill: '#6b7280' } }}
              tick={{ fontSize: 12, fill: '#6b7280' }}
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
              formatter={(value) => [value, 'Chats']}
              labelFormatter={(label) => `Time: ${label}`}
              cursor={{ stroke: '#3B63C4', strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey="count"
              stroke="#3B63C4"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#colorHourly)"
              name="Chats per Hour"
              isAnimationActive={true}
              dot={{ fill: '#3B63C4', r: 4 }}
              activeDot={{ r: 6, fill: '#1B3A8C' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

import React from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney, formatShortDate } from '../utils/format';

function CustomTooltip({ active, payload, precision }) {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0]?.payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">
        {formatShortDate(point.date)} ({point.date})
      </div>
      <div className="chart-tooltip-row">
        <span style={{ color: '#b4ab99' }}>Daily spend</span>
        <strong className="mono" style={{ color: '#ffd15c' }}>
          {formatMoney(point.total, precision)}
        </strong>
      </div>
      <div className="chart-tooltip-row">
        <span style={{ color: '#b4ab99' }}>Monthly run rate / day</span>
        <strong className="mono" style={{ color: '#2ce6ff' }}>
          {formatMoney(point.forecastAvg, precision)}
        </strong>
      </div>
      {point.hasAnomaly && (
        <div
          style={{
            marginTop: '6px',
            paddingTop: '6px',
            borderTop: '1px solid rgba(255, 171, 74, 0.28)',
            color: '#ffab4a',
            fontWeight: 600,
          }}
        >
          Anomaly detected: {point.anomalies.map((a) => a.group.replace('/', ' · ')).join(', ')}
        </div>
      )}
    </div>
  );
}

function AnomalyDot({ cx, cy, payload }) {
  if (!payload || !payload.hasAnomaly || cx == null || cy == null) {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={3.5}
        fill="#ffd15c"
        stroke="#090b10"
        strokeWidth={1.5}
      />
    );
  }
  return (
    <g>
      <circle cx={cx} cy={cy} r={10} fill="rgba(255, 176, 46, 0.28)" />
      <circle
        cx={cx}
        cy={cy}
        r={5}
        fill="#ffb02e"
        stroke="#090b10"
        strokeWidth={2}
      />
    </g>
  );
}

export default function SpendingChart({ daily, precision = 2, showTable = true }) {
  const chartData = daily.map((d) => ({
    ...d,
    shortDate: formatShortDate(d.date),
  }));

  return (
    <div>
      <div className="chart-box">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: -6, bottom: 4 }}>
            <defs>
              <linearGradient id="cwSpendArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#ffe07d" stopOpacity={0.55} />
                <stop offset="55%" stopColor="#d4941e" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#d4941e" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 209, 92, 0.12)" vertical={false} />
            <XAxis
              dataKey="shortDate"
              stroke="#b4ab99"
              fontSize={12}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              stroke="#b4ab99"
              fontSize={12}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `$${v.toFixed(0)}`}
            />
            <Tooltip content={<CustomTooltip precision={precision} />} />
            <Legend wrapperStyle={{ fontSize: '12.5px', paddingTop: '8px' }} />
            <Area
              type="monotone"
              dataKey="total"
              name="Daily Spend (USD)"
              stroke="#ffd15c"
              strokeWidth={2.6}
              fill="url(#cwSpendArea)"
              dot={<AnomalyDot />}
              activeDot={{ r: 6, fill: '#ffe27a', stroke: '#ffffff', strokeWidth: 2 }}
              animationDuration={650}
            />
            <Line
              type="monotone"
              dataKey="forecastAvg"
              name="Projected Daily Baseline"
              stroke="#2ce6ff"
              strokeWidth={1.8}
              strokeDasharray="6 4"
              dot={false}
              animationDuration={650}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {showTable && (
        <details className="details-toggle">
          <summary>View daily amounts ({daily.length} billing days)</summary>
          <div className="table-scroll" style={{ marginTop: '10px', maxBlockSize: '260px', overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Daily Spend</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {daily.map((day) => (
                  <tr key={day.date}>
                    <td className="mono">{day.date}</td>
                    <td className="mono">{formatMoney(day.total, precision)}</td>
                    <td>
                      {day.hasAnomaly ? (
                        <span className="badge badge-warning">Anomaly spike</span>
                      ) : (
                        <span className="badge badge-good">Normal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

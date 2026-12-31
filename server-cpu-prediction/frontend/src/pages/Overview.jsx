import { useState, useEffect } from 'react'
import {
  AreaChart, Area, BarChart, Bar, ScatterChart, Scatter,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, Cell
} from 'recharts'
import { Thermometer, Cpu, Droplets, Wind, Activity, AlertCircle, Zap, Server } from 'lucide-react'
import { getMetrics, getDatasetStats } from '../services/api'

function StatCard({ icon: Icon, label, value, unit, sub, color }) {
  return (
    <div className="stat-card">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-text-secondary text-xs font-medium uppercase tracking-wide">{label}</span>
        <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${color}1A` }}>
          <Icon size={15} style={{ color }} />
        </div>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-bold text-text-primary">{value}</span>
        {unit && <span className="text-text-secondary text-sm">{unit}</span>}
      </div>
      {sub && <p className="text-text-secondary text-[11px] mt-0.5">{sub}</p>}
    </div>
  )
}

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload?.length) {
    return (
      <div className="bg-card border border-card-border rounded-lg p-3 text-xs shadow-lg">
        {label !== undefined && label !== '' && <p className="text-text-secondary mb-1 font-medium">{label}</p>}
        {payload.map((p, i) => (
          <p key={i} style={{ color: p.color || p.fill }}>
            {p.name}: <span className="font-semibold">{typeof p.value === 'number' ? p.value.toFixed(1) : p.value}</span>
          </p>
        ))}
      </div>
    )
  }
  return null
}

export default function Overview() {
  const [metrics, setMetrics] = useState(null)
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    Promise.all([getMetrics(), getDatasetStats()])
      .then(([metricsRes, statsRes]) => {
        setMetrics(metricsRes.data)
        setStats(statsRes.data)
        setLoading(false)
      })
      .catch(err => {
        setError(err.response?.data?.detail || 'Failed to load data. Make sure models are trained.')
        setLoading(false)
      })
  }, [])

  if (loading) return (
    <div className="flex items-center justify-center h-64 text-text-secondary">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
        <p>Loading HEATWISE OCP telemetry…</p>
      </div>
    </div>
  )

  if (error) return (
    <div className="flex items-center justify-center h-64">
      <div className="text-center card max-w-md">
        <AlertCircle size={32} className="text-warning mx-auto mb-3" />
        <p className="text-text-primary font-semibold mb-1">Backend not ready</p>
        <p className="text-text-secondary text-sm">{error}</p>
        <p className="text-text-secondary text-xs mt-3 font-mono bg-bg rounded px-3 py-2">cd backend && python train.py</p>
      </div>
    </div>
  )

  const ds = metrics.dataset_stats
  const rfMetrics = metrics.model_metrics?.['Random Forest'] || {}
  const tempDrop = (ds.air_avg_temp - ds.hybrid_avg_temp)
  const peakDrop = (ds.air_max_temp - ds.hybrid_max_temp)

  const featureImpData = Object.entries(metrics.feature_importance || {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({
      feature: k.replaceAll('_', ' ').replace(' pct', ' %').replace(' C', '').replace(' W', '').replace(' GHz', '').replace(' Pa', '').replace(' m3 h', ''),
      importance: parseFloat((v * 100).toFixed(2)),
    }))

  return (
    <div className="space-y-6">
      {/* KPI Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={Activity}
          label="Total Records"
          value={ds.total_records?.toLocaleString()}
          sub={`${ds.air_records?.toLocaleString()} Air · ${ds.hybrid_records?.toLocaleString()} Hybrid`}
          color="#3B82F6"
        />
        <StatCard
          icon={Wind}
          label="Air Avg / Peak"
          value={ds.air_avg_temp?.toFixed(1)}
          unit="°C"
          sub={`Peak ${ds.air_max_temp?.toFixed(1)}°C · Cases 1–5`}
          color="#F59E0B"
        />
        <StatCard
          icon={Droplets}
          label="Hybrid Avg / Peak"
          value={ds.hybrid_avg_temp?.toFixed(1)}
          unit="°C"
          sub={`Peak ${ds.hybrid_max_temp?.toFixed(1)}°C · Cases 6–8`}
          color="#06B6D4"
        />
        <StatCard
          icon={Thermometer}
          label="Cooling Benefit"
          value={`−${tempDrop?.toFixed(1)}`}
          unit="°C"
          sub={`Peak drop −${peakDrop?.toFixed(1)}°C with liquid`}
          color="#22C55E"
        />
      </div>

      {/* Best Model Banner */}
      <div className="card border-blue-800/50 bg-gradient-to-r from-blue-900/20 via-card to-cyan-900/15">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <p className="text-accent text-xs uppercase tracking-wider font-semibold mb-1">
              Best Model · Real Experimental OCP Winterfell Telemetry
            </p>
            <p className="text-text-primary font-bold text-lg">Random Forest Regressor</p>
            <p className="text-text-secondary text-sm">
              200 trees · 10 features (8 raw + 2 engineered) · 5-fold CV R² = {rfMetrics.cv_r2_mean?.toFixed(4)} ± {rfMetrics.cv_r2_std?.toFixed(4)}
            </p>
          </div>
          <div className="flex gap-6 flex-wrap">
            <div className="text-center">
              <p className="text-2xl font-bold text-primary">{(rfMetrics.r2 * 100)?.toFixed(2)}%</p>
              <p className="text-text-secondary text-xs">Test R²</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-accent">{rfMetrics.rmse?.toFixed(2)}°C</p>
              <p className="text-text-secondary text-xs">RMSE</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-success">{rfMetrics.mae?.toFixed(2)}°C</p>
              <p className="text-text-secondary text-xs">MAE</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-bold text-warning">{rfMetrics.mape?.toFixed(2)}%</p>
              <p className="text-text-secondary text-xs">MAPE</p>
            </div>
          </div>
        </div>
      </div>

      {/* Charts row 1: Air vs Hybrid distribution + Load Step profile */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-text-primary font-semibold text-sm">CPU Temperature Distribution: Air vs Hybrid</h2>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1 text-warning"><span className="w-2 h-2 rounded-full bg-warning"></span>Air</span>
              <span className="flex items-center gap-1 text-accent"><span className="w-2 h-2 rounded-full bg-accent"></span>Hybrid</span>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <AreaChart data={stats.temperature_distribution}>
              <defs>
                <linearGradient id="airGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="hybGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="bin" tick={{ fill: '#94A3B8', fontSize: 10 }} interval={3} />
              <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="air" name="Air Cooling" stroke="#F59E0B" fill="url(#airGrad)" strokeWidth={2} dot={false} />
              <Area type="monotone" dataKey="hybrid" name="Hybrid Liquid" stroke="#06B6D4" fill="url(#hybGrad)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-text-primary font-semibold text-sm">Load-Step Thermal Profile (stress-ng)</h2>
            <span className="text-text-secondary text-[11px]">Avg & Peak CPU Temp</span>
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={stats.load_step_summary}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="load_step" tick={{ fill: '#94A3B8', fontSize: 11 }} />
              <YAxis domain={[30, 100]} tick={{ fill: '#94A3B8', fontSize: 10 }} unit="°C" />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line type="monotone" dataKey="air_max" name="Air Peak (°C)" stroke="#EF4444" strokeWidth={2} strokeDasharray="5 3" dot={{ r: 3 }} />
              <Line type="monotone" dataKey="air_avg" name="Air Avg (°C)" stroke="#F59E0B" strokeWidth={2.5} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="hybrid_avg" name="Hybrid Avg (°C)" stroke="#06B6D4" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Charts row 2: Case-by-case bar chart + CPU Power vs Temp scatter */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card">
          <h2 className="text-text-primary font-semibold text-sm mb-4">Experimental Cases 1–8: Avg vs Max CPU Temp</h2>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={stats.case_summary} margin={{ bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="case_id" tickFormatter={v => `C${v}`} tick={{ fill: '#94A3B8', fontSize: 11 }} />
              <YAxis domain={[0, 105]} tick={{ fill: '#94A3B8', fontSize: 10 }} unit="°C" />
              <Tooltip content={<CustomTooltip />} labelFormatter={(v) => {
                const c = stats.case_summary.find(item => item.case_id === v)
                return c ? c.label : `Case ${v}`
              }} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="avg_temp" name="Avg Temp (°C)" radius={[4, 4, 0, 0]}>
                {stats.case_summary.map((entry) => (
                  <Cell key={entry.case_id} fill={entry.cooling_mode === 'hybrid' ? '#06B6D4' : '#F59E0B'} />
                ))}
              </Bar>
              <Bar dataKey="max_temp" name="Peak Temp (°C)" radius={[4, 4, 0, 0]}>
                {stats.case_summary.map((entry) => (
                  <Cell key={entry.case_id} fill={entry.cooling_mode === 'hybrid' ? '#3B82F6' : '#EF4444'} fillOpacity={0.75} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h2 className="text-text-primary font-semibold text-sm mb-4">CPU Power Draw vs Temperature (Air vs Hybrid)</h2>
          <ResponsiveContainer width="100%" height={240}>
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="power" name="Power (W)" type="number" domain={[0, 150]} tick={{ fill: '#94A3B8', fontSize: 10 }} label={{ value: 'CPU Power (W)', position: 'insideBottom', offset: -5, fill: '#94A3B8', fontSize: 10 }} />
              <YAxis dataKey="temp" name="Temp (°C)" domain={[25, 100]} tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3' }} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Scatter name="Air Cooling" data={stats.power_vs_temp_air} fill="#F59E0B" opacity={0.6} r={3} />
              <Scatter name="Hybrid Liquid" data={stats.power_vs_temp_hybrid} fill="#06B6D4" opacity={0.65} r={3} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Charts row 3: Server-to-server thermal spread + Feature importance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-text-primary font-semibold text-sm flex items-center gap-2">
              <Server size={14} className="text-primary" /> Server-to-Server Spread (SRV1–SRV9)
            </h2>
            <span className="text-text-secondary text-[11px]">Paper uncertainty ±3°C</span>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={stats.server_summary}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="server" tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <YAxis domain={[40, 85]} tick={{ fill: '#94A3B8', fontSize: 10 }} unit="°C" />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="air_avg" name="Air Avg (°C)" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              <Bar dataKey="hybrid_avg" name="Hybrid Avg (°C)" fill="#06B6D4" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-text-primary font-semibold text-sm flex items-center gap-2">
              <Zap size={14} className="text-accent" /> Feature Importance (Random Forest)
            </h2>
            <span className="text-text-secondary text-[11px]">10 model features</span>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={featureImpData} layout="vertical" margin={{ left: 20, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" horizontal={false} />
              <XAxis type="number" tick={{ fill: '#94A3B8', fontSize: 10 }} unit="%" />
              <YAxis type="category" dataKey="feature" tick={{ fill: '#94A3B8', fontSize: 10 }} width={125} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="importance" name="Importance %" fill="#3B82F6" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Sample Records */}
      <div className="card">
        <h2 className="text-text-primary font-semibold text-sm mb-4">Sample OCP Telemetry Records (Balanced Air & Hybrid)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-card-border">
                {['Case', 'Mode', 'Server', 'Socket', 'CPU Util', 'Power', 'Ambient', 'CPU Temp', 'Status'].map(col => (
                  <th key={col} className="text-left text-text-secondary font-medium text-xs py-2 pr-4">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(stats.sample_records || []).map((row, i) => (
                <tr key={i} className="border-b border-card-border/50 hover:bg-card-border/20 transition-colors text-xs">
                  <td className="py-2 pr-4 text-text-secondary font-mono">C{row.case_id}</td>
                  <td className="py-2 pr-4">
                    <span className={`px-2 py-0.5 rounded-full font-medium border ${
                      row.cooling_mode === 'hybrid'
                        ? 'bg-cyan-900/40 text-accent border-cyan-700/40'
                        : 'bg-amber-900/40 text-warning border-amber-700/40'
                    }`}>
                      {row.cooling_mode === 'hybrid' ? 'Hybrid' : 'Air'}
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-text-primary font-medium">{row.server}</td>
                  <td className="py-2 pr-4 text-text-secondary">{row.socket}</td>
                  <td className="py-2 pr-4 text-text-primary">{row.cpu}%</td>
                  <td className="py-2 pr-4 text-text-primary">{row.power} W</td>
                  <td className="py-2 pr-4 text-text-primary">{row.ambient}°C</td>
                  <td className="py-2 pr-4 text-text-primary font-semibold">{row.temp}°C</td>
                  <td className="py-2 pr-4">
                    <span className={`badge-${row.status}`}>
                      {row.status === 'normal' ? 'Normal' : row.status === 'warning' ? 'Warning' : 'Critical'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

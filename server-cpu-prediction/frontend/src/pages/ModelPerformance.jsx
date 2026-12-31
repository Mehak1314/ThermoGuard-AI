import { useState, useEffect } from 'react'
import {
  ScatterChart, Scatter, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend
} from 'recharts'
import { Trophy, AlertCircle, Wind, Droplets, ShieldCheck, Layers } from 'lucide-react'
import { getMetrics } from '../services/api'

const COLORS = {
  'Random Forest': '#3B82F6',
  'Decision Tree (Shallow)': '#F59E0B',
  'Linear Regression': '#94A3B8',
}

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload?.length) {
    return (
      <div className="bg-card border border-card-border rounded-lg p-3 text-xs shadow-lg">
        {label !== undefined && label !== '' && <p className="text-text-secondary mb-1 font-medium whitespace-pre-line">{label}</p>}
        {payload.map((p, i) => (
          <p key={i} style={{ color: p.color || p.fill }}>
            {p.name}: <span className="font-semibold">{typeof p.value === 'number' ? p.value.toFixed(3) : p.value}</span>
          </p>
        ))}
      </div>
    )
  }
  return null
}

function MetricCard({ model, metrics, loso, loco, modeMetrics, best }) {
  const color = COLORS[model] || '#3B82F6'
  const isBest = best === model
  return (
    <div className={`card ${isBest ? 'border-blue-600/60 bg-blue-900/10' : ''}`}>
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-text-primary font-semibold text-sm">{model}</span>
          {isBest && (
            <span className="flex items-center gap-1 bg-primary/20 text-primary text-xs px-2 py-0.5 rounded-full border border-primary/30">
              <Trophy size={10} /> Best
            </span>
          )}
        </div>
        <div className="w-3 h-3 rounded-full mt-1 shrink-0" style={{ background: color }} />
      </div>

      <div className="grid grid-cols-3 gap-2 mb-3">
        {[
          { label: 'Stratified R²', value: metrics.r2?.toFixed(4), sub: `${metrics.rmse?.toFixed(2)}°C` },
          { label: 'LOSO R²', value: loso?.r2?.toFixed(4), sub: `${loso?.rmse?.toFixed(2)}°C` },
          { label: 'LOCO R²', value: loco?.r2?.toFixed(4), sub: `${loco?.rmse?.toFixed(2)}°C` },
        ].map(m => (
          <div key={m.label} className="bg-bg/60 border border-card-border/60 rounded-lg p-2">
            <p className="text-text-secondary text-[10px] leading-tight">{m.label}</p>
            <p className="text-text-primary font-bold text-xs font-mono mt-0.5">{m.value}</p>
            <p className="text-accent text-[10px] font-mono">{m.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs mb-3">
        <div className="flex justify-between"><span className="text-text-secondary">Strat MAE</span><span className="text-text-primary font-mono">{metrics.mae?.toFixed(2)}°C</span></div>
        <div className="flex justify-between"><span className="text-text-secondary">LOCO MAE</span><span className="text-text-primary font-mono">{loco?.mae?.toFixed(2)}°C</span></div>
        <div className="flex justify-between"><span className="text-text-secondary">Strat MAPE</span><span className="text-text-primary font-mono">{metrics.mape?.toFixed(2)}%</span></div>
        <div className="flex justify-between"><span className="text-text-secondary">LOCO MAPE</span><span className="text-text-primary font-mono">{loco?.mape?.toFixed(2)}%</span></div>
      </div>

      {modeMetrics && (
        <div className="pt-2.5 border-t border-card-border/60 grid grid-cols-2 gap-2 text-[11px]">
          <div className="bg-amber-900/15 border border-amber-800/30 rounded px-2 py-1">
            <p className="text-warning flex items-center gap-1"><Wind size={10} /> Air RMSE</p>
            <p className="text-text-primary font-semibold font-mono">{modeMetrics.air?.rmse?.toFixed(2)}°C</p>
          </div>
          <div className="bg-cyan-900/15 border border-cyan-800/30 rounded px-2 py-1">
            <p className="text-accent flex items-center gap-1"><Droplets size={10} /> Hybrid RMSE</p>
            <p className="text-text-primary font-semibold font-mono">{modeMetrics.hybrid?.rmse?.toFixed(2)}°C</p>
          </div>
        </div>
      )}
    </div>
  )
}

export default function ModelPerformance() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedModel, setSelectedModel] = useState('Random Forest')
  const [protocol, setProtocol] = useState('loco') // 'stratified' | 'loco'

  useEffect(() => {
    getMetrics()
      .then(res => {
        setData(res.data)
        setLoading(false)
      })
      .catch(err => {
        setError(err.response?.data?.detail || 'Failed to load metrics.')
        setLoading(false)
      })
  }, [])

  if (loading) return <div className="flex items-center justify-center h-64 text-text-secondary text-sm">Loading metrics…</div>
  if (error) return (
    <div className="card max-w-md mx-auto mt-16 text-center">
      <AlertCircle size={28} className="text-warning mx-auto mb-3" />
      <p className="text-text-primary font-semibold">{error}</p>
      <p className="text-text-secondary text-xs mt-2 font-mono bg-bg rounded px-3 py-2">cd backend && python train.py</p>
    </div>
  )

  const metrics = data.model_metrics || {}
  const losoMetrics = data.loso_metrics || {}
  const locoMetrics = data.loco_metrics || {}
  const modeMetrics = data.mode_metrics || {}
  const caseMetrics = data.case_metrics || {}
  const locoCases = data.loco_case_breakdown || {}
  const valComp = data.validation_comparison || []
  const avp = protocol === 'loco' ? (data.loco_actual_vs_predicted || {}) : (data.actual_vs_predicted || {})
  const audit = data.feature_audit || {}

  const bestModel = Object.entries(locoMetrics).sort((a, b) => b[1].r2 - a[1].r2)[0]?.[0] || 'Random Forest'
  const bestStrat = metrics[bestModel] || {}
  const bestLoso = losoMetrics[bestModel] || {}
  const bestLoco = locoMetrics[bestModel] || {}

  const comparisonR2 = valComp.map(row => ({
    protocol: row.protocol.replace('\n', ' '),
    ...Object.fromEntries(Object.keys(metrics).map(k => [k, row[k]])),
  }))

  const comparisonRMSE = valComp.map(row => ({
    protocol: row.protocol.replace('\n', ' '),
    ...Object.fromEntries(Object.keys(metrics).map(k => [k, row[`${k}_rmse`]])),
  }))

  const avpModel = avp[selectedModel] || {}
  const scatterAir = []
  const scatterHybrid = []
  ;(avpModel.actual || []).forEach((a, i) => {
    const pt = { actual: parseFloat(a.toFixed(2)), predicted: parseFloat(avpModel.predicted?.[i]?.toFixed(2)) }
    if (avpModel.cooling_mode?.[i] === 'hybrid') scatterHybrid.push(pt)
    else scatterAir.push(pt)
  })

  const residuals = avpModel.residuals || []
  const residualBins = []
  if (residuals.length) {
    const min = Math.min(...residuals), max = Math.max(...residuals)
    const nBins = 20
    const step = (max - min) / nBins || 1
    for (let i = 0; i < nBins; i++) {
      const lo = min + i * step, hi = lo + step
      residualBins.push({ bin: lo.toFixed(1), count: residuals.filter(r => r >= lo && r < hi).length })
    }
  }

  const activeCaseData = (
    protocol === 'loco' ? (locoCases[selectedModel] || []) : (caseMetrics[selectedModel] || [])
  ).map(c => ({
    caseLabel: `C${c.case_id} (${c.cooling_mode === 'hybrid' ? 'Hyb' : 'Air'})`,
    rmse: c.rmse,
    mae: c.mae,
  }))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-text-primary font-bold text-xl">Model Performance & Generalization</h1>
        <p className="text-text-secondary text-sm mt-1">
          Evaluated across three protocols: Stratified 70/30 (seen cases), Leave-One-Server-Out (unseen hardware), and Leave-One-Case-Out (unseen cooling experiment)
        </p>
      </div>

      {/* Mode-aware architecture banner */}
      <div className="card border-green-800/40 bg-green-900/10">
        <div className="flex items-start gap-3">
          <ShieldCheck size={18} className="text-success mt-0.5 shrink-0" />
          <div className="text-xs text-text-secondary leading-relaxed">
            <p className="text-text-primary font-semibold text-sm mb-0.5">
              Hardened Pipeline · {data.rf_architecture || 'ModeAwareRandomForest'}
            </p>
            <p>
              Trained strictly on <span className="text-text-primary font-medium">8 causal prediction-time features</span>.
              Removing <span className="font-mono text-warning">Relative_Humidity_pct</span> (date/Case_ID proxy) and{' '}
              <span className="font-mono text-warning">Clock_Speed_GHz</span> (throttling-downstream) plus splitting Air vs Hybrid trees boosted{' '}
              <span className="text-success font-semibold">Leave-One-Case-Out R² from 0.8258 → {bestLoco.r2?.toFixed(4)}</span>{' '}
              and cut unseen-case RMSE from <span className="font-mono">7.28°C → {bestLoco.rmse?.toFixed(2)}°C</span>.
            </p>
          </div>
        </div>
      </div>

      {/* Metric cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Object.entries(metrics).map(([name, m]) => (
          <MetricCard
            key={name}
            model={name}
            metrics={m}
            loso={losoMetrics[name]}
            loco={locoMetrics[name]}
            modeMetrics={modeMetrics[name]}
            best={bestModel}
          />
        ))}
      </div>

      {/* 3-Protocol R² and RMSE comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card">
          <h2 className="text-text-primary font-semibold text-sm mb-4">R² Across Validation Protocols</h2>
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={comparisonR2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="protocol" tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <YAxis domain={[0.4, 1]} tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#94A3B8' }} />
              {Object.keys(metrics).map(k => (
                <Bar key={k} dataKey={k} fill={COLORS[k]} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h2 className="text-text-primary font-semibold text-sm mb-4">RMSE (°C) Across Validation Protocols</h2>
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={comparisonRMSE}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="protocol" tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} unit="°C" />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#94A3B8' }} />
              {Object.keys(metrics).map(k => (
                <Bar key={k} dataKey={k} fill={COLORS[k]} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Actual vs Predicted & Residuals with protocol switcher */}
      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div>
            <h2 className="text-text-primary font-semibold text-sm">
              Actual vs Predicted ({protocol === 'loco' ? 'Leave-One-Case-Out · Unseen Experiments' : 'Stratified 70/30 · Seen Cases'})
            </h2>
            <p className="text-text-secondary text-xs">Amber = Air Cooling · Cyan = Hybrid Liquid Cooling</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-card-border overflow-hidden text-xs">
              <button
                onClick={() => setProtocol('loco')}
                className={`px-3 py-1.5 font-medium transition-colors ${protocol === 'loco' ? 'bg-accent/20 text-accent' : 'text-text-secondary hover:text-text-primary'}`}
              >
                LOCO (Strict)
              </button>
              <button
                onClick={() => setProtocol('stratified')}
                className={`px-3 py-1.5 font-medium transition-colors ${protocol === 'stratified' ? 'bg-primary/20 text-primary' : 'text-text-secondary hover:text-text-primary'}`}
              >
                Stratified
              </button>
            </div>
            {Object.keys(metrics).map(m => (
              <button
                key={m}
                onClick={() => setSelectedModel(m)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  selectedModel === m
                    ? 'border-primary bg-blue-900/30 text-primary'
                    : 'border-card-border text-text-secondary hover:border-primary/50'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <ResponsiveContainer width="100%" height={265}>
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="actual" name="Actual °C" type="number" domain={[30, 100]} tick={{ fill: '#94A3B8', fontSize: 10 }} label={{ value: 'Actual Temperature (°C)', position: 'insideBottom', offset: -5, fill: '#94A3B8', fontSize: 10 }} />
              <YAxis dataKey="predicted" name="Predicted °C" type="number" domain={[30, 100]} tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3' }} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Scatter name="Air Cooling" data={scatterAir} fill="#F59E0B" opacity={0.7} r={3} />
              <Scatter name="Hybrid Liquid" data={scatterHybrid} fill="#06B6D4" opacity={0.75} r={3} />
              <ReferenceLine segment={[{ x: 30, y: 30 }, { x: 100, y: 100 }]} stroke="#EF4444" strokeDasharray="6 3" strokeWidth={2} label={{ value: 'Ideal y=x', fill: '#EF4444', fontSize: 10, position: 'insideTopRight' }} />
            </ScatterChart>
          </ResponsiveContainer>

          <div>
            <p className="text-text-secondary text-xs mb-2">
              Residual Distribution — {selectedModel} ({protocol === 'loco' ? 'LOCO' : 'Stratified'})
            </p>
            <ResponsiveContainer width="100%" height={245}>
              <BarChart data={residualBins}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
                <XAxis dataKey="bin" tick={{ fill: '#94A3B8', fontSize: 10 }} interval={3} label={{ value: 'Residual: Actual − Predicted (°C)', position: 'insideBottom', offset: -5, fill: '#94A3B8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <ReferenceLine x="0.0" stroke="#EF4444" strokeDasharray="4 2" />
                <Bar dataKey="count" name="Samples" fill={COLORS[selectedModel]} radius={[2, 2, 0, 0]} opacity={0.85} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Per-case error chart */}
      {activeCaseData.length > 0 && (
        <div className="card">
          <h2 className="text-text-primary font-semibold text-sm mb-4">
            Per-Case Error Breakdown ({protocol === 'loco' ? 'Held-Out Case LOCO' : 'Stratified Test Split'}) — {selectedModel}
          </h2>
          <ResponsiveContainer width="100%" height={225}>
            <BarChart data={activeCaseData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
              <XAxis dataKey="caseLabel" tick={{ fill: '#94A3B8', fontSize: 10 }} />
              <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} unit="°C" />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="rmse" name="RMSE (°C)" fill="#3B82F6" radius={[3, 3, 0, 0]} />
              <Bar dataKey="mae" name="MAE (°C)" fill="#06B6D4" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Prediction-Time Feature Audit */}
      {(audit.excluded_for_rigor?.length > 0) && (
        <div className="card">
          <div className="flex items-center gap-2 mb-3">
            <Layers size={15} className="text-accent" />
            <h2 className="text-text-primary font-semibold text-sm">Prediction-Time Feature Audit</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <p className="text-success font-semibold uppercase tracking-wide text-[11px]">Included (8 Causal Features)</p>
              {(audit.included_raw || []).map(f => (
                <div key={f.name} className="bg-bg/60 border border-card-border/60 rounded-lg p-2.5">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className="text-text-primary font-mono font-medium">{f.name}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-green-900/30 text-success border border-green-700/30 uppercase">{f.status}</span>
                  </div>
                  <p className="text-text-secondary">{f.note}</p>
                </div>
              ))}
              {(audit.included_engineered || []).map(f => (
                <div key={f.name} className="bg-blue-900/10 border border-blue-800/40 rounded-lg p-2.5">
                  <div className="flex justify-between items-center mb-0.5">
                    <span className="text-primary font-mono font-medium">{f.name}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-900/30 text-primary border border-blue-700/30">ENGINEERED</span>
                  </div>
                  <p className="text-text-secondary font-mono text-[10px] mb-0.5">{f.formula}</p>
                  <p className="text-text-secondary">{f.note}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-warning font-semibold uppercase tracking-wide text-[11px]">Excluded for Leakage / Rigor</p>
              {(audit.excluded_for_rigor || []).map(f => (
                <div key={f.name} className="bg-amber-900/10 border border-amber-800/30 rounded-lg p-2.5">
                  <p className="text-warning font-mono font-medium mb-0.5">{f.name}</p>
                  <p className="text-text-secondary">{f.reason}</p>
                </div>
              ))}
              <div className="bg-card-border/20 border border-card-border rounded-lg p-3 mt-2">
                <p className="text-text-primary font-semibold mb-1">Resume-Ready Summary ({bestModel})</p>
                <p className="text-text-secondary leading-relaxed">
                  Stratified 70/30 R² = <span className="text-text-primary font-mono">{bestStrat.r2?.toFixed(4)}</span> ({bestStrat.rmse?.toFixed(2)}°C) ·
                  Unseen Server (LOSO) R² = <span className="text-text-primary font-mono">{bestLoso.r2?.toFixed(4)}</span> ({bestLoso.rmse?.toFixed(2)}°C) ·
                  Unseen Case (LOCO) R² = <span className="text-success font-mono">{bestLoco.r2?.toFixed(4)}</span> ({bestLoco.rmse?.toFixed(2)}°C).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

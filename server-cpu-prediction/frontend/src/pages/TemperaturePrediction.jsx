import { useState, useEffect } from 'react'
import { Thermometer, Zap, AlertCircle, CheckCircle, AlertTriangle, Info, Wind, Droplets, ArrowRightLeft } from 'lucide-react'
import { predictTemperature, getCases } from '../services/api'

const MODELS = ['Random Forest', 'Decision Tree (Shallow)', 'Linear Regression']

const FIELD_CONFIG = [
  {
    key: 'cpu_utilization', label: 'CPU Utilization', unit: '%',
    min: 1, max: 110, step: 0.5, default: 76.5,
    description: 'stress-ng physical-core load (Idle, 25%, 50%, 75%, 100%)'
  },
  {
    key: 'cpu_power_w', label: 'CPU Power Draw', unit: 'W',
    min: 9, max: 145, step: 0.5, default: 95.0,
    description: 'Per-socket Xeon E5-2678 v3 power consumption'
  },
  {
    key: 'clock_speed_ghz', label: 'Mean Clock Speed', unit: 'GHz',
    min: 1.2, max: 2.9, step: 0.01, default: 2.05,
    description: 'Observed CPU operating frequency'
  },
  {
    key: 'ambient_temperature_c', label: 'Inlet Air Temperature', unit: '°C',
    min: 19, max: 47, step: 0.5, default: 35.0,
    description: 'Wind-tunnel inlet air temp before servers (25/35/45°C cases)'
  },
  {
    key: 'diff_pressure_pa', label: 'Tunnel Diff Pressure', unit: 'Pa',
    min: 1.9, max: 10.2, step: 0.1, default: 4.0,
    description: 'Differential pressure across servers (WT3_SA3)'
  },
  {
    key: 'airflow_m3_h', label: 'Tunnel Airflow', unit: 'm³/h',
    min: 165, max: 375, step: 1, default: 235,
    description: 'Total wind-tunnel volumetric airflow rate'
  },
  {
    key: 'relative_humidity_pct', label: 'Relative Humidity', unit: '%',
    min: 10, max: 37, step: 0.5, default: 15.0,
    description: 'Wind-tunnel relative humidity'
  },
]

function SliderInput({ config, value, onChange, error }) {
  const pct = Math.max(0, Math.min(100, ((value - config.min) / (config.max - config.min)) * 100))
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-text-primary text-sm font-medium">{config.label}</label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            value={value}
            min={config.min}
            max={config.max}
            step={config.step}
            onChange={e => onChange(parseFloat(e.target.value))}
            className="input-field w-24 text-center text-sm py-1 font-mono"
          />
          <span className="text-text-secondary text-xs w-10">{config.unit}</span>
        </div>
      </div>
      <input
        type="range"
        min={config.min}
        max={config.max}
        step={config.step}
        value={isNaN(value) ? config.min : value}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
        style={{ background: `linear-gradient(to right, #3B82F6 ${pct}%, #1E3251 ${pct}%)` }}
      />
      <div className="flex justify-between text-text-secondary text-[11px] gap-2">
        <span>{config.min} {config.unit}</span>
        <span className="truncate text-center">{config.description}</span>
        <span>{config.max} {config.unit}</span>
      </div>
      {error && <p className="text-danger text-xs">{error}</p>}
    </div>
  )
}

function ThermalGauge({ temperature }) {
  const max = 110 // Physical Xeon E5-2678 v3 TjMax envelope
  const pct = Math.max(0, Math.min(100, (temperature / max) * 100))
  const color = temperature < 60 ? '#22C55E' : temperature < 80 ? '#F59E0B' : '#EF4444'

  return (
    <div className="relative w-48 h-48 mx-auto">
      <svg viewBox="0 0 200 200" className="w-full h-full">
        <circle
          cx="100" cy="100" r="80" fill="none" stroke="#1E3251" strokeWidth="14"
          strokeDasharray="377 503" strokeLinecap="round" transform="rotate(135 100 100)"
        />
        <circle
          cx="100" cy="100" r="80" fill="none" stroke={color} strokeWidth="14"
          strokeDasharray={`${(pct / 100) * 377} 503`} strokeLinecap="round" transform="rotate(135 100 100)"
          style={{ transition: 'stroke-dasharray 0.6s ease' }}
        />
        <text x="100" y="94" textAnchor="middle" fill="#F8FAFC" fontSize="30" fontWeight="700">{temperature.toFixed(1)}</text>
        <text x="100" y="116" textAnchor="middle" fill="#94A3B8" fontSize="13">°C / 110°C max</text>
        <text x="100" y="142" textAnchor="middle" fill={color} fontSize="11" fontWeight="700">
          {temperature < 60 ? 'NORMAL' : temperature < 80 ? 'WARNING' : 'CRITICAL'}
        </text>
      </svg>
    </div>
  )
}

export default function TemperaturePrediction() {
  const defaultValues = Object.fromEntries(FIELD_CONFIG.map(f => [f.key, f.default]))
  const [values, setValues] = useState(defaultValues)
  const [coolingMode, setCoolingMode] = useState(0) // 0 = Air, 1 = Hybrid
  const [model, setModel] = useState('Random Forest')
  const [presets, setPresets] = useState([])
  const [activePreset, setActivePreset] = useState(null)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})

  useEffect(() => {
    getCases()
      .then(res => setPresets(res.data.cases || []))
      .catch(() => {})
  }, [])

  const applyPreset = (p) => {
    setActivePreset(p.case_id)
    setCoolingMode(p.cooling_mode)
    setValues({
      cpu_utilization: p.cpu_utilization,
      cpu_power_w: p.cpu_power_w,
      clock_speed_ghz: p.clock_speed_ghz,
      ambient_temperature_c: p.ambient_temperature_c,
      diff_pressure_pa: p.diff_pressure_pa,
      airflow_m3_h: p.airflow_m3_h,
      relative_humidity_pct: p.relative_humidity_pct,
    })
    setFieldErrors({})
  }

  const validate = () => {
    const errors = {}
    FIELD_CONFIG.forEach(f => {
      const v = values[f.key]
      if (v === '' || v === undefined || isNaN(v)) errors[f.key] = 'Required'
      else if (v < f.min) errors[f.key] = `Min value: ${f.min} ${f.unit}`
      else if (v > f.max) errors[f.key] = `Max value: ${f.max} ${f.unit}`
    })
    return errors
  }

  const handlePredict = async () => {
    const errors = validate()
    if (Object.keys(errors).length) { setFieldErrors(errors); return }
    setFieldErrors({})
    setLoading(true)
    setError(null)
    try {
      const res = await predictTemperature({
        ...values,
        cooling_mode: coolingMode,
        model_name: model,
      })
      setResult(res.data)
    } catch (err) {
      setError(err.response?.data?.detail || 'Prediction failed. Ensure backend is running and models are trained.')
    } finally {
      setLoading(false)
    }
  }

  const handleChange = (key, val) => {
    setActivePreset(null)
    setValues(v => ({ ...v, [key]: val }))
    setFieldErrors(e => { const ne = { ...e }; delete ne[key]; return ne })
  }

  const StatusIcon = result
    ? result.thermal_level === 'normal' ? CheckCircle
      : result.thermal_level === 'warning' ? AlertTriangle
        : AlertCircle
    : null

  const statusColor = result
    ? result.thermal_level === 'normal' ? 'text-success'
      : result.thermal_level === 'warning' ? 'text-warning'
        : 'text-danger'
    : ''

  const powerAirflowRatio = ((values.cpu_power_w || 0) / Math.max(values.airflow_m3_h || 1, 1)) * 100
  const workloadPower = (values.cpu_utilization || 0) * (values.cpu_power_w || 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-text-primary font-bold text-xl">Temperature Prediction</h1>
        <p className="text-text-secondary text-sm mt-1">
          Simulate Intel Xeon E5-2678 v3 CPU temperatures under Air vs Hybrid Two-Phase Direct-to-Chip Liquid Cooling
        </p>
      </div>

      {/* Real Experimental Case Presets */}
      {presets.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h2 className="text-text-primary font-semibold text-sm">Load Real HEATWISE Case Preset (75% Workload Medians)</h2>
            <span className="text-text-secondary text-xs">Click any experimental case to auto-fill telemetry</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {presets.map(p => {
              const isHyb = p.cooling_mode === 1
              const active = activePreset === p.case_id
              return (
                <button
                  key={p.case_id}
                  onClick={() => applyPreset(p)}
                  className={`text-left px-3 py-2 rounded-lg border transition-all text-xs ${
                    active
                      ? isHyb
                        ? 'border-accent bg-cyan-900/30 text-text-primary'
                        : 'border-warning bg-amber-900/25 text-text-primary'
                      : 'border-card-border bg-bg/60 hover:border-primary/50 text-text-secondary'
                  }`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className={`font-semibold ${isHyb ? 'text-accent' : 'text-warning'}`}>
                      Case {p.case_id}
                    </span>
                    <span className="text-[10px] font-mono">Avg {p.observed_avg_temp_c}°C</span>
                  </div>
                  <p className="text-text-primary font-medium">
                    {isHyb ? 'Hybrid' : 'Air'} · {p.inlet_setpoint_c}°C / {p.dp_setpoint_kpa} kPa
                  </p>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Input form */}
        <div className="xl:col-span-3 space-y-5">
          {/* Cooling Mode + Model selector */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card">
              <h2 className="text-text-primary font-semibold text-sm mb-3">Cooling Architecture</h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => { setCoolingMode(0); setActivePreset(null) }}
                  className={`flex items-center justify-center gap-1.5 text-xs px-3 py-2.5 rounded-lg border font-medium transition-colors ${
                    coolingMode === 0
                      ? 'bg-amber-900/30 border-warning text-warning'
                      : 'border-card-border text-text-secondary hover:border-warning/50'
                  }`}
                >
                  <Wind size={14} /> Air Cooling
                </button>
                <button
                  onClick={() => { setCoolingMode(1); setActivePreset(null) }}
                  className={`flex items-center justify-center gap-1.5 text-xs px-3 py-2.5 rounded-lg border font-medium transition-colors ${
                    coolingMode === 1
                      ? 'bg-cyan-900/30 border-accent text-accent'
                      : 'border-card-border text-text-secondary hover:border-accent/50'
                  }`}
                >
                  <Droplets size={14} /> Hybrid Liquid
                </button>
              </div>
            </div>

            <div className="card">
              <h2 className="text-text-primary font-semibold text-sm mb-3">Regression Model</h2>
              <select
                value={model}
                onChange={e => setModel(e.target.value)}
                className="input-field text-sm py-2.5"
              >
                {MODELS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>

          {/* Input sliders */}
          <div className="card space-y-5">
            <h2 className="text-text-primary font-semibold text-sm">OCP Server & Wind-Tunnel Inputs</h2>
            {FIELD_CONFIG.map(f => (
              <SliderInput
                key={f.key}
                config={f}
                value={values[f.key]}
                onChange={v => handleChange(f.key, v)}
                error={fieldErrors[f.key]}
              />
            ))}
          </div>

          {/* Engineered features preview */}
          <div className="card bg-blue-900/10 border-blue-800/40">
            <div className="flex items-center gap-2 mb-3">
              <Zap size={14} className="text-accent" />
              <h2 className="text-text-primary font-semibold text-sm">Engineered Features (Auto-computed)</h2>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-text-secondary text-xs">Power / Airflow Ratio (W / m³/h × 100)</p>
                <p className="text-text-primary font-semibold font-mono">{powerAirflowRatio.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-text-secondary text-xs">Workload × Power Index</p>
                <p className="text-text-primary font-semibold font-mono">{workloadPower.toFixed(0)}</p>
              </div>
            </div>
          </div>

          {error && (
            <div className="card border-danger/40 bg-red-900/10">
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="text-danger mt-0.5 shrink-0" />
                <p className="text-danger text-sm">{error}</p>
              </div>
            </div>
          )}

          <button
            onClick={handlePredict}
            disabled={loading}
            className="btn-primary w-full flex items-center justify-center gap-2 py-3 text-base"
          >
            {loading ? (
              <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> Predicting…</>
            ) : (
              <><Thermometer size={18} /> Predict CPU Temperature</>
            )}
          </button>
        </div>

        {/* Result panel */}
        <div className="xl:col-span-2 space-y-4">
          <div className="card">
            <h2 className="text-text-primary font-semibold text-sm mb-4">Prediction Result</h2>

            {!result && !loading && (
              <div className="text-center py-10 text-text-secondary">
                <Thermometer size={40} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm">Select a case preset or adjust sliders, then click Predict</p>
              </div>
            )}

            {loading && (
              <div className="text-center py-10 text-text-secondary">
                <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                <p className="text-sm">Running model inference…</p>
              </div>
            )}

            {result && (
              <div className="space-y-5">
                <ThermalGauge temperature={result.predicted_temperature} />

                <div className={`flex items-start gap-2 p-3 rounded-lg border ${
                  result.thermal_level === 'normal' ? 'bg-green-900/20 border-green-700/40' :
                  result.thermal_level === 'warning' ? 'bg-amber-900/20 border-amber-700/40' :
                  'bg-red-900/20 border-red-700/40'
                }`}>
                  {StatusIcon && <StatusIcon size={16} className={`${statusColor} mt-0.5 shrink-0`} />}
                  <p className={`${statusColor} text-sm font-medium`}>{result.thermal_status}</p>
                </div>

                {/* Live Air vs Hybrid Counterfactual Comparison */}
                <div className="bg-bg border border-card-border rounded-lg p-3.5 space-y-2.5">
                  <p className="text-text-secondary text-xs font-medium flex items-center gap-1.5">
                    <ArrowRightLeft size={12} className="text-primary" /> Same-Load Cooling Comparison
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="bg-card border border-card-border rounded-lg p-2.5">
                      <p className="text-[11px] text-text-secondary">{result.cooling_mode_used}</p>
                      <p className="text-lg font-bold text-text-primary font-mono">{result.predicted_temperature}°C</p>
                    </div>
                    <div className="bg-card border border-card-border rounded-lg p-2.5">
                      <p className="text-[11px] text-text-secondary">{result.alternate_cooling_mode}</p>
                      <p className="text-lg font-bold text-accent font-mono">{result.alternate_cooling_temperature}°C</p>
                    </div>
                  </div>
                  <p className="text-xs text-center text-text-secondary">
                    {result.temperature_delta_vs_alternate < 0 ? (
                      <span className="text-success font-medium">
                        {Math.abs(result.temperature_delta_vs_alternate).toFixed(1)}°C cooler than {result.alternate_cooling_mode}
                      </span>
                    ) : result.temperature_delta_vs_alternate > 0 ? (
                      <span className="text-warning font-medium">
                        +{result.temperature_delta_vs_alternate.toFixed(1)}°C warmer than {result.alternate_cooling_mode}
                      </span>
                    ) : (
                      <span>Identical predicted temperature</span>
                    )}
                  </p>
                </div>

                <div className="space-y-2">
                  {[
                    { label: 'Model Used', value: result.model_used },
                    { label: 'Cooling Mode', value: result.cooling_mode_used },
                    { label: 'Power / Airflow Ratio', value: result.power_airflow_ratio.toFixed(2) },
                    { label: 'Workload × Power Index', value: result.workload_power.toFixed(0) },
                  ].map(item => (
                    <div key={item.label} className="flex justify-between py-1.5 border-b border-card-border/50 last:border-0">
                      <span className="text-text-secondary text-xs">{item.label}</span>
                      <span className="text-text-primary text-xs font-medium font-mono">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Thresholds guide */}
          <div className="card">
            <h2 className="text-text-primary font-semibold text-sm mb-3">Xeon Thermal Thresholds</h2>
            <div className="space-y-2">
              {[
                { label: 'Normal', range: '< 60°C', color: 'text-success', bg: 'bg-green-900/20 border-green-700/40', desc: 'Typical hybrid liquid operating zone' },
                { label: 'Warning', range: '60°C – 80°C', color: 'text-warning', bg: 'bg-amber-900/20 border-amber-700/40', desc: 'Elevated air-cooled load' },
                { label: 'Critical', range: '≥ 80°C', color: 'text-danger', bg: 'bg-red-900/20 border-red-700/40', desc: 'Approaching ~93°C throttling wall' },
              ].map(t => (
                <div key={t.label} className={`flex items-center justify-between p-2.5 rounded-lg border ${t.bg}`}>
                  <div>
                    <span className={`font-semibold text-xs ${t.color}`}>{t.label}</span>
                    <span className="text-text-secondary text-xs"> · {t.desc}</span>
                  </div>
                  <span className="text-text-secondary text-xs font-mono">{t.range}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Disclaimer */}
          <div className="card border-card-border/60 bg-card/50">
            <div className="flex items-start gap-2">
              <Info size={14} className="text-text-secondary mt-0.5 shrink-0" />
              <p className="text-text-secondary text-xs leading-relaxed">
                Predictions are trained on real 5-minute experimental telemetry from 9 OCP Winterfell servers
                (IPMI CPU sensor uncertainty ±0.5°C, server-to-server spread ±3°C). They do not replace BMC/BIOS
                hardware thermal protection.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

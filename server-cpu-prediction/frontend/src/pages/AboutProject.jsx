import { useState, useEffect } from 'react'
import { Cpu, Database, BarChart3, GitBranch, Layers, AlertCircle, Rocket, Clock, BookOpen } from 'lucide-react'
import { getMetrics } from '../services/api'

function Section({ icon: Icon, title, children, color = 'text-primary' }) {
  return (
    <div className="card">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 rounded-lg bg-blue-900/30 flex items-center justify-center">
          <Icon size={17} className={color} />
        </div>
        <h2 className="text-text-primary font-semibold">{title}</h2>
      </div>
      <div className="text-text-secondary text-sm leading-relaxed space-y-2">{children}</div>
    </div>
  )
}

const CASES_TABLE = [
  [1, 'Air', '25°C', '2 kPa', '—', '249'],
  [2, 'Air', '35°C', '4 kPa', '—', '304'],
  [3, 'Air', '45°C', '6 kPa', '—', '237'],
  [4, 'Air', '45°C', '8 kPa', '—', '309'],
  [5, 'Air', '45°C', '10 kPa', '—', '209'],
  [6, 'Hybrid', '25°C', '2 kPa', '45°C', '255'],
  [7, 'Hybrid', '35°C', '2 kPa', '45°C', '256'],
  [8, 'Hybrid', '45°C', '2 kPa', '45°C', '217'],
]

export default function AboutProject() {
  const [metrics, setMetrics] = useState(null)

  useEffect(() => {
    getMetrics().then(res => setMetrics(res.data)).catch(() => {})
  }, [])

  const rf = metrics?.model_metrics?.['Random Forest']
  const rfLoso = metrics?.loso_metrics?.['Random Forest']
  const rfLoco = metrics?.loco_metrics?.['Random Forest']
  const dt = metrics?.model_metrics?.['Decision Tree (Shallow)']
  const dtLoco = metrics?.loco_metrics?.['Decision Tree (Shallow)']
  const lr = metrics?.model_metrics?.['Linear Regression']
  const lrLoco = metrics?.loco_metrics?.['Linear Regression']
  const ds = metrics?.dataset_stats

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="card border-blue-800/50 bg-blue-900/10">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-primary/20 border border-primary/30 rounded-xl flex items-center justify-center shrink-0">
            <Cpu size={22} className="text-primary" />
          </div>
          <div>
            <h1 className="text-text-primary font-bold text-xl">ThermoGuard AI — HEATWISE OCP Thermal Prediction</h1>
            <p className="text-text-secondary text-sm mt-1">
              Real-world data center CPU temperature regression · Air vs Two-Phase Direct-to-Chip Liquid Cooling
            </p>
            <p className="text-accent text-xs mt-2 font-mono">
              Source: RISE ICE Datacenter, Luleå, Sweden · 9 OCP Winterfell Servers · 36,618 Per-CPU Telemetry Records
            </p>
          </div>
        </div>
      </div>

      {/* Reference paper banner */}
      <div className="card border-cyan-800/40 bg-cyan-900/10">
        <div className="flex items-start gap-3">
          <BookOpen size={18} className="text-accent mt-0.5 shrink-0" />
          <div className="text-xs text-text-secondary leading-relaxed space-y-1">
            <p className="text-text-primary font-semibold text-sm">Dataset Provenance & Research Citation</p>
            <p>
              V.E. Ahmadi, H.A. Barestrand, J. Summers, C. Yilmaz, <em>"Performance evaluation of two-phase direct-to-chip
              liquid cooling combined with air cooling for data centers"</em>, Case Studies in Thermal Engineering 78 (2026) 107650.
              DOI: <span className="text-accent font-mono">10.1016/j.csite.2026.107650</span>
            </p>
            <p>
              Funding: HEATWISE project, EU Horizon Europe grant agreement <span className="font-mono text-text-primary">101138491</span>;
              Swiss SERI contract <span className="font-mono text-text-primary">23.00606</span>. Data curation: Richa Upadhyay (RISE).
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Section icon={AlertCircle} title="Problem Statement" color="text-danger">
          <p>
            Air-cooled data centers push server CPUs toward thermal throttling (~93–94°C) under high inlet air
            temperatures and sustained workloads. Retrofitting two-phase direct-to-chip liquid cooling (ZutaCore HyperCool,
            Opteon SF33 refrigerant) drastically reduces CPU temperatures while enabling heat recovery.
          </p>
          <p>
            This project trains ML models on <strong className="text-text-primary">real wind-tunnel telemetry</strong> to
            accurately predict per-CPU temperatures and compare air vs hybrid cooling side-by-side.
          </p>
        </Section>

        <Section icon={Rocket} title="Project Objectives" color="text-success">
          <ul className="space-y-1.5">
            {[
              'Unpivot 9 dual-socket OCP Winterfell servers (18 CPUs) across 8 steady-state test cases',
              'Predict CPU temperature strictly from controllable workload, power, and cooling inputs',
              'Prevent target leakage by excluding outlet/DIMM/PCH temperatures from model features',
              'Compare Linear Regression, Decision Tree, and Random Forest via 5-fold cross-validation',
              'Enable interactive counterfactual Air vs Hybrid cooling predictions',
              'Visualize per-case, load-step, and server-to-server thermal profiles',
            ].map((o, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-success mt-0.5 text-xs">▸</span> {o}
              </li>
            ))}
          </ul>
        </Section>

        <Section icon={Database} title="Dataset & Features" color="text-accent">
          <p><strong className="text-text-primary">Unified File:</strong> server_cpu_ocp_heatwise.csv</p>
          <p>
            <strong className="text-text-primary">Records:</strong>{' '}
            {ds ? `${ds.total_records.toLocaleString()} (${ds.air_records.toLocaleString()} Air · ${ds.hybrid_records.toLocaleString()} Hybrid)` : '36,618 (23,514 Air · 13,104 Hybrid)'}
          </p>
          <p><strong className="text-text-primary">Hardware:</strong> 9 × OCP Winterfell (2 × Intel Xeon E5-2678 v3 each)</p>
          <div className="mt-2 space-y-1 text-xs">
            {[
              ['Cooling_Mode', '0 / 1', 'Air (0) vs Hybrid Two-Phase Liquid (1)'],
              ['CPU_Utilization', '0.9 – 123%', 'stress-ng physical-core load (2× raw)'],
              ['CPU_Power_W', '9 – 144 W', 'Per-socket CPU power draw'],
              ['Ambient_Temperature_C', '19.5 – 46.4°C', 'Wind-tunnel inlet air temp (±0.1°C)'],
              ['Diff_Pressure_Pa', '1.9 – 10.1 Pa', 'Tunnel differential pressure (±0.1 Pa)'],
              ['Airflow_m3_h', '169 – 373 m³/h', 'Total tunnel volumetric airflow'],
              ['Power_Airflow_Ratio', 'Engineered', '(CPU_Power_W / Airflow_m3_h) × 100'],
              ['Workload_Power', 'Engineered', 'CPU_Utilization × CPU_Power_W'],
            ].map(([name, range, desc]) => (
              <div key={name} className="flex gap-2">
                <span className="text-primary font-mono w-40 shrink-0">{name}</span>
                <span className="text-text-secondary w-24 shrink-0">{range}</span>
                <span className="text-text-secondary">{desc}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section icon={Layers} title="Data Preprocessing" color="text-warning">
          <ul className="space-y-1.5">
            {[
              'Unpivoted air & hybrid 5-min CSVs into per-CPU observations (37,296 raw rows)',
              'Recovered missing hybrid server-1 CPU utilization from core frequency file',
              'Scaled per-server utilization ×2 to align with hyperthreaded physical-core load steps',
              'Retained labeled steady-state Cases 1–8 and dropped 15 offline-sensor timestamps (36,618 rows)',
              'Dropped Relative_Humidity_pct (Case_ID date proxy) & Clock_Speed_GHz (throttling-downstream)',
              'Engineered Power_Airflow_Ratio and Workload_Power; StandardScaler fitted per fold on train only',
            ].map((s, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-warning mt-0.5 text-xs">▸</span> {s}
              </li>
            ))}
          </ul>
        </Section>

        <Section icon={GitBranch} title="ML Algorithms & Results" color="text-primary">
          <div className="space-y-3">
            {[
              {
                name: 'Linear Regression',
                desc: `OLS baseline. Stratified R²=${lr ? lr.r2.toFixed(4) : '—'} | LOCO R²=${lrLoco ? lrLoco.r2.toFixed(4) : '—'} (${lrLoco ? lrLoco.rmse.toFixed(2) : '—'}°C).`,
              },
              {
                name: 'Decision Tree (Shallow)',
                desc: `max_depth=4, min_samples_leaf=40. Stratified R²=${dt ? dt.r2.toFixed(4) : '—'} | LOCO R²=${dtLoco ? dtLoco.r2.toFixed(4) : '—'} (${dtLoco ? dtLoco.rmse.toFixed(2) : '—'}°C).`,
              },
              {
                name: 'ModeAwareRandomForest (Best)',
                desc: `Separate Air & Hybrid RF sub-ensembles (100 trees, max_depth=10). Stratified R²=${rf ? rf.r2.toFixed(4) : '—'} | Unseen Server LOSO R²=${rfLoso ? rfLoso.r2.toFixed(4) : '—'} | Unseen Case LOCO R²=${rfLoco ? rfLoco.r2.toFixed(4) : '—'} (${rfLoco ? rfLoco.rmse.toFixed(2) : '—'}°C).`,
              },
            ].map(m => (
              <div key={m.name}>
                <p className="text-text-primary font-medium text-xs">{m.name}</p>
                <p>{m.desc}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section icon={BarChart3} title="Evaluation Metrics" color="text-accent">
          <div className="space-y-2">
            {[
              ['R² (Coefficient of Determination)', 'Share of CPU temperature variance explained (1.0 = perfect)'],
              ['RMSE (Root Mean Squared Error)', 'Error magnitude in °C, sensitive to large deviations'],
              ['MAE (Mean Absolute Error)', 'Typical absolute prediction error in °C'],
              ['MAPE (Mean Absolute Percentage Error)', 'Relative percentage error across all test samples'],
              ['Per-Mode & Per-Case Breakdown', 'Validates accuracy separately for Air (C1–C5) and Hybrid (C6–C8)'],
            ].map(([metric, desc]) => (
              <div key={metric}>
                <p className="text-text-primary font-medium text-xs">{metric}</p>
                <p>{desc}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>

      {/* Experimental Test Cases Table */}
      <div className="card">
        <h2 className="text-text-primary font-semibold mb-3">Experimental Test Cases (Paper Table 2)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-card-border">
                {['Case', 'Cooling Mode', 'Inlet Air Setpoint', 'DP Setpoint', 'Vapor Setpoint', '5-Min Timestamps'].map(h => (
                  <th key={h} className="text-left text-text-secondary font-medium py-2 pr-5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CASES_TABLE.map(([cid, mode, inlet, dp, vapor, n]) => (
                <tr key={cid} className="border-b border-card-border/40 hover:bg-card-border/20">
                  <td className="py-2 pr-5 font-mono text-text-primary">Case {cid}</td>
                  <td className="py-2 pr-5">
                    <span className={`px-2 py-0.5 rounded-full font-medium border ${
                      mode === 'Hybrid'
                        ? 'bg-cyan-900/40 text-accent border-cyan-700/40'
                        : 'bg-amber-900/40 text-warning border-amber-700/40'
                    }`}>
                      {mode}
                    </span>
                  </td>
                  <td className="py-2 pr-5 text-text-primary font-mono">{inlet}</td>
                  <td className="py-2 pr-5 text-text-primary font-mono">{dp}</td>
                  <td className="py-2 pr-5 text-text-secondary font-mono">{vapor}</td>
                  <td className="py-2 pr-5 text-text-secondary font-mono">{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Limitations & Future */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Section icon={AlertCircle} title="Known Dataset Limitations" color="text-danger">
          <ul className="space-y-1.5">
            {[
              'Server fans were fixed at 900 rpm; airflow was controlled via wind-tunnel differential pressure',
              'Server 1 in hybrid runs lacks a CPU frequency column (imputed from load-step/case means)',
              'Uninsulated manifold piping absorbs ~200 W of air-side heat in hybrid tests at 25°C inlet',
              'stress-ng utilization readings occasionally exceed 100% in the raw source data',
            ].map((l, i) => <li key={i} className="flex items-start gap-2"><span className="text-danger mt-0.5 text-xs">▸</span>{l}</li>)}
          </ul>
        </Section>

        <Section icon={Clock} title="Future Scope" color="text-success">
          <ul className="space-y-1.5">
            {[
              'Leave-one-case-out evaluation to test extrapolation to unseen inlet temperatures',
              'Gradient boosted trees (XGBoost, LightGBM) and per-core throttling classification',
              'Time-series forecasting for proactive HRU vapor setpoint and pump control',
              'Joint prediction of DIMM memory throttling (~76°C plateau observed in raw data)',
            ].map((f, i) => <li key={i} className="flex items-start gap-2"><span className="text-success mt-0.5 text-xs">▸</span>{f}</li>)}
          </ul>
        </Section>
      </div>
    </div>
  )
}

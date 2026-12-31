import { useState, useEffect } from 'react'
import { Search, ChevronLeft, ChevronRight, Filter } from 'lucide-react'
import { getDataset, getDatasetStats } from '../services/api'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer
} from 'recharts'

const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload?.length) {
    return (
      <div className="bg-card border border-card-border rounded-lg p-3 text-xs shadow-lg">
        <p className="text-text-secondary mb-1">{label}</p>
        {payload.map((p, i) => (
          <p key={i} style={{ color: p.color || p.fill }}>
            {p.name}: <span className="font-semibold">{typeof p.value === 'number' ? p.value.toFixed(0) : p.value}</span>
          </p>
        ))}
      </div>
    )
  }
  return null
}

const TABLE_COLUMNS = [
  { key: 'Case_ID', label: 'Case' },
  { key: 'Cooling_Mode_Label', label: 'Mode' },
  { key: 'Server_ID', label: 'Server' },
  { key: 'CPU_Socket', label: 'CPU' },
  { key: 'CPU_Utilization', label: 'Util %' },
  { key: 'CPU_Power_W', label: 'Power (W)' },
  { key: 'Clock_Speed_GHz', label: 'Clock (GHz)' },
  { key: 'Ambient_Temperature_C', label: 'Ambient (°C)' },
  { key: 'Diff_Pressure_Pa', label: 'ΔP (Pa)' },
  { key: 'Airflow_m3_h', label: 'Airflow' },
  { key: 'Relative_Humidity_pct', label: 'RH %' },
  { key: 'DIMM_Temp_C', label: 'DIMM (°C)' },
  { key: 'Server_Outlet_Temp_C', label: 'Outlet (°C)' },
  { key: 'Temperature', label: 'CPU Temp (°C)' },
]

const DIST_COLUMNS = [
  'Temperature',
  'CPU_Utilization',
  'CPU_Power_W',
  'Clock_Speed_GHz',
  'Ambient_Temperature_C',
  'Diff_Pressure_Pa',
  'Airflow_m3_h',
  'Relative_Humidity_pct',
  'Server_Inlet_Temp_C',
  'Server_Outlet_Temp_C',
  'DIMM_Temp_C',
  'PCH_Temp_C',
  'Fan_Speed_rpm',
  'HRU_Cooling_Power_W',
]

export default function DatasetExplorer() {
  const [records, setRecords] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalRecords, setTotalRecords] = useState(0)
  const [totalFiltered, setTotalFiltered] = useState(0)
  const [search, setSearch] = useState('')
  const [coolingFilter, setCoolingFilter] = useState('all')
  const [caseFilter, setCaseFilter] = useState('all')
  const [serverFilter, setServerFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState(null)
  const [selectedCol, setSelectedCol] = useState('Temperature')

  useEffect(() => {
    setLoading(true)
    getDataset({
      page,
      pageSize: 40,
      search,
      coolingMode: coolingFilter,
      caseId: caseFilter,
      serverId: serverFilter,
    })
      .then(res => {
        setRecords(res.data.records)
        setTotalPages(res.data.total_pages)
        setTotalRecords(res.data.total_records)
        setTotalFiltered(res.data.total_filtered)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [page, search, coolingFilter, caseFilter, serverFilter])

  useEffect(() => {
    getDatasetStats().then(res => setStats(res.data)).catch(() => {})
  }, [])

  const resetToFirstPage = (setter) => (value) => {
    setter(value)
    setPage(1)
  }

  const descStats = stats?.descriptive_stats || {}
  const colStats = descStats[selectedCol] || {}
  const activeDist = stats?.feature_distributions?.[selectedCol] || stats?.temperature_distribution || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-text-primary font-bold text-xl">Dataset Explorer</h1>
        <p className="text-text-secondary text-sm mt-1">
          Explore the HEATWISE OCP Winterfell server telemetry dataset (9 servers × 2 Intel Xeon E5-2678 v3 CPUs × 8 experimental cases)
        </p>
      </div>

      {/* Stats summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Records', value: totalRecords.toLocaleString() },
          { label: 'Matching Filter', value: totalFiltered.toLocaleString() },
          { label: 'Model Features', value: '8 Raw + 2 Engineered' },
          { label: 'Target Column', value: 'Temperature (°C)' },
        ].map(s => (
          <div key={s.label} className="card">
            <p className="text-text-secondary text-xs">{s.label}</p>
            <p className="text-text-primary font-semibold text-sm mt-0.5">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Dynamic feature distribution + stats */}
      {stats && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="card lg:col-span-2">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div>
                <h2 className="text-text-primary font-semibold text-sm">Feature Distribution</h2>
                <p className="text-text-secondary text-xs">Histogram of <span className="text-accent font-mono">{selectedCol}</span></p>
              </div>
              <select
                value={selectedCol}
                onChange={e => setSelectedCol(e.target.value)}
                className="input-field w-auto text-xs"
              >
                {DIST_COLUMNS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={activeDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E3251" />
                <XAxis dataKey="bin" tick={{ fill: '#94A3B8', fontSize: 10 }} interval={2} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" name="Frequency" fill="#06B6D4" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="card">
            <h2 className="text-text-primary font-semibold text-sm mb-3">Summary: {selectedCol}</h2>
            {Object.keys(colStats).length > 0 ? (
              <div className="space-y-2">
                {Object.entries(colStats).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-sm border-b border-card-border/40 pb-1 last:border-0">
                    <span className="text-text-secondary capitalize text-xs">{k}</span>
                    <span className="text-text-primary font-medium text-xs font-mono">
                      {typeof v === 'number' ? v.toFixed(k === 'count' ? 0 : 3) : v}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-text-secondary text-sm">Select a column to view statistics</p>
            )}
          </div>
        </div>
      )}

      {/* Correlations */}
      <div className="card border-blue-800/40 bg-blue-900/10">
        <h2 className="text-text-primary font-semibold text-sm mb-3">Correlation with CPU Temperature</h2>
        <div className="flex flex-wrap gap-2.5">
          {stats?.correlation?.Temperature &&
            Object.entries(stats.correlation.Temperature)
              .filter(([k]) => k !== 'Temperature')
              .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
              .map(([k, v]) => (
                <button
                  key={k}
                  onClick={() => setSelectedCol(k)}
                  className={`bg-card border rounded-lg px-3 py-1.5 text-left transition-colors ${
                    selectedCol === k ? 'border-accent' : 'border-card-border hover:border-primary/50'
                  }`}
                >
                  <p className="text-text-secondary text-[11px]">{k.replaceAll('_', ' ')}</p>
                  <p className={`font-bold text-sm ${Math.abs(v) > 0.4 ? 'text-primary' : Math.abs(v) > 0.2 ? 'text-accent' : 'text-text-secondary'}`}>
                    {v > 0 ? '+' : ''}{v.toFixed(3)}
                  </p>
                </button>
              ))
          }
        </div>
      </div>

      {/* Filters + Table */}
      <div className="card">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="flex items-center gap-2 text-text-primary font-semibold text-sm">
            <Filter size={14} className="text-primary" />
            <span>Telemetry Records</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Cooling mode filter */}
            <select
              value={coolingFilter}
              onChange={e => resetToFirstPage(setCoolingFilter)(e.target.value)}
              className="input-field w-auto text-xs py-1.5"
            >
              <option value="all">All Cooling Modes</option>
              <option value="air">Air Cooling (C1–C5)</option>
              <option value="hybrid">Hybrid Liquid (C6–C8)</option>
            </select>

            {/* Case filter */}
            <select
              value={caseFilter}
              onChange={e => resetToFirstPage(setCaseFilter)(e.target.value)}
              className="input-field w-auto text-xs py-1.5"
            >
              <option value="all">All Cases (1–8)</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map(c => (
                <option key={c} value={c}>Case {c} ({c <= 5 ? 'Air' : 'Hybrid'})</option>
              ))}
            </select>

            {/* Server filter */}
            <select
              value={serverFilter}
              onChange={e => resetToFirstPage(setServerFilter)(e.target.value)}
              className="input-field w-auto text-xs py-1.5"
            >
              <option value="all">All Servers</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(s => (
                <option key={s} value={`srv${s}`}>SRV{s}</option>
              ))}
            </select>

            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
              <input
                type="text"
                placeholder="Search value or text…"
                value={search}
                onChange={e => resetToFirstPage(setSearch)(e.target.value)}
                className="input-field pl-9 w-48 py-1.5 text-xs"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-8 text-text-secondary text-sm">Loading records…</div>
        ) : records.length === 0 ? (
          <div className="text-center py-8 text-text-secondary text-sm">No records match the current filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-card-border">
                  {TABLE_COLUMNS.map(col => (
                    <th key={col.key} className="text-left text-text-secondary font-medium py-2 pr-4 whitespace-nowrap">{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((row, i) => (
                  <tr key={i} className="border-b border-card-border/40 hover:bg-card-border/20 transition-colors">
                    {TABLE_COLUMNS.map(col => {
                      const val = row[col.key]
                      if (col.key === 'Cooling_Mode_Label') {
                        return (
                          <td key={col.key} className="py-1.5 pr-4 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                              val === 'hybrid'
                                ? 'bg-cyan-900/40 text-accent border-cyan-700/40'
                                : 'bg-amber-900/40 text-warning border-amber-700/40'
                            }`}>
                              {val === 'hybrid' ? 'Hybrid' : 'Air'}
                            </span>
                          </td>
                        )
                      }
                      if (col.key === 'Case_ID') {
                        return <td key={col.key} className="py-1.5 pr-4 text-text-secondary font-mono">C{val}</td>
                      }
                      if (col.key === 'Server_ID' || col.key === 'CPU_Socket') {
                        return <td key={col.key} className="py-1.5 pr-4 text-text-secondary uppercase">{val}</td>
                      }
                      return (
                        <td
                          key={col.key}
                          className={`py-1.5 pr-4 whitespace-nowrap font-mono ${
                            col.key === 'Temperature' ? 'font-semibold text-accent' : 'text-text-primary'
                          }`}
                        >
                          {typeof val === 'number' ? val.toFixed(col.key === 'Clock_Speed_GHz' ? 3 : 1) : (val ?? '—')}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between mt-4 flex-wrap gap-2">
          <p className="text-text-secondary text-xs">
            Page {page} of {totalPages} · Showing {records.length} of {totalFiltered.toLocaleString()} matching records ({totalRecords.toLocaleString()} total)
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="btn-secondary disabled:opacity-40 flex items-center gap-1 text-xs py-1.5 px-3"
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="btn-secondary disabled:opacity-40 flex items-center gap-1 text-xs py-1.5 px-3"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

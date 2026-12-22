import {AlertTriangle, X} from 'lucide-react';
import {getScoreColor, getScoreLabel, THERMAL_FRONT_GRADIENT_THRESHOLD} from '../lib/pfzEngine';
import type {PfzCell, ThermalFrontEdge} from '../types/ocean';

interface CellInspectorProps {
  cell: PfzCell;
  adjacentFronts: ThermalFrontEdge[];
  onClose: () => void;
}

function fmtPct(weight: number): string {
  return `${(weight * 100).toFixed(1).replace(/\.0$/, '')}%`;
}

function MetricBar({label, value, weight}: {label: string; value: number | null; weight: number}) {
  const pct = value !== null ? Math.min(100, Math.max(0, value)) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="text-slate-700">
          {label} <span className="text-slate-400">({weight > 0 ? fmtPct(weight) : '—'})</span>
        </span>
        <span className="font-mono tabular-nums font-medium text-slate-900">
          {value !== null ? value : 'Không có'}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-sm bg-slate-100 overflow-hidden">
        {value !== null && (
          <div
            className="h-full transition-all duration-200"
            style={{width: `${pct}%`, backgroundColor: getScoreColor(value)}}
          />
        )}
      </div>
    </div>
  );
}

export function CellInspector({cell, adjacentFronts, onClose}: CellInspectorProps) {
  const isDanger = cell.hazardLevel === 'danger';
  const isCaution = cell.hazardLevel === 'caution';

  return (
    <div className="absolute right-4 bottom-6 z-[900] w-80 max-w-[calc(100vw-2rem)] max-h-[calc(100%-3rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white/95 backdrop-blur-sm shadow-lg p-4">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            {cell.lat.toFixed(2)}°N · {cell.lon.toFixed(2)}°E
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-bold tabular-nums text-slate-900">{cell.totalScore}</span>
            <span className="text-xs text-slate-500">/ 100 · {getScoreLabel(cell.totalScore)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          aria-label="Đóng chi tiết ô"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Hazard banner */}
      {(isDanger || isCaution) && (
        <div
          className={`mt-3 rounded-md border px-2.5 py-2 text-[11px] leading-snug ${
            isDanger
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${isDanger ? 'text-red-600' : 'text-amber-600'}`} />
            <span>{isDanger ? 'Cảnh báo nguy hiểm' : 'Cần lưu ý điều kiện biển'}</span>
          </div>
          <div className="mt-1">{cell.hazardReasons.join(' · ')}</div>
          <div className="mt-0.5 text-[10px] opacity-80">
            Theo mô hình Open-Meteo (không gồm gió), chỉ tham khảo.
          </div>
        </div>
      )}

      {/* Thermal front highlight note */}
      {(cell.isThermalFront || adjacentFronts.length > 0) && (
        <div className="mt-2.5 rounded-md border border-fuchsia-200 bg-fuchsia-50 px-2.5 py-2 text-[11px] text-fuchsia-950 leading-snug">
          <div className="font-semibold">≈ Vùng giao tranh nước nóng – lạnh</div>
          {adjacentFronts.length > 0 ? (
            <div className="mt-0.5 font-mono tabular-nums text-[10.5px]">
              Biên mạnh nhất: {adjacentFronts[0].warmSst.toFixed(1).replace('.', ',')} ↔{' '}
              {adjacentFronts[0].coldSst.toFixed(1).replace('.', ',')} °C (Δ{adjacentFronts[0].deltaSst.toFixed(2).replace('.', ',')} °C)
            </div>
          ) : (
            <div className="mt-0.5 text-[10.5px]">
              Gradient ô ≥ {THERMAL_FRONT_GRADIENT_THRESHOLD.toFixed(2).replace('.', ',')} °C/100 km.
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 py-3 text-xs border-b border-slate-100">
        <div>
          <div className="text-slate-500">Nhiệt độ mặt biển</div>
          <div className="font-mono tabular-nums font-medium text-slate-900">
            {cell.sst !== null ? `${cell.sst.toFixed(2)} °C` : '—'}
          </div>
          <div className="text-[10px] text-slate-400">
            {cell.sstSource === 'satellite' ? 'Vệ tinh MUR' : 'Mô hình Open-Meteo'}
          </div>
        </div>

        <div>
          <div className="text-slate-500">Mặt trận nhiệt</div>
          <div className="font-mono tabular-nums font-medium text-slate-900">
            {cell.frontGradient.toFixed(2)} °C/100km
          </div>
          <div className="text-[10px] text-slate-400">
            {cell.frontSource === 'satellite' ? 'Phân vị 90 vệ tinh' : 'Gradient mô hình'}
          </div>
        </div>

        <div>
          <div className="text-slate-500">Chlorophyll-a</div>
          <div className="font-mono tabular-nums font-medium text-slate-900">
            {cell.chlorophyll !== null ? `${cell.chlorophyll.toFixed(3)} mg/m³` : 'Chưa kích hoạt'}
          </div>
        </div>

        <div>
          <div className="text-slate-500">Sóng &amp; dòng chảy</div>
          <div className="font-mono tabular-nums font-medium text-slate-900">
            {cell.waveHeight !== null ? `${cell.waveHeight.toFixed(1)} m` : '—'} ·{' '}
            {cell.currentVelocity !== null ? `${cell.currentVelocity.toFixed(2)} m/s` : '—'}
          </div>
        </div>
      </div>

      <div className="pt-3 space-y-2">
        <MetricBar label="SST" value={cell.breakdown.sst} weight={cell.weights.sst} />
        <MetricBar label="Mặt trận nhiệt" value={cell.breakdown.front} weight={cell.weights.front} />
        {cell.usedSatelliteWeights && cell.breakdown.chlorophyll !== null && (
          <MetricBar label="Chlorophyll-a" value={cell.breakdown.chlorophyll} weight={cell.weights.chlorophyll} />
        )}
        <MetricBar label="Dòng hải lưu" value={cell.breakdown.current} weight={cell.weights.current} />
        <MetricBar label="An toàn sóng" value={cell.breakdown.safety} weight={cell.weights.safety} />
      </div>

      {!cell.usedSatelliteWeights && (
        <p className="mt-2.5 pt-2 border-t border-slate-100 text-[10px] text-slate-500 leading-snug">
          Chlorophyll-a vệ tinh chưa kích hoạt — trọng số được phân bổ lại theo tỷ lệ giữa các biến động lực khả dụng (tổng 100%).
        </p>
      )}
    </div>
  );
}

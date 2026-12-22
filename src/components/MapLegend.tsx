import {HAZARD_THRESHOLDS, THERMAL_FRONT_GRADIENT_THRESHOLD, type ColorScaleLegend} from '../lib/pfzEngine';
import type {ColorScaleMode} from '../types/ocean';

interface MapLegendProps {
  legend: ColorScaleLegend;
  colorMode: ColorScaleMode;
  onChangeColorMode: (mode: ColorScaleMode) => void;
  showThermalFronts: boolean;
  showHazardWarnings: boolean;
}

export function MapLegend({
  legend,
  colorMode,
  onChangeColorMode,
  showThermalFronts,
  showHazardWarnings,
}: MapLegendProps) {
  const frontThreshStr = THERMAL_FRONT_GRADIENT_THRESHOLD.toFixed(2).replace('.', ',');
  const waveDangerStr = HAZARD_THRESHOLDS.waveDangerM.toFixed(0);
  const waveCautionStr = HAZARD_THRESHOLDS.waveCautionM.toFixed(0);
  const currDangerStr = HAZARD_THRESHOLDS.currentDangerMs.toFixed(1).replace('.', ',');
  const currCautionStr = HAZARD_THRESHOLDS.currentCautionMs.toFixed(0);

  return (
    <div className="absolute left-3 bottom-6 z-[850] w-68 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white/95 backdrop-blur-sm shadow-md p-3 text-xs">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="font-semibold text-slate-900">Thang màu PFZ</span>
        {colorMode === 'relative' && (
          <span className="font-mono tabular-nums text-[10px] text-slate-500">
            {legend.minScore}–{legend.maxScore}
          </span>
        )}
      </div>

      {/* Mode toggle */}
      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-slate-100 mb-2.5">
        <button
          type="button"
          onClick={() => onChangeColorMode('absolute')}
          className={`rounded px-2 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
            colorMode === 'absolute'
              ? 'bg-white text-sky-950 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Tuyệt đối (0–100)
        </button>
        <button
          type="button"
          onClick={() => onChangeColorMode('relative')}
          className={`rounded px-2 py-1 text-[10px] font-medium transition-colors whitespace-nowrap ${
            colorMode === 'relative'
              ? 'bg-white text-sky-950 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Tương đối (phân vị)
        </button>
      </div>

      {/* 5-stop color ramp */}
      <div className="space-y-1">
        {legend.stops.map((stop) => (
          <div key={stop.color} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-2 text-slate-700 min-w-0">
              <span
                className="inline-block h-3 w-4 rounded-sm border border-slate-900/10 shrink-0"
                style={{backgroundColor: stop.color, opacity: Math.min(1, stop.opacity + 0.3)}}
              />
              <span className="truncate">{stop.label}</span>
            </span>
            <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
              {stop.min}–{stop.max}
            </span>
          </div>
        ))}
      </div>

      {/* Overlays key */}
      {(showThermalFronts || showHazardWarnings) && (
        <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1.5">
          {showThermalFronts && (
            <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-700">
              <span className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center w-5 shrink-0">
                  <span className="w-full border-t-[3px] border-dashed border-[#d946ef]" />
                </span>
                <span className="truncate">Front nhiệt (≈ nóng–lạnh)</span>
              </span>
              <span className="font-mono tabular-nums text-[9.5px] text-slate-500 shrink-0">
                ≥ {frontThreshStr} °C/100km
              </span>
            </div>
          )}

          {showHazardWarnings && (
            <>
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-700">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#dc2626] border border-white text-white text-[10px] font-extrabold leading-none shadow-sm shrink-0">
                    !
                  </span>
                  <span className="truncate">Nguy hiểm</span>
                </span>
                <span className="font-mono tabular-nums text-[9.5px] text-slate-500 shrink-0">
                  Sóng ≥{waveDangerStr}m · Dòng ≥{currDangerStr}m/s
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-700">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[#d97706] border border-white text-white text-[9px] font-extrabold leading-none shadow-sm shrink-0 ml-[1px]">
                    !
                  </span>
                  <span className="truncate">Cần lưu ý</span>
                </span>
                <span className="font-mono tabular-nums text-[9.5px] text-slate-500 shrink-0">
                  Sóng {waveCautionStr}–{waveDangerStr}m · Dòng {currCautionStr}–{currDangerStr}m/s
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {colorMode === 'relative' && (
        <p className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-500 leading-snug">
          Chỉ kéo giãn màu trực quan theo đợt giờ hiện tại; điểm số thật của ô không thay đổi.
        </p>
      )}

      {showHazardWarnings && (
        <p className="mt-2 pt-2 border-t border-slate-100 text-[9.5px] text-slate-500 leading-snug">
          Cảnh báo từ mô hình Open-Meteo (lưới 0,5°, không gồm gió) chỉ dùng tham khảo kế hoạch, không thay thế cảnh báo hàng hải chính thức.
        </p>
      )}
    </div>
  );
}

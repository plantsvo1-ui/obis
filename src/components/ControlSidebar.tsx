import {RefreshCw, Satellite, SlidersHorizontal, X} from 'lucide-react';
import {getMoonFishingNoteVi, getMoonPhaseInfo} from '../lib/moonPhase';
import {SPECIES_LIST, SPECIES_PROFILES} from '../lib/regions';
import type {LayerVisibility, SatelliteBundle, SpeciesId} from '../types/ocean';

interface ControlSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  species: SpeciesId;
  onChangeSpecies: (s: SpeciesId) => void;
  useSatellite: boolean;
  onToggleUseSatellite: (val: boolean) => void;
  satellite: SatelliteBundle;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  minScoreFilter: number;
  onChangeMinScore: (val: number) => void;
  times: string[];
  timeIndex: number;
  onChangeTimeIndex: (idx: number) => void;
  onRefresh: () => void;
  loading: boolean;
  obisCount: number;
  logbookCount: number;
  frontEdgeCount: number;
  frontCellCount: number;
  dangerCount: number;
  cautionCount: number;
}

function formatForecastTime(iso: string): string {
  if (!iso) return '—';
  const normalized = iso.length === 16 ? `${iso}:00` : iso;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ControlSidebar({
  isOpen,
  onClose,
  species,
  onChangeSpecies,
  useSatellite,
  onToggleUseSatellite,
  satellite,
  layers,
  onToggleLayer,
  minScoreFilter,
  onChangeMinScore,
  times,
  timeIndex,
  onChangeTimeIndex,
  onRefresh,
  loading,
  obisCount,
  logbookCount,
  frontEdgeCount,
  frontCellCount,
  dangerCount,
  cautionCount,
}: ControlSidebarProps) {
  const activeProfile = SPECIES_PROFILES[species];
  const currentTimeLabel = times[timeIndex] ? formatForecastTime(times[timeIndex]) : 'Đang tải…';

  // Moon phase for the currently selected forecast time slot. Purely informational: displayed
  // separately from the PFZ score, never mixed into it (see pfzEngine.ts's "no additive
  // bonuses" scoring philosophy). times[i] may be a 16-char "YYYY-MM-DDTHH:mm" local string
  // without seconds/offset, same as formatForecastTime above, so it is normalized the same way.
  const activeTimeIso = times[timeIndex];
  const activeDate = activeTimeIso
    ? new Date(activeTimeIso.length === 16 ? `${activeTimeIso}:00` : activeTimeIso)
    : null;
  const moonPhase =
    activeDate && !Number.isNaN(activeDate.getTime()) ? getMoonPhaseInfo(activeDate) : null;
  const moonFishingNote = moonPhase ? getMoonFishingNoteVi(moonPhase, species) : '';

  const layerItems: {key: keyof LayerVisibility; label: string; hint: string; disabled?: boolean}[] = [
    {key: 'pfzGrid', label: 'Lưới điểm PFZ', hint: '0,5° × 0,5°'},
    {
      key: 'thermalFronts',
      label: 'Front nhiệt (Nóng – lạnh)',
      hint: `${frontEdgeCount} biên · ${frontCellCount} ô`,
    },
    {
      key: 'hazardWarnings',
      label: 'Cảnh báo nguy hiểm (!)',
      hint: `${dangerCount} NH · ${cautionCount} LY`,
    },
    {
      key: 'satelliteChl',
      label: 'Chlorophyll-a vệ tinh',
      hint: satellite.chlorophyll
        ? 'VIIRS ~9 km'
        : satellite.status === 'unconfigured'
          ? 'Chưa cấu hình'
          : 'Chưa tải được',
      disabled: !satellite.chlorophyll,
    },
    {
      key: 'satelliteSst',
      label: 'Nhiệt độ mặt biển vệ tinh',
      hint: satellite.sst
        ? 'MUR ~5,5 km'
        : satellite.status === 'unconfigured'
          ? 'Chưa cấu hình'
          : 'Chưa tải được',
      disabled: !satellite.sst,
    },
    {key: 'currents', label: 'Dòng hải lưu', hint: 'Open-Meteo'},
    {key: 'obis', label: 'Điểm sinh học OBIS', hint: `${obisCount} ghi nhận`},
    {key: 'logbook', label: 'Nhật ký khai thác', hint: `${logbookCount} điểm`, disabled: logbookCount === 0},
  ];

  return (
    <aside
      className={`${
        isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      } fixed lg:static inset-y-0 left-0 z-[1000] w-80 shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200`}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <SlidersHorizontal className="w-4 h-4 text-sky-800" />
          <span>Bảng điều khiển hải dương</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
          aria-label="Đóng bảng điều khiển"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Species selector */}
        <section>
          <label htmlFor="species-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Nhóm loài mục tiêu
          </label>
          <select
            id="species-select"
            value={species}
            onChange={(e) => onChangeSpecies(e.target.value as SpeciesId)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
          >
            {SPECIES_LIST.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-slate-500 leading-relaxed">{activeProfile.description}</p>
          <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-600">
            SST {activeProfile.sstRange.min}–{activeProfile.sstRange.max} °C · Chl {activeProfile.chlorophyllRange.min}–{activeProfile.chlorophyllRange.max} mg/m³
          </div>
        </section>

        {/* Satellite scoring switch */}
        <section className="pt-4 border-t border-slate-100">
          <div className="flex items-start justify-between gap-3">
            <label htmlFor="sat-toggle" className="text-xs font-semibold text-slate-800 leading-snug cursor-pointer">
              <span className="inline-flex items-center gap-1.5">
                <Satellite className="w-3.5 h-3.5 text-sky-800" />
                Chấm điểm bằng SST và chlorophyll vệ tinh
              </span>
            </label>
            <input
              id="sat-toggle"
              type="checkbox"
              checked={useSatellite}
              onChange={(e) => onToggleUseSatellite(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-sky-800 cursor-pointer shrink-0"
            />
          </div>

          <p className="mt-2 text-xs text-slate-500 leading-relaxed">
            {satellite.status === 'loading' && 'Đang tải dữ liệu vệ tinh từ NOAA CoastWatch ERDDAP…'}
            {satellite.status === 'ready' &&
              `Đã sẵn sàng · SST ${satellite.sst?.timestamp.slice(0, 10)} · Chl ${satellite.chlorophyll?.timestamp.slice(0, 10)}`}
            {(satellite.status === 'partial' ||
              satellite.status === 'error' ||
              satellite.status === 'unconfigured') &&
              satellite.errorMessage}
            {satellite.status === 'idle' && 'Chưa kích hoạt tải dữ liệu vệ tinh.'}
          </p>

          <p className="mt-1.5 text-[11px] text-slate-500">
            Trọng số gốc: SST 25% · Front 25% · Chl 25% · Dòng 15% · Sóng 10%. Khi thiếu Chl-a, tự phân bổ lại theo tỷ lệ (33,3 / 33,3 / 20 / 13,3%).
          </p>
        </section>

        {/* Forecast time slider */}
        <section className="pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-700">Khung giờ dự báo</span>
            <span className="font-mono tabular-nums text-sky-900 font-medium">{currentTimeLabel}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, times.length - 1)}
            value={timeIndex}
            onChange={(e) => onChangeTimeIndex(Number(e.target.value))}
            disabled={times.length <= 1}
            className="w-full accent-sky-800 cursor-pointer disabled:opacity-40"
            aria-label="Chọn khung giờ dự báo hải dương"
          />
          <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>Hiện tại</span>
            <span>+72 giờ</span>
          </div>
        </section>

        {/* Moon phase (informational only — not mixed into the PFZ score) */}
        {moonPhase && (
          <section className="pt-4 border-t border-slate-100">
            <div className="flex items-start gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5">
              <span className="text-xl leading-none" aria-hidden="true">
                {moonPhase.icon}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">{moonPhase.phaseLabelVi}</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {Math.round(moonPhase.illumination * 100)}%
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">{moonFishingNote}</p>
              </div>
            </div>
          </section>
        )}

        {/* Min score filter */}
        <section className="pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-700">Lọc điểm tối thiểu</span>
            <span className="font-mono tabular-nums text-slate-900 font-medium">&ge; {minScoreFilter}</span>
          </div>
          <input
            type="range"
            min={0}
            max={85}
            step={5}
            value={minScoreFilter}
            onChange={(e) => onChangeMinScore(Number(e.target.value))}
            className="w-full accent-sky-800 cursor-pointer"
            aria-label="Lọc điểm PFZ tối thiểu"
          />
        </section>

        {/* Layers */}
        <section className="pt-4 border-t border-slate-100">
          <h3 className="text-xs font-semibold text-slate-700 mb-2">Lớp dữ liệu bản đồ</h3>
          <div className="space-y-2">
            {layerItems.map((item) => (
              <label
                key={item.key}
                className={`flex items-center justify-between text-xs ${
                  item.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <span className="flex items-center gap-2 text-slate-800">
                  <input
                    type="checkbox"
                    checked={layers[item.key]}
                    disabled={item.disabled}
                    onChange={() => onToggleLayer(item.key)}
                    className="h-3.5 w-3.5 accent-sky-800"
                  />
                  <span>{item.label}</span>
                </span>
                <span className="font-mono text-[10px] text-slate-400 whitespace-nowrap">{item.hint}</span>
              </label>
            ))}
          </div>
        </section>

        {/* Score scale legend */}
        <section className="pt-4 border-t border-slate-100">
          <h3 className="text-xs font-semibold text-slate-700 mb-2">Thang điểm ngư trường (0–100)</h3>
          <div className="h-2.5 w-full rounded-sm overflow-hidden flex">
            <div className="flex-1 bg-[#6baed6]" />
            <div className="flex-1 bg-[#2ec4b6]" />
            <div className="flex-1 bg-[#f9c74f]" />
            <div className="flex-1 bg-[#f8961e]" />
            <div className="flex-1 bg-[#d62828]" />
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-mono tabular-nums text-slate-500">
            <span>0–39</span>
            <span>40–59</span>
            <span>60–74</span>
            <span>75–84</span>
            <span>85+</span>
          </div>
        </section>
      </div>

      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Đang cập nhật dữ liệu…' : 'Tải lại dữ liệu hải dương'}
        </button>
      </div>
    </aside>
  );
}

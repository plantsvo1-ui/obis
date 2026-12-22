import {useCallback, useEffect, useMemo, useState} from 'react';
import {Download, Menu} from 'lucide-react';
import {ControlSidebar} from './components/ControlSidebar';
import {CellInspector} from './components/CellInspector';
import {DataSourcesView} from './components/DataSourcesView';
import {LogbookView} from './components/LogbookView';
import {MapLegend} from './components/MapLegend';
import {PfzMap} from './components/PfzMap';
import {exportPfzToExcel} from './lib/excelUtils';
import {buildColorScaleLegend, detectThermalFrontEdges, scorePfzGrid} from './lib/pfzEngine';
import {SPECIES_PROFILES} from './lib/regions';
import {fetchMarineForecast} from './services/marineApi';
import {fetchObisOccurrences} from './services/obisApi';
import {fetchSatelliteBundle} from './services/satelliteApi';
import type {
  ActiveView,
  ColorScaleMode,
  LayerVisibility,
  LogbookEntry,
  MarineDataset,
  ObisOccurrence,
  PfzCell,
  SatelliteBundle,
  SpeciesId,
} from './types/ocean';

const INITIAL_SATELLITE: SatelliteBundle = {
  sst: null,
  chlorophyll: null,
  fetchedAt: '',
  status: 'idle',
  errorMessage: null,
  isCorsBlocked: false,
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('map');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [species, setSpecies] = useState<SpeciesId>('all');
  const [useSatellite, setUseSatellite] = useState(true);
  const [colorMode, setColorMode] = useState<ColorScaleMode>('absolute');
  const [minScoreFilter, setMinScoreFilter] = useState(0);
  const [timeIndex, setTimeIndex] = useState(0);
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);

  const [layers, setLayers] = useState<LayerVisibility>({
    pfzGrid: true,
    thermalFronts: true,
    hazardWarnings: true,
    satelliteChl: false,
    satelliteSst: false,
    currents: true,
    obis: true,
    logbook: true,
  });

  const [marine, setMarine] = useState<MarineDataset | null>(null);
  const [marineLoading, setMarineLoading] = useState(true);
  const [marineError, setMarineError] = useState<string | null>(null);

  const [satellite, setSatellite] = useState<SatelliteBundle>(INITIAL_SATELLITE);
  const [obisRecords, setObisRecords] = useState<ObisOccurrence[]>([]);
  const [logbookEntries, setLogbookEntries] = useState<LogbookEntry[]>([]);

  const loadAllData = useCallback(async () => {
    setMarineLoading(true);
    setMarineError(null);
    setSatellite((prev) => ({...prev, status: 'loading', errorMessage: null}));

    const marinePromise = fetchMarineForecast()
      .then((data) => {
        setMarine(data);
        setTimeIndex(0);
      })
      .catch((err) => {
        setMarineError(err instanceof Error ? err.message : 'Không tải được dữ liệu Open-Meteo Marine.');
      })
      .finally(() => {
        setMarineLoading(false);
      });

    const satPromise = fetchSatelliteBundle().then((bundle) => {
      setSatellite(bundle);
    });

    const obisPromise = fetchObisOccurrences()
      .then((records) => setObisRecords(records))
      .catch(() => {
        // OBIS is supplementary; keep map functional if unavailable
      });

    await Promise.allSettled([marinePromise, satPromise, obisPromise]);
  }, []);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const activeFrame = marine?.frames[timeIndex] ?? marine?.frames[0] ?? null;

  const modelCells = useMemo<PfzCell[]>(() => {
    if (!activeFrame) return [];
    return scorePfzGrid(activeFrame.cells, {
      species,
      useSatellite: false,
    });
  }, [activeFrame, species]);

  const scoredCells = useMemo<PfzCell[]>(() => {
    if (!activeFrame) return [];
    return scorePfzGrid(activeFrame.cells, {
      species,
      useSatellite: useSatellite && (satellite.sst !== null || satellite.chlorophyll !== null),
      satSst: satellite.sst,
      satChl: satellite.chlorophyll,
    });
  }, [activeFrame, satellite.chlorophyll, satellite.sst, species, useSatellite]);

  const selectedCell = useMemo(
    () => scoredCells.find((c) => c.id === selectedCellId) ?? null,
    [scoredCells, selectedCellId],
  );

  const visibleCount = useMemo(
    () => scoredCells.filter((c) => c.totalScore >= minScoreFilter).length,
    [minScoreFilter, scoredCells],
  );

  const legend = useMemo(
    () => buildColorScaleLegend(scoredCells.map((c) => c.totalScore), colorMode),
    [colorMode, scoredCells],
  );

  const frontEdges = useMemo(
    () => detectThermalFrontEdges(scoredCells),
    [scoredCells],
  );

  const frontCellCount = useMemo(
    () => scoredCells.filter((c) => c.isThermalFront).length,
    [scoredCells],
  );

  const dangerCount = useMemo(
    () => scoredCells.filter((c) => c.hazardLevel === 'danger').length,
    [scoredCells],
  );

  const cautionCount = useMemo(
    () => scoredCells.filter((c) => c.hazardLevel === 'caution').length,
    [scoredCells],
  );

  const selectedCellFronts = useMemo(
    () =>
      selectedCell
        ? frontEdges.filter((e) => e.warmCellId === selectedCell.id || e.coldCellId === selectedCell.id)
        : [],
    [frontEdges, selectedCell],
  );

  const topCell = scoredCells[0] ?? null;

  const handleToggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({...prev, [key]: !prev[key]}));
  }, []);

  const handleSelectCell = useCallback((cell: PfzCell) => {
    setSelectedCellId(cell.id);
  }, []);

  const handleExport = () => {
    if (scoredCells.length === 0) return;
    exportPfzToExcel(
      scoredCells,
      activeFrame?.time ?? '',
      SPECIES_PROFILES[species].name,
      useSatellite,
    );
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Clean 3-zone top bar */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-6 z-[1100]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="lg:hidden p-2 -ml-2 rounded-md text-slate-600 hover:bg-slate-100 shrink-0"
            aria-label="Mở bảng điều khiển"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-base font-bold tracking-tight text-sky-950 whitespace-nowrap truncate">
            Ngư trường Tiềm năng Việt Nam
          </span>
        </div>

        <nav className="hidden sm:flex items-center gap-6 text-sm font-medium">
          {(
            [
              {id: 'map', label: 'Bản đồ'},
              {id: 'logbook', label: 'Nhật ký khai thác'},
              {id: 'sources', label: 'Nguồn dữ liệu'},
            ] as {id: ActiveView; label: string}[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                activeView === tab.id
                  ? 'border-sky-800 text-sky-950'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={handleExport}
          disabled={scoredCells.length === 0}
          className="inline-flex items-center gap-1.5 rounded-md bg-sky-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Xuất Excel
        </button>
      </header>

      {/* Mobile tab strip */}
      <div className="sm:hidden flex items-center border-b border-slate-200 bg-white px-4 text-xs font-medium">
        {(
          [
            {id: 'map', label: 'Bản đồ'},
            {id: 'logbook', label: 'Nhật ký'},
            {id: 'sources', label: 'Nguồn dữ liệu'},
          ] as {id: ActiveView; label: string}[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            className={`px-3 py-2.5 border-b-2 whitespace-nowrap ${
              activeView === tab.id ? 'border-sky-800 text-sky-950' : 'border-transparent text-slate-500'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main content area */}
      <div className="flex-1 flex min-h-0 relative">
        {activeView === 'map' && (
          <>
            <ControlSidebar
              isOpen={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
              species={species}
              onChangeSpecies={setSpecies}
              useSatellite={useSatellite}
              onToggleUseSatellite={setUseSatellite}
              satellite={satellite}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              minScoreFilter={minScoreFilter}
              onChangeMinScore={setMinScoreFilter}
              times={marine?.times ?? []}
              timeIndex={timeIndex}
              onChangeTimeIndex={setTimeIndex}
              onRefresh={() => void loadAllData()}
              loading={marineLoading}
              obisCount={obisRecords.length}
              logbookCount={logbookEntries.length}
              frontEdgeCount={frontEdges.length}
              frontCellCount={frontCellCount}
              dangerCount={dangerCount}
              cautionCount={cautionCount}
            />

            {sidebarOpen && (
              <div
                className="fixed inset-0 z-[950] bg-slate-900/25 lg:hidden"
                onClick={() => setSidebarOpen(false)}
              />
            )}

            <main className="flex-1 relative min-w-0">
              <PfzMap
                cells={scoredCells}
                selectedCellId={selectedCellId}
                onSelectCell={handleSelectCell}
                minScoreFilter={minScoreFilter}
                layers={layers}
                satellite={satellite}
                obisRecords={obisRecords}
                logbookEntries={logbookEntries}
                legend={legend}
                frontEdges={frontEdges}
              />

              <MapLegend
                legend={legend}
                colorMode={colorMode}
                onChangeColorMode={setColorMode}
                showThermalFronts={layers.thermalFronts}
                showHazardWarnings={layers.hazardWarnings}
              />

              {/* Subtle top-left summary strip */}
              <div className="absolute left-14 top-3 z-[800] max-w-[calc(100%-5rem)] rounded-md border border-slate-200 bg-white/92 backdrop-blur-sm px-3 py-1.5 text-xs text-slate-700 shadow-sm pointer-events-none">
                {marineLoading && 'Đang tải dự báo hải dương từ Open-Meteo Marine…'}
                {!marineLoading && marineError && <span className="text-rose-700">{marineError}</span>}
                {!marineLoading && !marineError && (
                  <span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">{visibleCount}</span>
                    /{scoredCells.length} ô vùng biển
                    {topCell && (
                      <>
                        <span className="mx-2 text-slate-300">·</span>
                        Cao nhất: <span className="font-mono tabular-nums font-semibold text-slate-900">{topCell.totalScore}</span>{' '}
                        ({topCell.lat.toFixed(1)}°N, {topCell.lon.toFixed(1)}°E)
                      </>
                    )}
                  </span>
                )}
              </div>

              {selectedCell && (
                <CellInspector
                  cell={selectedCell}
                  adjacentFronts={selectedCellFronts}
                  onClose={() => setSelectedCellId(null)}
                />
              )}
            </main>
          </>
        )}

        {activeView === 'logbook' && (
          <LogbookView
            entries={logbookEntries}
            onChangeEntries={setLogbookEntries}
            modelCells={modelCells}
          />
        )}

        {activeView === 'sources' && <DataSourcesView />}
      </div>
    </div>
  );
}

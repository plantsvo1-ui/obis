import {useEffect, useMemo, useRef} from 'react';
import L from 'leaflet';
import {COASTAL_PORTS, MAP_CENTER, MAP_INITIAL_ZOOM, VIETNAMESE_REFERENCE_LABELS} from '../lib/regions';
import {type ColorScaleLegend, getDisplayStyleForCell, getScoreLabel} from '../lib/pfzEngine';
import {rasterToDataUrl} from '../lib/satelliteRaster';
import type {
  LayerVisibility,
  LogbookEntry,
  ObisOccurrence,
  PfzCell,
  SatelliteBundle,
  ThermalFrontEdge,
} from '../types/ocean';

interface PfzMapProps {
  cells: PfzCell[];
  selectedCellId: string | null;
  onSelectCell: (cell: PfzCell) => void;
  minScoreFilter: number;
  layers: LayerVisibility;
  satellite: SatelliteBundle;
  obisRecords: ObisOccurrence[];
  logbookEntries: LogbookEntry[];
  legend: ColorScaleLegend;
  frontEdges: ThermalFrontEdge[];
}

export function PfzMap({
  cells,
  selectedCellId,
  onSelectCell,
  minScoreFilter,
  layers,
  satellite,
  obisRecords,
  logbookEntries,
  legend,
  frontEdges,
}: PfzMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  const pfzLayerRef = useRef<L.LayerGroup | null>(null);
  const pfzRectsRef = useRef<Map<string, L.Rectangle>>(new Map());
  const frontEdgesLayerRef = useRef<L.LayerGroup | null>(null);
  const frontEdgesRef = useRef<Map<string, {halo: L.Polyline; line: L.Polyline}>>(new Map());
  const frontBadgesLayerRef = useRef<L.LayerGroup | null>(null);
  const frontBadgesRef = useRef<Map<string, L.Marker>>(new Map());
  const hazardLayerRef = useRef<L.LayerGroup | null>(null);
  const hazardMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const currentLayerRef = useRef<L.LayerGroup | null>(null);
  const obisLayerRef = useRef<L.LayerGroup | null>(null);
  const logbookLayerRef = useRef<L.LayerGroup | null>(null);
  const satSstLayerRef = useRef<L.ImageOverlay | null>(null);
  const satChlLayerRef = useRef<L.ImageOverlay | null>(null);

  const sstOverlay = useMemo(() => {
    if (!satellite.sst) return null;
    return rasterToDataUrl(satellite.sst, 200);
  }, [satellite.sst]);

  const chlOverlay = useMemo(() => {
    if (!satellite.chlorophyll) return null;
    return rasterToDataUrl(satellite.chlorophyll, 205);
  }, [satellite.chlorophyll]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: MAP_CENTER,
      zoom: MAP_INITIAL_ZOOM,
      minZoom: 5,
      maxZoom: 18,
      zoomControl: true,
    });

    map.attributionControl.setPrefix(
      'Bản đồ nền: <a href="https://leafletjs.com/">Leaflet</a>',
    );

    // Esri World Ocean Base uses ArcGIS {z}/{y}/{x} axis order (not {z}/{x}/{y})
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '© Esri, Garmin, GEBCO, NOAA NGDC',
        maxNativeZoom: 13,
        maxZoom: 18,
      },
    ).addTo(map);

    // Dedicated pane above PFZ rectangles (400) and below markers/labels (600/650) for thermal fronts
    const frontsPane = map.createPane('thermalFrontsPane');
    frontsPane.style.zIndex = '460';

    // Dedicated pane for top-right "!" hazard badges (above fronts/currents, below Vietnamese labels)
    const hazardPane = map.createPane('hazardPane');
    hazardPane.style.zIndex = '620';

    // Non-blocking pane above PFZ rectangles and markers for crisp Vietnamese labels
    const labelPane = map.createPane('vnLabels');
    labelPane.style.zIndex = '650';
    labelPane.style.pointerEvents = 'none';

    pfzLayerRef.current = L.layerGroup().addTo(map);
    frontEdgesLayerRef.current = L.layerGroup().addTo(map);
    frontBadgesLayerRef.current = L.layerGroup().addTo(map);
    currentLayerRef.current = L.layerGroup().addTo(map);
    obisLayerRef.current = L.layerGroup().addTo(map);
    logbookLayerRef.current = L.layerGroup().addTo(map);
    hazardLayerRef.current = L.layerGroup().addTo(map);

    // Coastal ports & reference landmarks (non-interactive so PFZ/OBIS clicks are never blocked)
    const portsGroup = L.layerGroup().addTo(map);
    COASTAL_PORTS.forEach((port) => {
      L.circleMarker([port.lat, port.lon], {
        radius: 4,
        color: '#0c4a6e',
        weight: 1.5,
        fillColor: '#ffffff',
        fillOpacity: 1,
        interactive: false,
        pane: 'vnLabels',
      })
        .bindTooltip(port.name, {
          permanent: true,
          direction: 'left',
          offset: [-6, 0],
          className: 'pfz-port-label',
          interactive: false,
          pane: 'vnLabels',
        })
        .addTo(portsGroup);
    });

    // Subtle zoom-scaled Vietnamese regional reference labels
    const refLabelsGroup = L.layerGroup().addTo(map);
    const refMarkers = VIETNAMESE_REFERENCE_LABELS.map((ref) => {
      const marker = L.marker([ref.lat, ref.lon], {
        interactive: false,
        keyboard: false,
        pane: 'vnLabels',
        icon: L.divIcon({
          className: 'pfz-ref-icon',
          html: `<span class="pfz-ref-label pfz-ref-${ref.kind}">${ref.name}</span>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      });
      return {ref, marker};
    });

    const syncRefLabels = () => {
      const z = map.getZoom();
      refMarkers.forEach(({ref, marker}) => {
        const shouldShow = z >= ref.minZoom && z <= ref.maxZoom;
        if (shouldShow && !refLabelsGroup.hasLayer(marker)) {
          marker.addTo(refLabelsGroup);
        } else if (!shouldShow && refLabelsGroup.hasLayer(marker)) {
          refLabelsGroup.removeLayer(marker);
        }
      });
    };
    syncRefLabels();
    map.on('zoomend', syncRefLabels);

    mapRef.current = map;

    const handleResize = () => map.invalidateSize();
    window.addEventListener('resize', handleResize);
    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
      pfzRectsRef.current.clear();
      frontEdgesRef.current.clear();
      frontBadgesRef.current.clear();
      hazardMarkersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Satellite SST raster overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (satSstLayerRef.current) {
      map.removeLayer(satSstLayerRef.current);
      satSstLayerRef.current = null;
    }

    if (layers.satelliteSst && sstOverlay) {
      satSstLayerRef.current = L.imageOverlay(sstOverlay.url, sstOverlay.bounds, {
        opacity: 0.72,
        interactive: false,
      }).addTo(map);
      satSstLayerRef.current.bringToBack();
    }
  }, [layers.satelliteSst, sstOverlay]);

  // Satellite Chlorophyll-a raster overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (satChlLayerRef.current) {
      map.removeLayer(satChlLayerRef.current);
      satChlLayerRef.current = null;
    }

    if (layers.satelliteChl && chlOverlay) {
      satChlLayerRef.current = L.imageOverlay(chlOverlay.url, chlOverlay.bounds, {
        opacity: 0.74,
        interactive: false,
      }).addTo(map);
    }
  }, [layers.satelliteChl, chlOverlay]);

  // PFZ grid cells — keyed diff/update prevents duplicate layers and compounding opacity
  useEffect(() => {
    const group = pfzLayerRef.current;
    const rectMap = pfzRectsRef.current;
    if (!group) return;

    if (!layers.pfzGrid) {
      rectMap.forEach((rect) => group.removeLayer(rect));
      rectMap.clear();
      return;
    }

    const visibleCells = cells.filter((c) => c.totalScore >= minScoreFilter);
    const activeIds = new Set(visibleCells.map((c) => c.id));
    const hasRaster = Boolean((layers.satelliteChl && chlOverlay) || (layers.satelliteSst && sstOverlay));

    // Remove rectangles no longer visible
    rectMap.forEach((rect, id) => {
      if (!activeIds.has(id)) {
        group.removeLayer(rect);
        rectMap.delete(id);
      }
    });

    visibleCells.forEach((cell) => {
      const isSelected = cell.id === selectedCellId;
      const style = getDisplayStyleForCell(cell.totalScore, legend, hasRaster);
      const pad = cell.halfStep * 0.96;

      const sstStr = cell.sst !== null ? `${cell.sst.toFixed(1)} °C` : '—';
      const chlStr = cell.chlorophyll !== null ? `${cell.chlorophyll.toFixed(2)} mg/m³` : 'Chưa kích hoạt';
      const waveStr = cell.waveHeight !== null ? `${cell.waveHeight.toFixed(1)} m` : '—';
      const tooltipHtml = `<div style="font-family:'Be Vietnam Pro',sans-serif;font-size:12px;line-height:1.45;">
        <div style="font-weight:700;color:#0f172a;">Điểm PFZ thật: ${cell.totalScore}/100 · ${getScoreLabel(cell.totalScore)}</div>
        <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#334155;margin-top:2px;">
          ${cell.lat.toFixed(2)}°N, ${cell.lon.toFixed(2)}°E
        </div>
        <div style="font-size:11px;color:#475569;margin-top:4px;">
          SST: ${sstStr} (${cell.sstSource === 'satellite' ? 'vệ tinh' : 'mô hình'})<br/>
          Chl-a: ${chlStr} · Sóng: ${waveStr}
        </div>
      </div>`;

      const rectOptions: L.PolylineOptions = {
        color: isSelected ? '#0f172a' : '#ffffff',
        weight: isSelected ? 2.5 : 0.8,
        fillColor: style.color,
        fillOpacity: style.fillOpacity,
      };

      const existing = rectMap.get(cell.id);
      if (existing) {
        existing.setStyle(rectOptions);
        existing.setTooltipContent(tooltipHtml);
        existing.off('click');
        existing.on('click', () => onSelectCell(cell));
      } else {
        const rect = L.rectangle(
          [
            [cell.lat - pad, cell.lon - pad],
            [cell.lat + pad, cell.lon + pad],
          ],
          rectOptions,
        );
        rect.bindTooltip(tooltipHtml, {sticky: true, direction: 'top', className: 'pfz-tooltip'});
        rect.on('click', () => onSelectCell(cell));
        rect.addTo(group);
        rectMap.set(cell.id, rect);
      }
    });
  }, [cells, chlOverlay, layers.pfzGrid, layers.satelliteChl, layers.satelliteSst, legend, minScoreFilter, onSelectCell, selectedCellId, sstOverlay]);

  // Keyed thermal front shared boundaries (white halo + vivid magenta dashed line) and top-left corner badges
  useEffect(() => {
    const edgeGroup = frontEdgesLayerRef.current;
    const edgeMap = frontEdgesRef.current;
    const badgeGroup = frontBadgesLayerRef.current;
    const badgeMap = frontBadgesRef.current;
    if (!edgeGroup || !badgeGroup) return;

    if (!layers.thermalFronts) {
      edgeMap.forEach(({halo, line}) => {
        edgeGroup.removeLayer(halo);
        edgeGroup.removeLayer(line);
      });
      edgeMap.clear();
      badgeMap.forEach((m) => badgeGroup.removeLayer(m));
      badgeMap.clear();
      return;
    }

    const activeEdgeIds = new Set(frontEdges.map((e) => e.id));
    edgeMap.forEach(({halo, line}, id) => {
      if (!activeEdgeIds.has(id)) {
        edgeGroup.removeLayer(halo);
        edgeGroup.removeLayer(line);
        edgeMap.delete(id);
      }
    });

    frontEdges.forEach((edge) => {
      const tooltipHtml = `<div style="font-family:'Be Vietnam Pro',sans-serif;font-size:12px;line-height:1.45;max-width:250px;">
        <div style="font-weight:700;color:#86198f;">Vùng giao tranh nước nóng – lạnh</div>
        <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#0f172a;margin-top:2px;">
          Nước ấm ${edge.warmSst.toFixed(1).replace('.', ',')} °C ↔ Nước lạnh ${edge.coldSst.toFixed(1).replace('.', ',')} °C
        </div>
        <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#334155;margin-top:2px;">
          ΔSST: ${edge.deltaSst.toFixed(2).replace('.', ',')} °C · ${edge.gradientCPer100Km.toFixed(2).replace('.', ',')} °C/100 km
        </div>
        <div style="font-size:11px;color:#475569;margin-top:4px;">
          Biên nhiệt mạnh thường tập trung phù du, cá mồi và cá săn mồi. Lưới 0,5° chỉ phản ánh front quy mô vừa.
        </div>
      </div>`;

      const coords: L.LatLngExpression[] = [edge.start, edge.end];
      const existing = edgeMap.get(edge.id);
      if (existing) {
        existing.halo.setLatLngs(coords);
        existing.line.setLatLngs(coords);
        existing.line.setTooltipContent(tooltipHtml);
      } else {
        const halo = L.polyline(coords, {
          color: '#ffffff',
          weight: 6.5,
          opacity: 0.92,
          lineCap: 'round',
          interactive: false,
          pane: 'thermalFrontsPane',
        }).addTo(edgeGroup);

        const line = L.polyline(coords, {
          color: '#d946ef',
          weight: 3,
          opacity: 0.98,
          dashArray: '7 5',
          lineCap: 'round',
          pane: 'thermalFrontsPane',
        })
          .bindTooltip(tooltipHtml, {sticky: true, direction: 'top', className: 'pfz-tooltip'})
          .addTo(edgeGroup);

        edgeMap.set(edge.id, {halo, line});
      }
    });

    // Top-left corner "≈" indicator badge inside thermal-front cells
    const frontCells = cells.filter((c) => c.isThermalFront && c.totalScore >= minScoreFilter);
    const activeBadgeIds = new Set(frontCells.map((c) => c.id));
    badgeMap.forEach((m, id) => {
      if (!activeBadgeIds.has(id)) {
        badgeGroup.removeLayer(m);
        badgeMap.delete(id);
      }
    });

    frontCells.forEach((cell) => {
      const pos: L.LatLngExpression = [
        cell.lat + cell.halfStep * 0.62,
        cell.lon - cell.halfStep * 0.62,
      ];
      const tooltipHtml = `<div style="font-family:'Be Vietnam Pro',sans-serif;font-size:12px;line-height:1.45;">
        <div style="font-weight:700;color:#86198f;">Ô có front nhiệt rõ rệt</div>
        <div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:#334155;">
          Gradient: ${cell.frontGradient.toFixed(2).replace('.', ',')} °C/100 km (ngưỡng ≥ 1,42)
        </div>
      </div>`;

      const existing = badgeMap.get(cell.id);
      if (existing) {
        existing.setLatLng(pos);
        existing.setTooltipContent(tooltipHtml);
        existing.off('click');
        existing.on('click', () => onSelectCell(cell));
      } else {
        const marker = L.marker(pos, {
          pane: 'thermalFrontsPane',
          icon: L.divIcon({
            className: 'pfz-front-badge-icon',
            html: '<span class="pfz-front-badge" title="Front nhiệt">≈</span>',
            iconSize: [17, 17],
            iconAnchor: [8.5, 8.5],
          }),
        });
        marker.bindTooltip(tooltipHtml, {direction: 'top', className: 'pfz-tooltip'});
        marker.on('click', () => onSelectCell(cell));
        marker.addTo(badgeGroup);
        badgeMap.set(cell.id, marker);
      }
    });
  }, [cells, frontEdges, layers.thermalFronts, minScoreFilter, onSelectCell]);

  // Keyed top-right "!" hazard badges for dangerous/caution sea states
  useEffect(() => {
    const group = hazardLayerRef.current;
    const markerMap = hazardMarkersRef.current;
    if (!group) return;

    if (!layers.hazardWarnings) {
      markerMap.forEach((m) => group.removeLayer(m));
      markerMap.clear();
      return;
    }

    const hazardCells = cells.filter(
      (c) => c.hazardLevel !== 'safe' && c.totalScore >= minScoreFilter,
    );
    const activeIds = new Set(hazardCells.map((c) => c.id));
    markerMap.forEach((m, id) => {
      if (!activeIds.has(id)) {
        group.removeLayer(m);
        markerMap.delete(id);
      }
    });

    hazardCells.forEach((cell) => {
      const isDanger = cell.hazardLevel === 'danger';
      const pos: L.LatLngExpression = [
        cell.lat + cell.halfStep * 0.62,
        cell.lon + cell.halfStep * 0.62,
      ];
      const title = isDanger ? 'Cảnh báo nguy hiểm' : 'Cần lưu ý điều kiện biển';
      const titleColor = isDanger ? '#b91c1c' : '#b45309';
      const reasonsStr = cell.hazardReasons.join(' · ');
      const tooltipHtml = `<div style="font-family:'Be Vietnam Pro',sans-serif;font-size:12px;line-height:1.45;max-width:240px;">
        <div style="font-weight:700;color:${titleColor};">${title}</div>
        <div style="color:#0f172a;margin-top:2px;">${reasonsStr}</div>
        <div style="font-size:10px;color:#64748b;margin-top:3px;">
          Dữ liệu mô hình Open-Meteo (0,5°), chỉ mang tính tham khảo.
        </div>
      </div>`;

      const size = isDanger ? 21 : 17;
      const icon = L.divIcon({
        className: 'pfz-hazard-icon',
        html: `<span class="pfz-hazard-badge ${isDanger ? 'pfz-hazard-danger' : 'pfz-hazard-caution'}">!</span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const existing = markerMap.get(cell.id);
      if (existing) {
        existing.setLatLng(pos);
        existing.setIcon(icon);
        existing.setTooltipContent(tooltipHtml);
        existing.off('click');
        existing.on('click', () => onSelectCell(cell));
      } else {
        const marker = L.marker(pos, {icon, pane: 'hazardPane'});
        marker.bindTooltip(tooltipHtml, {direction: 'top', className: 'pfz-tooltip'});
        marker.on('click', () => onSelectCell(cell));
        marker.addTo(group);
        markerMap.set(cell.id, marker);
      }
    });
  }, [cells, layers.hazardWarnings, minScoreFilter, onSelectCell]);

  // Ocean current vectors
  useEffect(() => {
    const group = currentLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.currents) return;

    cells.forEach((cell) => {
      if (cell.currentVelocity === null || cell.currentDirection === null) return;
      const rotation = cell.currentDirection;
      const len = Math.min(26, Math.max(12, Math.round(cell.currentVelocity * 28)));
      const icon = L.divIcon({
        className: 'pfz-current-icon',
        html: `<div style="transform:rotate(${rotation}deg);width:${len}px;height:${len}px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
          <svg width="${len}" height="${len}" viewBox="0 0 24 24" fill="none">
            <path d="M12 20V5M12 5L7 10M12 5L17 10" stroke="#0c4a6e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.88"/>
          </svg>
        </div>`,
        iconSize: [len, len],
        iconAnchor: [len / 2, len / 2],
      });

      L.marker([cell.lat, cell.lon], {icon, interactive: false}).addTo(group);
    });
  }, [cells, layers.currents]);

  // OBIS biodiversity occurrences
  useEffect(() => {
    const group = obisLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.obis) return;

    obisRecords.forEach((rec) => {
      L.circleMarker([rec.lat, rec.lon], {
        radius: 4.5,
        color: '#065f46',
        weight: 1.2,
        fillColor: '#10b981',
        fillOpacity: 0.85,
      })
        .bindTooltip(
          `<div style="font-size:12px;">
            <div style="font-weight:600;font-style:italic;">${rec.scientificName}</div>
            <div style="font-size:11px;color:#475569;">${rec.family ?? 'Cá biển'} · OBIS${rec.eventDate ? ` · ${rec.eventDate.slice(0, 10)}` : ''}</div>
          </div>`,
          {direction: 'top'},
        )
        .addTo(group);
    });
  }, [layers.obis, obisRecords]);

  // Logbook points
  useEffect(() => {
    const group = logbookLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!layers.logbook) return;

    logbookEntries.forEach((entry) => {
      L.circleMarker([entry.lat, entry.lon], {
        radius: 5.5,
        color: '#7c2d12',
        weight: 1.8,
        fillColor: '#fbbf24',
        fillOpacity: 0.95,
      })
        .bindTooltip(
          `<div style="font-size:12px;">
            <div style="font-weight:600;">Nhật ký: ${entry.species}</div>
            <div style="font-size:11px;color:#475569;">${entry.date} · ${entry.catchKg !== null ? `${entry.catchKg} kg` : 'Chưa rõ SL'}</div>
          </div>`,
          {direction: 'top'},
        )
        .addTo(group);
    });
  }, [layers.logbook, logbookEntries]);

  return <div ref={containerRef} className="h-full w-full" aria-label="Bản đồ vùng ngư trường tiềm năng Nam Trung Bộ – Vũng Tàu" />;
}

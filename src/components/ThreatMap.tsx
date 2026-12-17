import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Plus, Minus, Compass, LocateFixed, Layers, AlertTriangle, X, Zap } from 'lucide-react';
import { TargetPoint, RelevanceLevel } from '../types/targets';
import {
  UKRAINE_BORDER_GEOJSON,
  UKRAINE_OBLAST_LINES_GEOJSON,
  UKRAINE_CITIES,
} from '../data/ukraineGeo';
import {
  POWER_GRID_NODES,
  POWER_TRANSMISSION_LINES,
  PowerLineStatus,
} from '../data/powerGrid';

export type MapLayerMode = 'planned' | 'mru' | 'both';

interface ThreatMapProps {
  targets: TargetPoint[];
  allTargetsCount: number;
  layerMode: MapLayerMode;
  selectedTargetId: string | null;
  onSelectTarget: (target: TargetPoint) => void;
  showBorders: boolean;
  showLabels: boolean;
  showPowerGrid: boolean;
  onToggleBorders: () => void;
  onToggleLabels: () => void;
  onTogglePowerGrid: () => void;
  lang: 'uk' | 'ru';
  onFilterCriticalMru: () => void;
}

const UKRAINE_CENTER: [number, number] = [48.65, 31.4];
const UKRAINE_DEFAULT_ZOOM = 6;

function getRelevanceColor(relevance: RelevanceLevel): string {
  switch (relevance) {
    case 'critical':
      return '#dc2626';
    case 'high':
      return '#d97706';
    case 'medium':
      return '#0284c7';
    case 'outdated':
      return '#64748b';
  }
}

function getRelevanceLabel(relevance: RelevanceLevel, lang: 'uk' | 'ru'): string {
  if (lang === 'ru') {
    switch (relevance) {
      case 'critical':
        return 'Критическая';
      case 'high':
        return 'Высокая';
      case 'medium':
        return 'Средняя';
      case 'outdated':
        return 'Устаревшая';
    }
  }
  switch (relevance) {
    case 'critical':
      return 'Критична';
    case 'high':
      return 'Висока';
    case 'medium':
      return 'Середня';
    case 'outdated':
      return 'Застаріла';
  }
}

function getPowerLineMeta(status: PowerLineStatus, lang: 'uk' | 'ru') {
  if (status === 'damaged') {
    return {
      color: '#dc2626',
      label: lang === 'ru' ? 'Поражена / повреждена' : 'Поражена / пошкоджена',
      dashArray: '8, 5',
    };
  }
  if (status === 'restricted') {
    return {
      color: '#d97706',
      label: lang === 'ru' ? 'Ограничена / в ремонте' : 'Обмежена / на ремонті',
      dashArray: '4, 6',
    };
  }
  return {
    color: '#0d9488',
    label: lang === 'ru' ? 'В работе' : 'У роботі',
    dashArray: undefined,
  };
}

export const ThreatMap: React.FC<ThreatMapProps> = ({
  targets,
  layerMode,
  selectedTargetId,
  onSelectTarget,
  showBorders,
  showLabels,
  showPowerGrid,
  onToggleBorders,
  onToggleLabels,
  onTogglePowerGrid,
  lang,
  onFilterCriticalMru,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const bordersLayerRef = useRef<L.LayerGroup | null>(null);
  const powerGridLayerRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const heatCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [adm0Geo, setAdm0Geo] = useState<GeoJSON.GeoJsonObject>(UKRAINE_BORDER_GEOJSON);
  const [adm1Geo, setAdm1Geo] = useState<GeoJSON.GeoJsonObject>(UKRAINE_OBLAST_LINES_GEOJSON);

  const criticalActiveTargets = targets.filter((t) => t.relevance === 'critical');

  // Load high-precision OpenStreetMap / geoBoundaries Ukraine ADM0 & ADM1 GeoJSON
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/data/ukraine-adm0.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/data/ukraine-adm1.geojson').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([g0, g1]) => {
        if (!active) return;
        if (g0) setAdm0Geo(g0);
        if (g1) setAdm1Geo(g1);
      })
      .catch(() => {
        // Fallback already set
      });
    return () => {
      active = false;
    };
  }, []);

  // Initialize Leaflet Map once (100% resilient to React 19 StrictMode and flex layout)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Reset stale Leaflet container state if remounted under StrictMode
    const leafletEl = el as HTMLDivElement & { _leaflet_id?: number };
    if (leafletEl._leaflet_id) {
      delete leafletEl._leaflet_id;
    }
    el.innerHTML = '';

    const map = L.map(el, {
      center: UKRAINE_CENTER,
      zoom: UKRAINE_DEFAULT_ZOOM,
      minZoom: 5,
      maxZoom: 13,
      zoomControl: false,
      attributionControl: true,
    });

    // Primary OpenStreetMap basemap (styled white/light via CSS tile-pane filter) with CartoDB Light fallback
    let fallbackActive = false;
    let errorCount = 0;
    const primaryTiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }
    ).addTo(map);

    primaryTiles.on('tileerror', () => {
      errorCount += 1;
      if (!fallbackActive && errorCount >= 4) {
        fallbackActive = true;
        map.removeLayer(primaryTiles);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          subdomains: 'abcd',
          maxZoom: 19,
        }).addTo(map);
      }
    });

    const powerGridPane = map.createPane('powerGridPane');
    powerGridPane.style.zIndex = '425';

    const bordersGroup = L.layerGroup().addTo(map);
    const powerGridGroup = L.layerGroup().addTo(map);
    const labelsGroup = L.layerGroup().addTo(map);
    const markersGroup = L.layerGroup().addTo(map);

    bordersLayerRef.current = bordersGroup;
    powerGridLayerRef.current = powerGridGroup;
    labelsLayerRef.current = labelsGroup;
    markersLayerRef.current = markersGroup;
    mapRef.current = map;

    // Custom thermal heatmap canvas overlaid cleanly above tiles/borders and below markers
    const canvas = document.createElement('canvas');
    canvas.style.position = 'absolute';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '410';
    el.appendChild(canvas);
    heatCanvasRef.current = canvas;

    // Ensure Leaflet measures exact container size on mount & resize
    const resizeObserver = new ResizeObserver(() => {
      if (mapRef.current) {
        mapRef.current.invalidateSize({ animate: false });
      }
    });
    resizeObserver.observe(el);

    const rafId = requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
      setMapReady(true);
    });
    const timerId = setTimeout(() => {
      if (mapRef.current) {
        mapRef.current.invalidateSize({ animate: false });
      }
    }, 200);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      setMapReady(false);
      canvas.remove();
      map.remove();
      mapRef.current = null;
      bordersLayerRef.current = null;
      powerGridLayerRef.current = null;
      labelsLayerRef.current = null;
      markersLayerRef.current = null;
      heatCanvasRef.current = null;
    };
  }, []);

  // Render accurate Ukraine national & oblast boundaries
  useEffect(() => {
    const group = bordersLayerRef.current;
    if (!group || !mapReady) return;
    group.clearLayers();

    if (!showBorders) return;

    L.geoJSON(adm1Geo, {
      style: {
        color: '#2563eb',
        weight: 1.15,
        opacity: 0.48,
        fillColor: '#eff6ff',
        fillOpacity: 0.16,
      },
      interactive: false,
    }).addTo(group);

    L.geoJSON(adm0Geo, {
      style: {
        color: '#1d4ed8',
        weight: 2.6,
        opacity: 0.92,
        fill: false,
      },
      interactive: false,
    }).addTo(group);
  }, [showBorders, adm0Geo, adm1Geo, mapReady]);

  // Render major city labels (lightweight HTML divIcon, zero tooltip glitches)
  useEffect(() => {
    const group = labelsLayerRef.current;
    if (!group || !mapReady) return;
    group.clearLayers();

    if (!showLabels) return;

    for (const city of UKRAINE_CITIES) {
      const name = lang === 'ru' ? city.nameRu : city.nameUk;
      const labelIcon = L.divIcon({
        className: '',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        html: `<div style="display:inline-flex;align-items:center;gap:4px;transform:translate(-3px,-50%);pointer-events:none;white-space:nowrap;">
          <span style="width:${city.isCapital ? 6 : 4}px;height:${city.isCapital ? 6 : 4}px;border-radius:9999px;background:#1e293b;display:inline-block;flex-shrink:0;"></span>
          <span style="font-size:${city.isCapital ? 12 : 11}px;font-weight:${city.isCapital ? 700 : 600};color:#1e293b;text-shadow:0 1px 2px rgba(255,255,255,0.96),0 0 5px rgba(255,255,255,0.96);">${name}</span>
        </div>`,
      });
      L.marker([city.lat, city.lng], { icon: labelIcon, interactive: false }).addTo(group);
    }
  }, [showLabels, lang, mapReady]);

  // Render Power Transmission Lines (750 kV & 330 kV) indicating damaged/restricted/operational corridors
  useEffect(() => {
    const group = powerGridLayerRef.current;
    if (!group || !mapReady) return;
    group.clearLayers();

    if (!showPowerGrid) return;

    for (const line of POWER_TRANSMISSION_LINES) {
      const meta = getPowerLineMeta(line.status, lang);
      const is750 = line.voltage === '750 кВ';
      const weight = is750 ? (line.status === 'damaged' ? 3.8 : 3.1) : line.status === 'damaged' ? 2.8 : 2.1;

      const polyline = L.polyline(line.coordinates, {
        pane: 'powerGridPane',
        color: meta.color,
        weight,
        opacity: line.status === 'damaged' ? 0.92 : 0.78,
        dashArray: meta.dashArray,
      });

      const lineTooltip = `<div style="min-width:210px;max-width:280px;">
        <div style="font-size:11px;font-weight:700;color:${meta.color};margin-bottom:2px;">⚡ ${line.voltage} · ${meta.label}</div>
        <div style="font-size:12px;font-weight:600;color:#f8fafc;line-height:1.35;">${lang === 'ru' ? line.nameRu : line.nameUk}</div>
        <div style="font-size:11px;color:#cbd5e1;margin-top:4px;line-height:1.35;">${lang === 'ru' ? line.statusNoteRu : line.statusNoteUk}</div>
      </div>`;

      polyline.bindTooltip(lineTooltip, {
        className: 'target-tooltip',
        sticky: true,
      });
      polyline.addTo(group);

      // Explicit damage marker on the middle segment for damaged power lines
      if (line.status === 'damaged' && line.coordinates.length >= 2) {
        const midIdx = Math.floor(line.coordinates.length / 2);
        const p1 = line.coordinates[midIdx - 1];
        const p2 = line.coordinates[midIdx];
        const midLat = (p1[0] + p2[0]) / 2;
        const midLng = (p1[1] + p2[1]) / 2;

        const dmgBadge = L.divIcon({
          className: '',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
          html: `<div style="width:16px;height:16px;border-radius:4px;background:#dc2626;color:#ffffff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;border:1.5px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.45);">×</div>`,
        });
        const dmgMarker = L.marker([midLat, midLng], {
          icon: dmgBadge,
          pane: 'powerGridPane',
        });
        dmgMarker.bindTooltip(lineTooltip, {
          className: 'target-tooltip',
          direction: 'top',
          offset: [0, -8],
        });
        dmgMarker.addTo(group);
      }
    }

    for (const node of POWER_GRID_NODES) {
      const meta = getPowerLineMeta(node.status, lang);
      const size = node.voltage === '750 кВ' ? 10 : 7;
      const nodeIcon = L.divIcon({
        className: '',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;background:${meta.color};border:1.5px solid #ffffff;transform:rotate(45deg);box-shadow:0 1px 4px rgba(15,23,42,0.4);"></div>`,
      });
      const nodeMarker = L.marker([node.lat, node.lng], {
        icon: nodeIcon,
        pane: 'powerGridPane',
      });
      nodeMarker.bindTooltip(
        `<div style="min-width:170px;">
          <div style="font-size:11px;font-weight:700;color:${meta.color};">${node.voltage} · ${meta.label}</div>
          <div style="font-size:12px;font-weight:600;color:#f8fafc;margin-top:2px;">${lang === 'ru' ? node.nameRu : node.nameUk}</div>
        </div>`,
        {
          className: 'target-tooltip',
          direction: 'top',
          offset: [0, -6],
        }
      );
      nodeMarker.addTo(group);
    }
  }, [showPowerGrid, lang, mapReady]);

  // Render Heatmap Canvas ("Планові цілі") + Discrete Tactical Markers ("Цілі на МРУ")
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    const canvas = heatCanvasRef.current;
    if (!map || !markersGroup || !canvas || !mapReady) return;

    const showHeatmap = layerMode === 'planned' || layerMode === 'both';
    const showDiscreteMarkers = layerMode === 'mru' || layerMode === 'both';

    const drawHeatmap = () => {
      const size = map.getSize();
      if (!size || size.x <= 4 || size.y <= 4) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(size.x * dpr);
      canvas.height = Math.round(size.y * dpr);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);

      if (!showHeatmap || targets.length === 0) return;

      const zoom = map.getZoom();
      const zoomScale = Math.max(0.65, Math.min(1.9, (zoom - 4) * 0.34));

      const intensityCanvas = document.createElement('canvas');
      intensityCanvas.width = size.x;
      intensityCanvas.height = size.y;
      const ictx = intensityCanvas.getContext('2d');
      if (!ictx) return;

      for (const t of targets) {
        const pt = map.latLngToContainerPoint([t.lat, t.lng]);
        if (pt.x < -120 || pt.y < -120 || pt.x > size.x + 120 || pt.y > size.y + 120) {
          continue;
        }

        const weight =
          t.relevance === 'critical'
            ? 0.92
            : t.relevance === 'high'
              ? 0.68
              : t.relevance === 'medium'
                ? 0.44
                : 0.24;

        const baseRadius =
          (t.relevance === 'critical' ? 36 : t.relevance === 'high' ? 29 : 23) * zoomScale;

        const grad = ictx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, baseRadius);
        grad.addColorStop(0, `rgba(255, 255, 255, ${weight})`);
        grad.addColorStop(0.45, `rgba(255, 255, 255, ${weight * 0.52})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        ictx.globalCompositeOperation = 'lighter';
        ictx.fillStyle = grad;
        ictx.beginPath();
        ictx.arc(pt.x, pt.y, baseRadius, 0, Math.PI * 2);
        ictx.fill();
      }

      try {
        const imgData = ictx.getImageData(0, 0, size.x, size.y);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
          const v = Math.min(255, data[i]);
          if (v < 12) {
            data[i + 3] = 0;
            continue;
          }

          const norm = v / 255;
          let r = 0;
          let g = 0;
          let b = 0;
          let a = 0;

          if (norm < 0.28) {
            const k = norm / 0.28;
            r = Math.round(14 + k * 10);
            g = Math.round(145 + k * 35);
            b = Math.round(210 - k * 25);
            a = Math.round(k * 145);
          } else if (norm < 0.55) {
            const k = (norm - 0.28) / 0.27;
            r = Math.round(24 + k * 220);
            g = Math.round(180 - k * 35);
            b = Math.round(185 - k * 170);
            a = Math.round(145 + k * 55);
          } else if (norm < 0.8) {
            const k = (norm - 0.55) / 0.25;
            r = Math.round(244 - k * 14);
            g = Math.round(145 - k * 105);
            b = Math.round(15 + k * 15);
            a = Math.round(200 + k * 30);
          } else {
            const k = (norm - 0.8) / 0.2;
            r = Math.round(225 - k * 25);
            g = Math.round(38 - k * 18);
            b = Math.round(30 - k * 10);
            a = 235;
          }

          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = a;
        }

        ictx.putImageData(imgData, 0, 0);
        ctx.drawImage(intensityCanvas, 0, 0, size.x, size.y);
      } catch {
        // Ignore transient zero-dimension frame during resize
      }
    };

    drawHeatmap();

    const handleRedraw = () => drawHeatmap();
    map.on('move', handleRedraw);
    map.on('moveend', handleRedraw);
    map.on('zoom', handleRedraw);
    map.on('zoomend', handleRedraw);
    map.on('resize', handleRedraw);

    markersGroup.clearLayers();

    for (const target of targets) {
      const color = getRelevanceColor(target.relevance);
      const isSelected = target.id === selectedTargetId;
      const isOutdated = target.relevance === 'outdated';
      const hasOverflight = Boolean(target.shahedOverflight);
      const isJetShahed = Boolean(target.jetShahed);

      const overflightLabel = isJetShahed
        ? lang === 'ru'
          ? 'Фиксировался пролёт реактивных «Шахедов»'
          : 'Фіксувався проліт реактивних «Шахедів»'
        : lang === 'ru'
          ? 'Фиксировался пролёт БпЛА «Шахед»'
          : 'Фіксувався проліт БпЛА «Шахед»';

      const overflightTooltipBlock = hasOverflight
        ? `<div style="margin-top:5px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.12);font-size:11px;color:#fca5a5;font-weight:600;">! ${overflightLabel}</div>${
            target.overflightNote
              ? `<div style="font-size:10px;color:#cbd5e1;margin-top:2px;line-height:1.3;">${target.overflightNote}</div>`
              : ''
          }`
        : '';

      const tooltipHtml = `<div style="min-width:195px;max-width:265px;">
        <div style="font-size:11px;color:${color};font-weight:600;margin-bottom:2px;">${getRelevanceLabel(target.relevance, lang)} · ${target.relevanceScore}/100</div>
        <div style="font-size:12px;font-weight:600;color:#f8fafc;line-height:1.35;">${target.title}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:3px;">${target.settlement}, ${target.region}</div>
        ${overflightTooltipBlock}
      </div>`;

      const exclamationBadgeHtml = hasOverflight
        ? `<span style="
            position:absolute;
            bottom:100%;
            left:50%;
            transform:translate(-50%, -3px);
            min-width:15px;
            height:15px;
            padding:0 3px;
            border-radius:9999px;
            background:${isJetShahed ? '#991b1b' : '#dc2626'};
            color:#ffffff;
            font-size:10px;
            font-weight:800;
            line-height:12px;
            display:inline-flex;
            align-items:center;
            justify-content:center;
            border:1.5px solid #ffffff;
            box-shadow:${
              isJetShahed
                ? '0 0 0 1.5px #dc2626, 0 2px 6px rgba(15,23,42,0.45)'
                : '0 2px 5px rgba(15,23,42,0.42)'
            };
            pointer-events:none;
            z-index:10;
          ">!</span>`
        : '';

      if (showDiscreteMarkers) {
        const sizePx = isSelected ? 28 : target.relevance === 'critical' ? 22 : 18;
        const ringHtml = `
          <div style="
            width:${sizePx}px;
            height:${sizePx}px;
            display:flex;
            align-items:center;
            justify-content:center;
            position:relative;
          ">
            ${exclamationBadgeHtml}
            <span style="
              position:absolute;
              inset:0;
              border-radius:9999px;
              border:${isSelected ? '2.5px solid #0f172a' : isOutdated ? `1.5px dashed ${color}` : `2px solid ${color}`};
              background:${isOutdated ? 'rgba(241,245,249,0.85)' : 'rgba(255,255,255,0.88)'};
              box-shadow:0 2px 8px rgba(15,23,42,0.35);
            "></span>
            <span style="
              position:relative;
              width:${target.relevance === 'critical' ? 8 : 6}px;
              height:${target.relevance === 'critical' ? 8 : 6}px;
              border-radius:9999px;
              background:${color};
            "></span>
          </div>
        `;

        const icon = L.divIcon({
          html: ringHtml,
          className: '',
          iconSize: [sizePx, sizePx],
          iconAnchor: [sizePx / 2, sizePx / 2],
        });

        const marker = L.marker([target.lat, target.lng], { icon });
        marker.bindTooltip(tooltipHtml, {
          className: 'target-tooltip',
          direction: 'top',
          offset: [0, hasOverflight ? -22 : -10],
        });
        marker.on('click', () => onSelectTarget(target));
        marker.addTo(markersGroup);
      } else {
        const dotPx = isSelected ? 14 : 10;
        const dotIcon = L.divIcon({
          html: `<div style="position:relative;width:${dotPx}px;height:${dotPx}px;">
            ${exclamationBadgeHtml}
            <div style="width:${dotPx}px;height:${dotPx}px;border-radius:9999px;background:${color};border:${isSelected ? '2px solid #0f172a' : '1.5px solid rgba(255,255,255,0.92)'};box-shadow:0 1px 4px rgba(0,0,0,0.4);"></div>
          </div>`,
          className: '',
          iconSize: [dotPx, dotPx],
          iconAnchor: [dotPx / 2, dotPx / 2],
        });

        const marker = L.marker([target.lat, target.lng], { icon: dotIcon });
        marker.bindTooltip(tooltipHtml, {
          className: 'target-tooltip',
          direction: 'top',
          offset: [0, hasOverflight ? -18 : -6],
        });
        marker.on('click', () => onSelectTarget(target));
        marker.addTo(markersGroup);
      }
    }

    return () => {
      map.off('move', handleRedraw);
      map.off('moveend', handleRedraw);
      map.off('zoom', handleRedraw);
      map.off('zoomend', handleRedraw);
      map.off('resize', handleRedraw);
    };
  }, [targets, layerMode, selectedTargetId, lang, onSelectTarget, mapReady]);

  // Smooth pan to selected target if off-center
  useEffect(() => {
    if (!selectedTargetId || !mapRef.current) return;
    const found = targets.find((t) => t.id === selectedTargetId);
    if (found) {
      mapRef.current.panTo([found.lat, found.lng], { animate: true, duration: 0.45 });
    }
  }, [selectedTargetId, targets]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleResetView = () =>
    mapRef.current?.setView(UKRAINE_CENTER, UKRAINE_DEFAULT_ZOOM, { animate: true });

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#f8fafc]">
      <div ref={containerRef} className="!absolute inset-0 z-0" />

      {/* Right-side vertical map control stack */}
      <div className="absolute top-4 right-4 z-[450] flex flex-col bg-[#14171c]/92 border border-white/15 rounded-xl overflow-hidden shadow-2xl backdrop-blur-md">
        <button
          type="button"
          onClick={handleZoomIn}
          title={lang === 'ru' ? 'Приблизить' : 'Наблизити'}
          aria-label={lang === 'ru' ? 'Приблизить' : 'Наблизити'}
          className="w-10 h-10 flex items-center justify-center text-slate-200 hover:bg-white/10 transition-colors border-b border-white/10"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          title={lang === 'ru' ? 'Отдалить' : 'Віддалити'}
          aria-label={lang === 'ru' ? 'Отдалить' : 'Віддалити'}
          className="w-10 h-10 flex items-center justify-center text-slate-200 hover:bg-white/10 transition-colors border-b border-white/10"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          title={lang === 'ru' ? 'Сбросить вид на Украину' : 'Скинути вид на Україну'}
          aria-label={lang === 'ru' ? 'Сбросить вид на Украину' : 'Скинути вид на Україну'}
          className="w-10 h-10 flex items-center justify-center text-slate-200 hover:bg-white/10 transition-colors border-b border-white/10"
        >
          <Compass className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleBorders}
          title={lang === 'ru' ? 'Границы областей' : 'Межі областей'}
          aria-label={lang === 'ru' ? 'Границы областей' : 'Межі областей'}
          className={`w-10 h-10 flex items-center justify-center transition-colors border-b border-white/10 ${
            showBorders ? 'text-blue-400 bg-blue-500/15' : 'text-slate-400 hover:bg-white/10'
          }`}
        >
          <Layers className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleLabels}
          title={lang === 'ru' ? 'Подписи городов' : 'Підписи міст'}
          aria-label={lang === 'ru' ? 'Подписи городов' : 'Підписи міст'}
          className={`w-10 h-10 flex items-center justify-center transition-colors border-b border-white/10 ${
            showLabels ? 'text-blue-400 bg-blue-500/15' : 'text-slate-400 hover:bg-white/10'
          }`}
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onTogglePowerGrid}
          title={lang === 'ru' ? 'Линии электропередачи (ЛЭП)' : 'Лінії електропередач (ЛЕП)'}
          aria-label={lang === 'ru' ? 'Линии электропередачи (ЛЭП)' : 'Лінії електропередач (ЛЕП)'}
          className={`w-10 h-10 flex items-center justify-center transition-colors ${
            showPowerGrid ? 'text-amber-400 bg-amber-500/15' : 'text-slate-400 hover:bg-white/10'
          }`}
        >
          <Zap className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom-center threat warning banner */}
      {!bannerDismissed && criticalActiveTargets.length > 0 && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[450] max-w-[92vw] md:max-w-2xl">
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#161114]/94 border border-red-500/50 shadow-2xl backdrop-blur-md">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <button
              type="button"
              onClick={onFilterCriticalMru}
              className="text-left text-xs md:text-[13px] text-slate-100 hover:text-white transition-colors leading-snug"
            >
              {lang === 'ru' ? (
                <>
                  Высокая вероятность комбинированного удара по критическим объектам ·{' '}
                  <span className="font-mono tabular-nums text-red-300 font-medium">
                    {criticalActiveTargets.length} приор. целей
                  </span>{' '}
                  · Перейти к слою МРУ
                </>
              ) : (
                <>
                  Висока ймовірність масованого комбінованого удару по пріоритетних об’єктах ·{' '}
                  <span className="font-mono tabular-nums text-red-300 font-medium">
                    {criticalActiveTargets.length} критичних цілей
                  </span>{' '}
                  · Відкрити шар МРУ
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Закрити попередження"
              className="p-1 text-slate-400 hover:text-slate-200 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

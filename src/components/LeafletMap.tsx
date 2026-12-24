import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { MapImageOverlayItem, MapMarkerItem, MapRectangleItem } from '../types';

export type BaseMapStyle = 'osm' | 'topo' | 'satellite';

interface LeafletMapProps {
  center: [number, number];
  zoom: number;
  markers?: MapMarkerItem[];
  imageOverlays?: MapImageOverlayItem[];
  rectangles?: MapRectangleItem[];
  baseStyle?: BaseMapStyle;
  overlayTileUrl?: string | null;
  overlayOpacity?: number;
  className?: string;
  onMapClick?: (lat: number, lng: number) => void;
  focusTarget?: { lat: number; lng: number; zoom?: number; key: number } | null;
  fitBoundsTarget?: { bounds: [[number, number], [number, number]]; key: number } | null;
}

const BASE_LAYERS: Record<
  BaseMapStyle,
  { url: string; attribution: string; maxZoom: number }
> = {
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap, &copy; OpenTopoMap',
    maxZoom: 17,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri / Earthstar Geographics',
    maxZoom: 18,
  },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function LeafletMap({
  center,
  zoom,
  markers = [],
  imageOverlays = [],
  rectangles = [],
  baseStyle = 'osm',
  overlayTileUrl = null,
  overlayOpacity = 0.85,
  className = 'h-[480px] w-full rounded-xl',
  onMapClick,
  focusTarget,
  fitBoundsTarget,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const overlayLayerRef = useRef<L.TileLayer | null>(null);
  const imageOverlaysGroupRef = useRef<L.LayerGroup | null>(null);
  const rectanglesGroupRef = useRef<L.LayerGroup | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center,
      zoom,
      worldCopyJump: true,
      zoomControl: true,
    });
    const baseCfg = BASE_LAYERS[baseStyle];
    baseLayerRef.current = L.tileLayer(baseCfg.url, {
      attribution: baseCfg.attribution,
      maxZoom: baseCfg.maxZoom,
    }).addTo(map);
    imageOverlaysGroupRef.current = L.layerGroup().addTo(map);
    rectanglesGroupRef.current = L.layerGroup().addTo(map);
    markersGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(e.latlng.lat, e.latlng.lng);
      }
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      overlayLayerRef.current = null;
      imageOverlaysGroupRef.current = null;
      rectanglesGroupRef.current = null;
      markersGroupRef.current = null;
    };
  }, []);

  // Update base layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }
    const baseCfg = BASE_LAYERS[baseStyle];
    baseLayerRef.current = L.tileLayer(baseCfg.url, {
      attribution: baseCfg.attribution,
      maxZoom: baseCfg.maxZoom,
    }).addTo(map);
    baseLayerRef.current.bringToBack();
  }, [baseStyle]);

  // Update optional overlay tile layer (e.g. NASA GIBS WMTS)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }
    if (overlayTileUrl) {
      overlayLayerRef.current = L.tileLayer(overlayTileUrl, {
        opacity: overlayOpacity,
        attribution: 'NASA EOSDIS GIBS',
      }).addTo(map);
    }
  }, [overlayTileUrl]);

  useEffect(() => {
    if (overlayLayerRef.current) {
      overlayLayerRef.current.setOpacity(overlayOpacity);
    }
  }, [overlayOpacity]);

  // Update markers cleanly with HTML escaping
  useEffect(() => {
    const group = markersGroupRef.current;
    if (!group) return;
    group.clearLayers();

    for (const item of markers) {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
      const size = item.size ?? 14;
      const icon = L.divIcon({
        className: 'sitescan-marker',
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${escapeHtml(item.color)};border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(13,30,49,0.4);"></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([item.lat, item.lng], { icon });
      const href = safeHref(item.popupLink);
      const html = `
        <div style="min-width:190px;max-width:260px;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:${escapeHtml(item.color)};">
            ${escapeHtml(item.category)}
          </div>
          <div style="font-weight:700;font-size:13px;color:#142B45;margin-top:2px;">
            ${escapeHtml(item.popupTitle)}
          </div>
          ${item.popupMeta ? `<div style="font-size:11px;color:#64748B;margin-top:3px;">${escapeHtml(item.popupMeta)}</div>` : ''}
          ${item.popupBody ? `<div style="font-size:11.5px;color:#334155;margin-top:6px;">${escapeHtml(item.popupBody)}</div>` : ''}
          <div style="font-family:monospace;font-size:10.5px;color:#64748B;margin-top:6px;">
            ${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}
          </div>
          ${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:11px;font-weight:600;color:#1F4F73;text-decoration:underline;">View official source</a>` : ''}
        </div>
      `;
      marker.bindPopup(html);
      if (item.onSelect) {
        marker.on('click', item.onSelect);
      }
      marker.addTo(group);
    }
  }, [markers]);

  // Update georeferenced image overlays (e.g. Before/After satellite imagery & damage heatmap)
  useEffect(() => {
    const group = imageOverlaysGroupRef.current;
    if (!group) return;
    group.clearLayers();
    for (const ov of imageOverlays) {
      if (!ov.url) continue;
      L.imageOverlay(ov.url, ov.bounds, {
        opacity: ov.opacity,
        interactive: false,
      }).addTo(group);
    }
  }, [imageOverlays]);

  // Update clickable rectangular damage zones with HTML-escaped popups
  useEffect(() => {
    const group = rectanglesGroupRef.current;
    if (!group) return;
    group.clearLayers();
    for (const rect of rectangles) {
      const layer = L.rectangle(rect.bounds, {
        color: rect.color,
        weight: rect.weight ?? 1.5,
        fillColor: rect.color,
        fillOpacity: rect.fillOpacity,
      });
      const html = `
        <div style="min-width:190px;max-width:260px;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:${escapeHtml(rect.color)};">
            ${escapeHtml(rect.category)}
          </div>
          <div style="font-weight:700;font-size:13px;color:#142B45;margin-top:2px;">
            ${escapeHtml(rect.popupTitle)}
          </div>
          ${rect.popupMeta ? `<div style="font-size:11px;color:#64748B;margin-top:3px;">${escapeHtml(rect.popupMeta)}</div>` : ''}
          ${rect.popupBody ? `<div style="font-size:11.5px;color:#334155;margin-top:6px;">${escapeHtml(rect.popupBody)}</div>` : ''}
        </div>
      `;
      layer.bindPopup(html);
      if (rect.onSelect) {
        layer.on('click', rect.onSelect);
      }
      layer.addTo(group);
    }
  }, [rectangles]);

  // Smooth flyTo on explicit focusTarget changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom ?? 7, {
      duration: 0.8,
    });
  }, [focusTarget?.key]);

  // Fit bounds when explicitly requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitBoundsTarget) return;
    map.fitBounds(fitBoundsTarget.bounds, { padding: [24, 24], maxZoom: 15 });
  }, [fitBoundsTarget?.key]);

  return (
    <div
      ref={containerRef}
      className={className}
      role="application"
      aria-label="Interactive global map"
    />
  );
}

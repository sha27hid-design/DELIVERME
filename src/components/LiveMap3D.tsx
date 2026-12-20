"use client";

import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Box,
  Compass,
  Flame,
  Layers,
  Map as MapIcon,
  Mountain,
  Satellite,
  Search,
  Navigation,
  X,
} from "lucide-react";
import { CITY_PRESETS } from "@/lib/geo";

export interface MapCourier {
  id: string;
  name: string;
  vehicleType: string;
  vehicleNumber?: string;
  status?: string;
  rating?: number;
  lat: number | null;
  lng: number | null;
  heading?: number;
  speedKmh?: number;
  isStale?: boolean;
  isDemo?: boolean;
  activeJobs?: { trackingCode: string; status: string; estimatedMins: number }[];
}

export interface MapDelivery {
  id: string;
  trackingCode: string;
  status: string;
  priority?: string;
  parcelTitle?: string;
  pickupAddress?: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress?: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm?: number;
  estimatedMins?: number;
  routeProgress?: number;
  route?: { type: string; coordinates: [number, number][] } | null;
  isDemo?: boolean;
  courierId?: string | null;
  courierName?: string | null;
}

export interface MapZone {
  id: string;
  code: string;
  name: string;
  color: string;
  surgeMultiplier?: number;
  polygon: [number, number][][];
}

export interface MapBranch {
  id: string;
  code: string;
  name: string;
  lat: number;
  lng: number;
}

type MapTheme = "dark" | "3d" | "satellite";

const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "esri-sat": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution: "Imagery © Esri",
    },
    "esri-labels": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
    },
  },
  layers: [
    { id: "esri-sat-layer", type: "raster", source: "esri-sat", minzoom: 0, maxzoom: 19 },
    { id: "esri-labels-layer", type: "raster", source: "esri-labels", minzoom: 0, maxzoom: 19 },
  ],
};

function getStyleUrl(theme: MapTheme): string | StyleSpecification {
  if (theme === "satellite") return SATELLITE_STYLE;
  if (theme === "3d") return "https://tiles.openfreemap.org/styles/liberty";
  return "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
}

function vehicleColor(status?: string): string {
  const s = (status || "").toUpperCase();
  if (s === "BUSY" || s === "IN_TRANSIT") return "#22d3ee";
  if (s === "AVAILABLE" || s === "ONLINE") return "#10b981";
  if (s === "DELAYED") return "#ef4444";
  return "#60a5fa";
}

function routeColor(status?: string): string {
  const s = (status || "").toUpperCase();
  if (s === "DELAYED" || s === "FAILED") return "#ef4444";
  if (s === "DELIVERED") return "#10b981";
  if (s === "PENDING") return "#f59e0b";
  if (s === "PICKED_UP" || s === "ASSIGNED") return "#3b82f6";
  return "#06b6d4";
}

function vehicleSvg(type: string, color: string): string {
  if (type === "EV_VAN" || type === "CARGO_TRUCK") {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`;
  }
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="${color}" stroke="#031018" stroke-width="1.5"><polygon points="12 2 20 21 12 17 4 21 12 2"/></svg>`;
}

export interface LiveMap3DProps {
  couriers?: MapCourier[];
  deliveries?: MapDelivery[];
  zones?: MapZone[];
  branches?: MapBranch[];
  selectedDeliveryId?: string | null;
  selectedCourierId?: string | null;
  onSelectCourier?: (courier: MapCourier) => void;
  onSelectDelivery?: (delivery: MapDelivery) => void;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  customMarkers?: { lat: number; lng: number; label: string; color: string }[];
  center?: [number, number]; // [lng, lat]
  zoom?: number;
  initialPitch?: number;
  initialTheme?: MapTheme;
  height?: string;
  showControls?: boolean;
  showSearch?: boolean;
  showCitySwitcher?: boolean;
  isDemo?: boolean;
  fitBoundsToDeliveries?: boolean;
}

export default function LiveMap3D({
  couriers = [],
  deliveries = [],
  zones = [],
  branches = [],
  selectedDeliveryId = null,
  selectedCourierId = null,
  onSelectCourier,
  onSelectDelivery,
  onMapClick,
  customMarkers = [],
  center = [77.614, 12.962],
  zoom = 12.6,
  initialPitch = 48,
  initialTheme = "dark",
  height = "540px",
  showControls = true,
  showSearch = true,
  showCitySwitcher = true,
  isDemo = false,
  fitBoundsToDeliveries = false,
}: LiveMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const courierMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const staticMarkersRef = useRef<maplibregl.Marker[]>([]);
  const customMarkersRef = useRef<maplibregl.Marker[]>([]);

  const [theme, setTheme] = useState<MapTheme>(initialTheme);
  const [is3D, setIs3D] = useState(initialPitch > 10);
  const [showZones, setShowZones] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [terrainEnabled, setTerrainEnabled] = useState(false);
  const [styleReady, setStyleReady] = useState(0);
  const [mapError, setMapError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{ name: string; address: string; lat: number; lng: number }[]>([]);
  const [searching, setSearching] = useState(false);

  const onMapClickRef = useRef(onMapClick);
  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  // Initialize MapLibre GL map
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const courierMarkers = courierMarkersRef.current;

    try {
      // Explicit worker URL prevents Next.js/Turbopack 404 MIME errors for module workers
      if (typeof maplibregl.setWorkerUrl === "function") {
        maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
      }

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: getStyleUrl(theme),
        center,
        zoom,
        pitch: is3D ? initialPitch : 0,
        bearing: is3D ? -18 : 0,
        attributionControl: { compact: true },
        maxPitch: 75,
      });

      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 100, unit: "metric" }), "bottom-left");

      map.on("load", () => {
        setStyleReady((n) => n + 1);
      });

      map.on("style.load", () => {
        // Inject 3D extruded buildings when supported by vector source (OpenFreeMap / Carto)
        const style = map.getStyle();
        const layers = style?.layers || [];
        const hasOpenMapTiles = Boolean(style?.sources?.["openmaptiles"]);
        const hasCarto = Boolean(style?.sources?.["carto"]);
        const buildingSource = hasOpenMapTiles ? "openmaptiles" : hasCarto ? "carto" : null;

        if (buildingSource && !map.getLayer("deliverme-3d-buildings")) {
          const labelLayerId = layers.find(
            (l) => l.type === "symbol" && (l.layout as Record<string, unknown> | undefined)?.["text-field"]
          )?.id;

          try {
            map.addLayer(
              {
                id: "deliverme-3d-buildings",
                source: buildingSource,
                "source-layer": "building",
                type: "fill-extrusion",
                minzoom: 12.2,
                paint: {
                  "fill-extrusion-color": theme === "dark" ? "#152238" : "#0e1a2b",
                  "fill-extrusion-height": [
                    "coalesce",
                    ["get", "render_height"],
                    ["get", "height"],
                    18,
                  ],
                  "fill-extrusion-base": [
                    "coalesce",
                    ["get", "render_min_height"],
                    ["get", "min_height"],
                    0,
                  ],
                  "fill-extrusion-opacity": theme === "dark" ? 0.78 : 0.65,
                },
              },
              labelLayerId
            );
          } catch {
            // Gracefully ignore if vector style omits building source-layer
          }
        }
        setStyleReady((n) => n + 1);
      });

      map.on("click", (e) => {
        if (onMapClickRef.current) {
          onMapClickRef.current({ lat: Number(e.lngLat.lat.toFixed(6)), lng: Number(e.lngLat.lng.toFixed(6)) });
        }
      });

      map.on("error", () => {
        // Only surface message if tiles fail entirely; ignore occasional optional glyph/tile misses
      });

      mapRef.current = map;

      return () => {
        courierMarkers.forEach((m) => m.remove());
        courierMarkers.clear();
        staticMarkersRef.current.forEach((m) => m.remove());
        customMarkersRef.current.forEach((m) => m.remove());
        map.remove();
        mapRef.current = null;
      };
    } catch {
      queueMicrotask(() =>
        setMapError("WebGL could not initialize in this browser. Check hardware acceleration.")
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch map style
  const initialMountRef = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    map.setStyle(getStyleUrl(theme));
  }, [theme]);

  // Smooth 2D / 3D pitch toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      pitch: is3D ? 56 : 0,
      bearing: is3D ? -18 : 0,
      duration: 750,
    });
  }, [is3D]);

  // 3D Terrain DEM toggle (AWS Terrarium)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    try {
      if (terrainEnabled) {
        if (!map.getSource("deliverme-terrain")) {
          map.addSource("deliverme-terrain", {
            type: "raster-dem",
            tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
            tileSize: 256,
            encoding: "terrarium",
            maxzoom: 14,
          });
        }
        map.setTerrain({ source: "deliverme-terrain", exaggeration: 1.8 });
        map.easeTo({ pitch: 58, duration: 600 });
      } else {
        map.setTerrain(null);
      }
    } catch {
      // Safe no-op if terrain unsupported
    }
  }, [terrainEnabled, styleReady]);

  // Sync Delivery Zones GeoJSON Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getStyle()) return;

    const geojson = {
      type: "FeatureCollection" as const,
      features: zones
        .filter((z) => Array.isArray(z.polygon) && z.polygon.length > 0)
        .map((z) => ({
          type: "Feature" as const,
          properties: { name: z.name, code: z.code, color: z.color || "#06b6d4" },
          geometry: { type: "Polygon" as const, coordinates: z.polygon },
        })),
    };

    try {
      const existingSrc = map.getSource("deliverme-zones") as maplibregl.GeoJSONSource | undefined;
      if (existingSrc) {
        existingSrc.setData(geojson);
      } else {
        map.addSource("deliverme-zones", { type: "geojson", data: geojson });
        map.addLayer({
          id: "deliverme-zones-fill",
          type: "fill",
          source: "deliverme-zones",
          paint: {
            "fill-color": ["get", "color"],
            "fill-opacity": 0.08,
          },
        });
        map.addLayer({
          id: "deliverme-zones-line",
          type: "line",
          source: "deliverme-zones",
          paint: {
            "line-color": ["get", "color"],
            "line-width": 1.6,
            "line-dasharray": [4, 3],
            "line-opacity": 0.65,
          },
        });
      }

      const vis = showZones ? "visible" : "none";
      if (map.getLayer("deliverme-zones-fill")) map.setLayoutProperty("deliverme-zones-fill", "visibility", vis);
      if (map.getLayer("deliverme-zones-line")) map.setLayoutProperty("deliverme-zones-line", "visibility", vis);
    } catch {
      // Wait for next style.load tick
    }
  }, [zones, showZones, styleReady]);

  // Sync Fleet Density Heatmap Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getStyle()) return;

    const heatData = {
      type: "FeatureCollection" as const,
      features: [
        ...couriers.filter((c) => c.lat != null && c.lng != null).map((c) => ({
          type: "Feature" as const,
          properties: { weight: c.status === "BUSY" ? 1.0 : 0.6 },
          geometry: { type: "Point" as const, coordinates: [c.lng!, c.lat!] },
        })),
        ...deliveries.map((d) => ({
          type: "Feature" as const,
          properties: { weight: 0.7 },
          geometry: { type: "Point" as const, coordinates: [d.pickupLng, d.pickupLat] },
        })),
      ],
    };

    try {
      const existing = map.getSource("deliverme-heat") as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(heatData);
      } else {
        map.addSource("deliverme-heat", { type: "geojson", data: heatData });
        map.addLayer({
          id: "deliverme-heatmap",
          type: "heatmap",
          source: "deliverme-heat",
          paint: {
            "heatmap-weight": ["coalesce", ["get", "weight"], 0.6],
            "heatmap-intensity": 1.3,
            "heatmap-radius": 38,
            "heatmap-opacity": 0.68,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0, "rgba(6, 182, 212, 0)",
              0.25, "rgba(6, 182, 212, 0.45)",
              0.55, "rgba(59, 130, 246, 0.72)",
              0.85, "rgba(245, 158, 11, 0.85)",
              1, "rgba(239, 68, 68, 0.95)",
            ],
          },
        });
      }
      if (map.getLayer("deliverme-heatmap")) {
        map.setLayoutProperty("deliverme-heatmap", "visibility", showHeatmap ? "visible" : "none");
      }
    } catch {
      // Wait for next style.load tick
    }
  }, [couriers, deliveries, showHeatmap, styleReady]);

  // Sync Delivery Routes GeoJSON Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getStyle()) return;

    const features = deliveries
      .filter((d) => d.route?.coordinates && d.route.coordinates.length >= 2)
      .map((d) => ({
        type: "Feature" as const,
        properties: {
          id: d.id,
          code: d.trackingCode,
          color: routeColor(d.status),
          selected: d.id === selectedDeliveryId || d.trackingCode === selectedDeliveryId ? 1 : 0,
        },
        geometry: {
          type: "LineString" as const,
          coordinates: d.route!.coordinates,
        },
      }));

    const geojson = { type: "FeatureCollection" as const, features };
    try {
      const existing = map.getSource("deliverme-routes") as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
      } else {
        map.addSource("deliverme-routes", { type: "geojson", data: geojson });
        map.addLayer({
          id: "deliverme-routes-glow",
          type: "line",
          source: "deliverme-routes",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["case", ["==", ["get", "selected"], 1], 11, 6],
            "line-opacity": ["case", ["==", ["get", "selected"], 1], 0.34, 0.16],
            "line-blur": 4,
          },
        });
        map.addLayer({
          id: "deliverme-routes-line",
          type: "line",
          source: "deliverme-routes",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": ["case", ["==", ["get", "selected"], 1], 4.2, 2.6],
            "line-opacity": ["case", ["==", ["get", "selected"], 1], 1, 0.85],
          },
        });
      }
    } catch {
      // Wait for next style.load tick
    }

    if (fitBoundsToDeliveries && deliveries.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      deliveries.forEach((d) => {
        bounds.extend([d.pickupLng, d.pickupLat]);
        bounds.extend([d.dropoffLng, d.dropoffLat]);
      });
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: 72, maxZoom: 14.5, pitch: is3D ? 48 : 0, duration: 700 });
      }
    }
  }, [deliveries, selectedDeliveryId, styleReady, fitBoundsToDeliveries, is3D]);

  // Sync Static Markers (Branches + Pickup/Dropoff)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    staticMarkersRef.current.forEach((m) => m.remove());
    staticMarkersRef.current = [];

    // Branch Hubs
    branches.forEach((b) => {
      const el = document.createElement("div");
      el.innerHTML = `<div style="width:12px;height:12px;border-radius:3px;background:#0e1525;border:2px solid #22d3ee;box-shadow:0 0 10px rgba(34,211,238,0.45);transform:rotate(45deg)"></div>`;
      el.title = `Hub: ${b.name}`;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([b.lng, b.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 14 }).setHTML(
            `<div style="font-size:12px"><strong>${b.name}</strong><div style="color:#94a3b8;font-size:11px;margin-top:2px">Hub · ${b.code}</div></div>`
          )
        )
        .addTo(map);
      staticMarkersRef.current.push(marker);
    });

    // Pickup & Dropoff markers
    deliveries.forEach((d) => {
      const isSelected = d.id === selectedDeliveryId || d.trackingCode === selectedDeliveryId;
      if (deliveries.length > 6 && !isSelected) return; // keep full-fleet map clean

      const pickupEl = document.createElement("div");
      pickupEl.innerHTML = `<div style="width:11px;height:11px;border-radius:50%;background:#10b981;border:2px solid #04070d;box-shadow:0 0 0 3px rgba(16,185,129,0.28)"></div>`;
      const pm = new maplibregl.Marker({ element: pickupEl })
        .setLngLat([d.pickupLng, d.pickupLat])
        .setPopup(
          new maplibregl.Popup({ offset: 12 }).setHTML(
            `<div style="font-size:12px"><div style="color:#34d399;font-size:10px;font-weight:700;text-transform:uppercase">Pickup · ${d.trackingCode}</div><div style="margin-top:3px">${d.pickupAddress || d.parcelTitle || ""}</div></div>`
          )
        )
        .addTo(map);
      pm.getElement().addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectDelivery?.(d);
      });
      staticMarkersRef.current.push(pm);

      const dropEl = document.createElement("div");
      dropEl.innerHTML = `<div style="width:13px;height:13px;border-radius:50%;background:#06b6d4;border:2px solid #04070d;box-shadow:0 0 0 4px rgba(6,182,212,0.28)"></div>`;
      const dm = new maplibregl.Marker({ element: dropEl })
        .setLngLat([d.dropoffLng, d.dropoffLat])
        .setPopup(
          new maplibregl.Popup({ offset: 12 }).setHTML(
            `<div style="font-size:12px"><div style="color:#22d3ee;font-size:10px;font-weight:700;text-transform:uppercase">Destination · ${d.trackingCode}</div><div style="margin-top:3px">${d.dropoffAddress || d.parcelTitle || ""}</div><div style="color:#94a3b8;font-size:11px;margin-top:4px">${d.distanceKm ? `${d.distanceKm} km · ` : ""}${d.estimatedMins ? `ETA ${d.estimatedMins} min` : ""}</div></div>`
          )
        )
        .addTo(map);
      dm.getElement().addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectDelivery?.(d);
      });
      staticMarkersRef.current.push(dm);
    });
  }, [branches, deliveries, selectedDeliveryId, onSelectDelivery]);

  // Sync Custom Picker Markers (Customer Booking Map Picker)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    customMarkersRef.current.forEach((m) => m.remove());
    customMarkersRef.current = [];
    customMarkers.forEach((cm) => {
      const el = document.createElement("div");
      el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px"><div style="background:#080d18;color:${cm.color};border:1px solid ${cm.color};padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;white-space:nowrap">${cm.label}</div><div style="width:12px;height:12px;border-radius:50%;background:${cm.color};border:2px solid #04070d;box-shadow:0 0 12px ${cm.color}"></div></div>`;
      const m = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([cm.lng, cm.lat])
        .addTo(map);
      customMarkersRef.current.push(m);
    });
  }, [customMarkers]);

  // Sync Animated Live Courier Markers (smoothly updates positions without recreating DOM!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const liveIds = new Set<string>();
    couriers.forEach((c) => {
      if (c.lat == null || c.lng == null) return;
      liveIds.add(c.id);
      const color = vehicleColor(c.status);
      const isSelected = c.id === selectedCourierId;
      const existing = courierMarkersRef.current.get(c.id);

      if (existing) {
        existing.setLngLat([c.lng, c.lat]);
        const arrow = existing.getElement().querySelector("[data-heading]") as HTMLElement | null;
        if (arrow) arrow.style.transform = `rotate(${Math.round(c.heading ?? 0)}deg)`;
        const ring = existing.getElement().querySelector("[data-ring]") as HTMLElement | null;
        if (ring) {
          ring.style.borderColor = isSelected ? "#f1f5f9" : color;
          ring.style.boxShadow = isSelected
            ? `0 0 0 5px rgba(34,211,238,0.45), 0 4px 18px rgba(0,0,0,0.6)`
            : `0 0 14px ${color}66`;
        }
      } else {
        const el = document.createElement("div");
        el.style.cssText = "cursor:pointer;transition:transform 0.35s ease;";
        el.innerHTML = `
          <div data-ring="1" style="
            width:34px;height:34px;border-radius:50%;
            background:rgba(8,13,24,0.92);
            border:2px solid ${isSelected ? "#f1f5f9" : color};
            box-shadow:0 0 14px ${color}66;
            display:flex;align-items:center;justify-content:center;
            position:relative;
          ">
            <div data-heading="1" style="transform:rotate(${Math.round(c.heading ?? 0)}deg);transition:transform 0.4s ease;display:flex;align-items:center;justify-content:center">
              ${vehicleSvg(c.vehicleType, color)}
            </div>
            ${c.isStale ? `<span style="position:absolute;top:-2px;right:-2px;width:8px;height:8px;border-radius:50%;background:#f59e0b;border:1px solid #04070d"></span>` : `<span style="position:absolute;top:-2px;right:-2px;width:8px;height:8px;border-radius:50%;background:#10b981;border:1px solid #04070d"></span>`}
          </div>
          <div style="margin-top:3px;text-align:center;font-size:10px;font-weight:600;color:#e2e8f0;background:rgba(4,7,13,0.82);padding:1px 5px;border-radius:4px;border:1px solid rgba(148,163,184,0.2);white-space:nowrap">
            ${c.name.split(" ")[0]}${c.speedKmh ? ` · ${Math.round(c.speedKmh)} km/h` : ""}
          </div>
        `;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectCourier?.(c);
          map.flyTo({ center: [c.lng!, c.lat!], zoom: Math.max(map.getZoom(), 14), pitch: is3D ? 56 : 0, duration: 650 });
        });
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([c.lng, c.lat])
          .addTo(map);
        courierMarkersRef.current.set(c.id, marker);
      }
    });

    // Remove stale courier markers
    courierMarkersRef.current.forEach((m, id) => {
      if (!liveIds.has(id)) {
        m.remove();
        courierMarkersRef.current.delete(id);
      }
    });
  }, [couriers, selectedCourierId, onSelectCourier, is3D]);

  // Geocoding search handler
  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(searchQuery.trim())}`);
      const data = await res.json();
      setSearchResults(data.results || []);
    } finally {
      setSearching(false);
    }
  }

  function flyToResult(r: { lat: number; lng: number }) {
    mapRef.current?.flyTo({ center: [r.lng, r.lat], zoom: 15, pitch: is3D ? 58 : 0, duration: 900 });
    setSearchResults([]);
  }

  function flyToCity(key: string) {
    const p = CITY_PRESETS[key];
    if (!p) return;
    mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom: p.zoom, pitch: is3D ? p.pitch : 0, bearing: is3D ? p.bearing : 0, duration: 1100 });
  }

  function resetBearing() {
    mapRef.current?.easeTo({ bearing: 0, pitch: is3D ? 52 : 0, duration: 500 });
  }

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height,
        borderRadius: "var(--radius-lg)",
        overflow: "hidden",
        border: "1px solid var(--border-subtle)",
        background: "#050912",
      }}
    >
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />

      {mapError && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(4,7,13,0.92)",
            padding: 24,
            textAlign: "center",
          }}
        >
          <p style={{ color: "var(--text-secondary)", maxWidth: 360 }}>{mapError}</p>
        </div>
      )}

      {/* Top Left: Search & Demo Mode Pill */}
      {(showSearch || isDemo) && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            maxWidth: "min(320px, calc(100% - 24px))",
          }}
        >
          {isDemo && (
            <div
              className="glass-panel"
              style={{
                padding: "5px 10px",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: "0.7rem",
                fontWeight: 600,
                color: "#fbbf24",
                borderColor: "rgba(245,158,11,0.35)",
                width: "fit-content",
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#fbbf24" }} />
              DEMO MODE · Simulated Live Routes
            </div>
          )}

          {showSearch && (
            <div style={{ position: "relative" }}>
              <form
                onSubmit={handleSearch}
                className="glass-panel"
                style={{ display: "flex", alignItems: "center", padding: "0 10px", gap: 6, height: 36 }}
              >
                <Search size={14} color="#94a3b8" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search street, hub, or city..."
                  style={{
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    fontSize: "0.8rem",
                    color: "#f1f5f9",
                    width: "100%",
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchResults([]);
                    }}
                    style={{ background: "none", border: "none", color: "#64748b", display: "flex" }}
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                )}
              </form>

              {searchResults.length > 0 && (
                <div
                  className="glass-panel"
                  style={{
                    marginTop: 4,
                    padding: 4,
                    maxHeight: 200,
                    overflowY: "auto",
                    background: "rgba(8,13,24,0.95)",
                  }}
                >
                  {searchResults.map((r, idx) => (
                    <button
                      key={`${r.name}-${idx}`}
                      type="button"
                      onClick={() => flyToResult(r)}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        padding: "7px 9px",
                        borderRadius: 6,
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: "0.8rem", fontWeight: 500, color: "#f1f5f9" }}>{r.name}</div>
                      <div style={{ fontSize: "0.7rem", color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {r.address}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {searching && (
                <div style={{ fontSize: "0.7rem", color: "#94a3b8", marginTop: 3, paddingLeft: 4 }}>
                  Searching addresses...
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top Right: Map Mode & Layer Controls */}
      {showControls && (
        <div
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
          }}
        >
          {/* Style Switcher */}
          <div className="glass-panel" style={{ display: "flex", padding: 3, gap: 2 }}>
            {(
              [
                { id: "dark", label: "Dark", Icon: MapIcon },
                { id: "3d", label: "3D Map", Icon: Box },
                { id: "satellite", label: "Satellite", Icon: Satellite },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTheme(id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "5px 9px",
                  borderRadius: 6,
                  border: "none",
                  fontSize: "0.72rem",
                  fontWeight: 600,
                  background: theme === id ? "rgba(6,182,212,0.2)" : "transparent",
                  color: theme === id ? "#22d3ee" : "#94a3b8",
                }}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Layer toggles */}
          <div className="glass-panel" style={{ display: "flex", padding: 3, gap: 2 }}>
            <button
              type="button"
              onClick={() => setIs3D((v) => !v)}
              title="Toggle 2D / 3D Tilt"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 8px",
                borderRadius: 6,
                border: "none",
                fontSize: "0.7rem",
                fontWeight: 600,
                background: is3D ? "rgba(6,182,212,0.18)" : "transparent",
                color: is3D ? "#22d3ee" : "#94a3b8",
              }}
            >
              <Navigation size={12} /> {is3D ? "3D" : "2D"}
            </button>
            <button
              type="button"
              onClick={() => setTerrainEnabled((v) => !v)}
              title="Toggle 3D Terrain Elevation"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 8px",
                borderRadius: 6,
                border: "none",
                fontSize: "0.7rem",
                fontWeight: 600,
                background: terrainEnabled ? "rgba(6,182,212,0.18)" : "transparent",
                color: terrainEnabled ? "#22d3ee" : "#94a3b8",
              }}
            >
              <Mountain size={12} /> Terrain
            </button>
            {zones.length > 0 && (
              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                title="Toggle Delivery Zones"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 8px",
                  borderRadius: 6,
                  border: "none",
                  fontSize: "0.7rem",
                  fontWeight: 600,
                  background: showZones ? "rgba(6,182,212,0.18)" : "transparent",
                  color: showZones ? "#22d3ee" : "#94a3b8",
                }}
              >
                <Layers size={12} /> Zones
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              title="Toggle Fleet Density Heatmap"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 8px",
                borderRadius: 6,
                border: "none",
                fontSize: "0.7rem",
                fontWeight: 600,
                background: showHeatmap ? "rgba(245,158,11,0.2)" : "transparent",
                color: showHeatmap ? "#fbbf24" : "#94a3b8",
              }}
            >
              <Flame size={12} /> Heat
            </button>
            <button
              type="button"
              onClick={resetBearing}
              title="Reset North Bearing"
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "4px 6px",
                borderRadius: 6,
                border: "none",
                background: "transparent",
                color: "#94a3b8",
              }}
            >
              <Compass size={13} />
            </button>
          </div>

          {showCitySwitcher && (
            <div className="glass-panel" style={{ display: "flex", padding: 3, gap: 2 }}>
              {Object.entries(CITY_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => flyToCity(key)}
                  style={{
                    padding: "3px 7px",
                    borderRadius: 5,
                    border: "none",
                    fontSize: "0.68rem",
                    background: "transparent",
                    color: "#94a3b8",
                  }}
                >
                  {preset.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Telemetry Strip */}
      <div
        className="glass-panel"
        style={{
          position: "absolute",
          bottom: 34,
          left: 12,
          zIndex: 8,
          padding: "5px 10px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          fontSize: "0.7rem",
          color: "#cbd5e1",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#22d3ee" }} />
          <span className="tabular">{couriers.length} Live Couriers</span>
        </span>
        <span style={{ color: "rgba(148,163,184,0.35)" }}>|</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#3b82f6" }} />
          <span className="tabular">{deliveries.length} Active Routes</span>
        </span>
      </div>
    </div>
  );
}

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { escapeHtml, fmtTime } from '../utils.js';

const routeCache = new Map();

/** Real road route from the free OSRM demo server; falls back to straight lines if unavailable. */
async function fetchRoute(points, signal) {
  const coords = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  if (routeCache.has(coords)) return routeCache.get(coords);
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`, { signal });
  const j = await res.json();
  if (j.code !== 'Ok' || !j.routes?.[0]) throw new Error('no route');
  const line = j.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  routeCache.set(coords, line);
  return line;
}

function pinIcon(label, cls) {
  return L.divIcon({ className: 'pin-wrap', html: `<div class="pin ${cls}">${label}</div>`, iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16] });
}

/**
 * Props:
 *  center      {lat, lon}   city centre (route start)
 *  activities  [{id,lat,lng,name,start,end,status,cost}]
 *  ghosts      activities that were removed/replaced (grey markers)
 *  selectedId, onSelect(id)
 */
export default function MapView({ center, activities = [], ghosts = [], selectedId, onSelect, showRoute = true }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const markersRef = useRef({});
  const fitKeyRef = useRef('');
  const routeTokenRef = useRef(0);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  // stable signatures so we only redraw when something visible actually changed
  const sig = JSON.stringify(activities.map((a) => [a.id, a.status, a.lat, a.lng, a.start, a.end, a.name, !!a.replacedFrom]));
  const ghostSig = JSON.stringify(ghosts.map((g) => [g.id, g.lat, g.lng]));

  // create the map once
  useEffect(() => {
    const map = L.map(elRef.current, { zoomControl: true, scrollWheelZoom: true }).setView([center.lat, center.lon], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(elRef.current);
    setTimeout(() => map.invalidateSize(), 250);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // re-centre when only the city changes (home page preview)
  useEffect(() => {
    if (mapRef.current && !activities.length) mapRef.current.setView([center.lat, center.lon], 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.lat, center.lon]);

  // draw markers + route
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markersRef.current = {};
    const visible = activities.filter((a) => a.status !== 'skipped' && Number.isFinite(a.lat));

    L.marker([center.lat, center.lon], { icon: pinIcon('★', 'pin-start'), zIndexOffset: -100 })
      .bindPopup('<b>City centre</b><br/>Each day starts here')
      .addTo(layer);

    ghosts.forEach((g) => {
      if (!Number.isFinite(g.lat)) return;
      L.marker([g.lat, g.lng], { icon: pinIcon('✕', 'pin-ghost'), zIndexOffset: -50 })
        .bindPopup(`<b>${escapeHtml(g.name)}</b><br/>Removed from plan`)
        .addTo(layer);
    });

    visible.forEach((a, i) => {
      const cls = `pin-${a.status}${a.id === selectedId ? ' pin-selected' : ''}${a.replacedFrom ? ' pin-replaced' : ''}`;
      const m = L.marker([a.lat, a.lng], { icon: pinIcon(String(i + 1), cls), zIndexOffset: a.id === selectedId ? 500 : 0 })
        .bindPopup(`<b>${i + 1}. ${escapeHtml(a.name)}</b><br/>${fmtTime(a.start)} – ${fmtTime(a.end)}${a.replacedFrom ? `<br/><i>Replaced ${escapeHtml(a.replacedFrom.name)}</i>` : ''}`)
        .addTo(layer);
      m.on('click', () => onSelectRef.current && onSelectRef.current(a.id));
      markersRef.current[a.id] = m;
    });

    // route
    const token = ++routeTokenRef.current;
    const ctrl = new AbortController();
    if (showRoute && visible.length) {
      const pts = [{ lat: center.lat, lng: center.lon }, ...visible.map((a) => ({ lat: a.lat, lng: a.lng }))];
      const straight = L.polyline(pts.map((p) => [p.lat, p.lng]), { color: '#2563eb', weight: 3, opacity: 0.55, dashArray: '6 8' }).addTo(layer);
      fetchRoute(pts, ctrl.signal)
        .then((line) => {
          if (token !== routeTokenRef.current) return;
          layer.removeLayer(straight);
          L.polyline(line, { color: '#2563eb', weight: 5, opacity: 0.8 }).addTo(layer);
        })
        .catch(() => { /* keep dashed straight lines */ });
    }

    // fit view when the set of stops changes (not on selection)
    const key = visible.map((a) => a.id).join(',') + '|' + ghosts.length;
    if (key !== fitKeyRef.current) {
      fitKeyRef.current = key;
      const pts = [[center.lat, center.lon], ...visible.map((a) => [a.lat, a.lng]), ...ghosts.filter((g) => Number.isFinite(g.lat)).map((g) => [g.lat, g.lng])];
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 15 });
      else map.setView([center.lat, center.lon], 12);
    }
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ghostSig, selectedId, center.lat, center.lon, showRoute]);

  // pan to selected
  useEffect(() => {
    const m = markersRef.current[selectedId];
    if (m && mapRef.current) {
      mapRef.current.panTo(m.getLatLng(), { animate: true });
      m.openPopup();
    }
  }, [selectedId]);

  return <div ref={elRef} className="map-el" />;
}

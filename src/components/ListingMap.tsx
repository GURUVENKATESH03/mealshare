import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { PublicListing } from '../services/listings.ts';
import { expiryLabel } from '../domain/expiry.ts';

type MapPoint = Pick<PublicListing, 'id' | 'title' | 'latitude' | 'longitude'> & Partial<Pick<PublicListing, 'expiry_time' | 'pickup_end'>>;
export function ListingMap({ listings, label = 'Map of available food listings', position = null, onSelect, now = Date.now() }: { listings: MapPoint[]; label?: string; position?: { latitude: number; longitude: number } | null; onSelect?: (point: { latitude: number; longitude: number }) => void; now?: number }) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<L.Map | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const framed = useRef(false);
  const previousPosition = useRef('');
  useEffect(() => {
    if (!container.current) return;
    const map = L.map(container.current, { zoomControl: true });
    instance.current = map;
    markers.current = L.layerGroup().addTo(map);
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' }).on('tileerror', () => setTilesFailed(true)).addTo(map);
    map.setView([20, 0], 2);
    return () => { map.remove(); instance.current = null; markers.current = null; framed.current = false; previousPosition.current = ''; };
  }, []);
  useEffect(() => {
    const map = instance.current;
    if (!map || !onSelect) return;
    const select = (event: L.LeafletMouseEvent) => onSelect({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    map.on('click', select);
    return () => { map.off('click', select); };
  }, [onSelect]);
  useEffect(() => {
    const map = instance.current, layer = markers.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const points = listings.filter(item => typeof item.latitude === 'number' && Number.isFinite(item.latitude) && typeof item.longitude === 'number' && Number.isFinite(item.longitude));
    const bounds = L.latLngBounds([]);
    if (position) {
      const current = L.latLng(position.latitude, position.longitude);
      L.circleMarker(current, { radius: 8, color: '#2563eb', fillColor: '#2563eb', fillOpacity: 0.9 }).bindPopup('Your location').addTo(layer);
      bounds.extend(current);
    }
    for (const point of points) {
      const coordinates = L.latLng(point.latitude!, point.longitude!);
      const label = document.createElement('span');
      label.textContent = point.title + (point.expiry_time ? ` · ${expiryLabel(point.expiry_time, now, point.pickup_end)}` : '');
      const marker = L.circleMarker(coordinates, { radius: 9, color: '#2D6A4F', fillColor: '#2D6A4F', fillOpacity: 0.8 }).bindPopup(label).addTo(layer);
      if (point.expiry_time) { const badge = document.createElement('span'); badge.textContent = expiryLabel(point.expiry_time, now, point.pickup_end); marker.bindTooltip(badge, { permanent: true, direction: 'top' }); }
      bounds.extend(coordinates);
    }
    const positionKey = position ? `${position.latitude},${position.longitude}` : '';
    if (bounds.isValid() && (!framed.current || positionKey !== previousPosition.current)) {
      if (points.length + (position ? 1 : 0) === 1) map.setView(bounds.getCenter(), 13);
      else map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
      framed.current = true;
    }
    previousPosition.current = positionKey;
  }, [listings, position, now]);
  return <>{tilesFailed && <p role="status" className="mt-2 text-sm">Map tiles could not load. You can still use the text details on this page.</p>}<div ref={container} role="region" aria-label={label} className="relative z-0 mt-3 h-[min(75dvh,800px)] w-full rounded-2xl border border-ivory-border" /></>;
}

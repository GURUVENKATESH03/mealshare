import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { PublicListing } from '../services/listings.ts';

type MapPoint = Pick<PublicListing, 'id' | 'title' | 'latitude' | 'longitude'>;
export function ListingMap({ listings, label = 'Map of available food listings', position = null, onSelect }: { listings: MapPoint[]; label?: string; position?: { latitude: number; longitude: number } | null; onSelect?: (point: { latitude: number; longitude: number }) => void }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const points = listings.filter(item => typeof item.latitude === 'number' && Number.isFinite(item.latitude) && typeof item.longitude === 'number' && Number.isFinite(item.longitude));

    const map = L.map(container.current, { zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    if (onSelect) map.on('click', event => onSelect({ latitude: event.latlng.lat, longitude: event.latlng.lng }));
    const bounds = L.latLngBounds([]);
    if (position) {
      const current = L.latLng(position.latitude, position.longitude);
      L.circleMarker(current, { radius: 8, color: '#2563eb', fillColor: '#2563eb', fillOpacity: 0.9 }).bindPopup('Your location').addTo(map);
      bounds.extend(current);
    }
    for (const point of points) {
      const coordinates = L.latLng(point.latitude!, point.longitude!);
      const label = document.createElement('span');
      label.textContent = point.title;
      L.circleMarker(coordinates, { radius: 9, color: '#2D6A4F', fillColor: '#2D6A4F', fillOpacity: 0.8 }).bindPopup(label).addTo(map);
      bounds.extend(coordinates);
    }
    if (!points.length && !position) map.setView([20, 0], 2);
    else if (points.length + (position ? 1 : 0) === 1) map.setView(bounds.getCenter(), 13);
    else map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
    return () => { map.remove(); };
  }, [listings, position, onSelect]);
  return <div ref={container} role="region" aria-label={label} className="relative z-0 mt-3 h-[min(75dvh,800px)] w-full rounded-2xl border border-ivory-border" />;
}

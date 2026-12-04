import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { PublicListing } from '../services/listings.ts';

type MapPoint = Pick<PublicListing, 'id' | 'title' | 'latitude' | 'longitude'>;
export function ListingMap({ listings, label = 'Map of available food listings' }: { listings: MapPoint[]; label?: string }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const points = listings.filter(item => typeof item.latitude === 'number' && Number.isFinite(item.latitude) && typeof item.longitude === 'number' && Number.isFinite(item.longitude));

    const map = L.map(container.current, { zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    const bounds = L.latLngBounds([]);
    for (const point of points) {
      const coordinates = L.latLng(point.latitude!, point.longitude!);
      const label = document.createElement('span');
      label.textContent = point.title;
      L.circleMarker(coordinates, { radius: 9, color: '#2D6A4F', fillColor: '#2D6A4F', fillOpacity: 0.8 }).bindPopup(label).addTo(map);
      bounds.extend(coordinates);
    }
    if (!points.length) map.setView([20, 0], 2);
    else if (points.length === 1) map.setView(bounds.getCenter(), 13);
    else map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
    return () => { map.remove(); };
  }, [listings]);
  return <div ref={container} role="region" aria-label={label} className="relative z-0 mt-3 h-[min(75vh,800px)] w-full rounded-2xl border border-ivory-border" />;
}

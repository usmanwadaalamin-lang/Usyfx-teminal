import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { AcademySpotItem } from '../types';

interface Props {
  spots: AcademySpotItem[];
  selectedSpotId: string | null;
  onSelectSpot: (spot: AcademySpotItem) => void;
}

export const AcademyMap: React.FC<Props> = ({ spots, selectedSpotId, onSelectSpot }) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [9.0765, 7.3986], // Central Nigeria (Abuja)
      zoom: 5,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = markersRef.current;
    if (!map || !group) return;

    group.clearLayers();
    spots.forEach((spot) => {
      const isSelected = spot.id === selectedSpotId;
      const marker = L.circleMarker([spot.lat, spot.lng], {
        radius: isSelected ? 10 : 8,
        fillColor: isSelected ? '#F59E0B' : '#10B981',
        color: '#0B1120',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.95,
      });

      marker.bindTooltip(`${spot.city} — ${spot.name}`, {
        direction: 'top',
        offset: [0, -6],
      });
      marker.on('click', () => {
        onSelectSpot(spot);
      });
      marker.addTo(group);

      if (isSelected) {
        map.flyTo([spot.lat, spot.lng], 11, { duration: 0.6 });
      }
    });
  }, [spots, selectedSpotId, onSelectSpot]);

  return (
    <div
      ref={mapElRef}
      className="w-full h-[250px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900 z-0"
    />
  );
};

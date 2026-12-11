import React from 'react';
import { MapPin, Navigation, Store } from 'lucide-react';

interface LiveTrackingMapProps {
  restaurantName: string;
  restaurantLat: number;
  restaurantLng: number;
  deliveryAddress: string;
  deliveryLat: number;
  deliveryLng: number;
  partnerName?: string;
  partnerLat?: number;
  partnerLng?: number;
  status: string;
}

export const LiveTrackingMap: React.FC<LiveTrackingMapProps> = ({
  restaurantName,
  restaurantLat,
  restaurantLng,
  deliveryAddress,
  deliveryLat,
  deliveryLng,
  partnerName,
  partnerLat,
  partnerLng,
  status,
}) => {
  // Normalize coordinates onto clean 600x260 SVG viewport
  const lats = [restaurantLat, deliveryLat, ...(partnerLat ? [partnerLat] : [])];
  const lngs = [restaurantLng, deliveryLng, ...(partnerLng ? [partnerLng] : [])];
  const minLat = Math.min(...lats) - 0.008;
  const maxLat = Math.max(...lats) + 0.008;
  const minLng = Math.min(...lngs) - 0.008;
  const maxLng = Math.max(...lngs) + 0.008;

  const project = (lat: number, lng: number) => {
    const x = 60 + ((lng - minLng) / Math.max(0.001, maxLng - minLng)) * 480;
    const y = 210 - ((lat - minLat) / Math.max(0.001, maxLat - minLat)) * 160;
    return { x, y };
  };

  const restPos = project(restaurantLat, restaurantLng);
  const custPos = project(deliveryLat, deliveryLng);
  const riderPos =
    partnerLat && partnerLng
      ? project(partnerLat, partnerLng)
      : status === 'delivered'
        ? custPos
        : restPos;

  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${restaurantLat},${restaurantLng}&destination=${deliveryLat},${deliveryLng}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#071B3A]">Live Route Telemetry</h3>
          <p className="text-xs text-slate-500">
            {partnerName
              ? `${partnerName} · GPS coordinates (${(partnerLat ?? restaurantLat).toFixed(4)}, ${(partnerLng ?? restaurantLng).toFixed(4)})`
              : 'Waiting for delivery partner GPS lock'}
          </p>
        </div>
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#071B3A] hover:text-[#12D9FF] transition-colors whitespace-nowrap shrink-0"
        >
          <Navigation className="w-3.5 h-3.5" />
          Open in Maps
        </a>
      </div>

      <div className="relative bg-[#F5F7FA]">
        <svg viewBox="0 0 600 260" className="w-full h-56 block" role="img" aria-label="Live delivery route map">
          {/* Subtle coordinate grid */}
          <defs>
            <pattern id="taqvion-grid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#E2E8F0" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect width="600" height="260" fill="url(#taqvion-grid)" />

          {/* Planned route path */}
          <path
            d={`M ${restPos.x} ${restPos.y} Q ${(restPos.x + custPos.x) / 2} ${
              Math.min(restPos.y, custPos.y) - 35
            } ${custPos.x} ${custPos.y}`}
            fill="none"
            stroke="#071B3A"
            strokeWidth="3"
            strokeDasharray="6 6"
            opacity="0.45"
          />

          {/* Active progress segment */}
          {partnerLat && partnerLng && (
            <line
              x1={restPos.x}
              y1={restPos.y}
              x2={riderPos.x}
              y2={riderPos.y}
              stroke="#12D9FF"
              strokeWidth="3.5"
            />
          )}

          {/* Restaurant Pin */}
          <g transform={`translate(${restPos.x}, ${restPos.y})`}>
            <circle r="14" fill="#071B3A" />
            <circle r="5" fill="#12D9FF" />
            <text y="28" textAnchor="middle" className="fill-[#071B3A] text-[11px] font-semibold">
              {restaurantName.slice(0, 22)}
            </text>
          </g>

          {/* Customer Pin */}
          <g transform={`translate(${custPos.x}, ${custPos.y})`}>
            <circle r="14" fill="#152238" />
            <circle r="5" fill="#FFFFFF" />
            <text y="28" textAnchor="middle" className="fill-[#152238] text-[11px] font-semibold">
              Delivery Drop
            </text>
          </g>

          {/* Delivery Partner Marker */}
          {partnerName && (
            <g transform={`translate(${riderPos.x}, ${riderPos.y})`}>
              <circle r="16" fill="#12D9FF" opacity="0.25" />
              <circle r="9" fill="#071B3A" stroke="#12D9FF" strokeWidth="3" />
            </g>
          )}
        </svg>

        <div className="px-4 py-2.5 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Store className="w-3.5 h-3.5 text-[#071B3A]" />
            Pickup: {restaurantName}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#071B3A]" />
            Drop: {deliveryAddress}
          </span>
        </div>
      </div>
    </div>
  );
};

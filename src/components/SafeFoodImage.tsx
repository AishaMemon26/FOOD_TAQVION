import React, { useEffect, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';

interface SafeFoodImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export const SafeFoodImage: React.FC<SafeFoodImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#071B3A]/5 text-[#071B3A]/50 px-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-7 h-7 mb-1.5 text-[#071B3A]/40" />
        <span className="text-xs font-medium line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

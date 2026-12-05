import { useState } from 'react';
import { Flame } from 'lucide-react';

interface ProductImageProps {
  src?: string;
  alt: string;
  className?: string;
  eager?: boolean;
}

export function ProductImage({ src, alt, className = '', eager = false }: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-stone-200/70 text-stone-500 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Flame className="w-6 h-6 mb-2 text-stone-400" strokeWidth={1.5} />
        <span className="text-xs font-medium text-stone-600 line-clamp-2 max-w-[180px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

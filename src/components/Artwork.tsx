import { useState } from 'react';
import { mediaUrl } from '../lib/utils';
export default function Artwork({
  src,
  alt,
  className = '',
  eager = false,
}: {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <div role="img" aria-label={alt} className={`artwork-fallback ${className}`}>
      <span>20</span>
      <small>A BIRTHDAY ORIGINAL</small>
    </div>
  ) : (
    <img
      className={className}
      src={mediaUrl(src)}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

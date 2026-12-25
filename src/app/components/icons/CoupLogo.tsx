'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { BRAND_BANNER_ART, BRAND_BANNER_DIMENSIONS, DEFAULT_BRAND_BANNER_ART } from '../../utils/assets';
import { useResourcePackStore } from '../../stores/resourcePackStore';

interface CoupLogoProps {
  className?: string;
}

function CoupLogoInner({ className }: CoupLogoProps) {
  const active = useResourcePackStore(s => s.active);
  const order = useResourcePackStore(s => s.order);
  const revision = useResourcePackStore(s => s.revision);
  const [src, setSrc] = useState(active && order.length > 0 ? '' : DEFAULT_BRAND_BANNER_ART);
  useEffect(() => {
    setSrc(BRAND_BANNER_ART());
  }, [active, order, revision]);
  if (!src) return null;
  return (
    <img
      src={src}
      alt="Coup Online"
      className={className}
      width={BRAND_BANNER_DIMENSIONS.width}
      height={BRAND_BANNER_DIMENSIONS.height}
      loading="eager"
      decoding="async"
      fetchPriority="high"
      draggable={false}
    />
  );
}

export const CoupLogo = dynamic(() => Promise.resolve(CoupLogoInner), { ssr: false });

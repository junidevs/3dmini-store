'use client';

import type { ModelViewerProps } from '@3dmini/three';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const STAGE_SIZE = 'aspect-[4/5] w-full lg:aspect-auto lg:h-[min(78vh,820px)]';

/** 3D chunk loads only when the stage is wanted (outside the 170 kB route budget). */
const ModelViewer = dynamic(() => import('@3dmini/three/viewer').then((m) => m.ModelViewer), {
  ssr: false,
  loading: () => (
    <div className={`atm-stage border-line rounded-lg border ${STAGE_SIZE} animate-pulse`} />
  ),
});

/**
 * Server-rendered poster (the LCP element, fetchpriority=high) inside the atmosphere stage.
 * On desktop-class devices with a decent connection the 3D stage loads by itself once the
 * browser is idle; phones and Save-Data visitors start it with the button (ADR-0012/0029).
 */
export function ProductViewer(props: ModelViewerProps) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    const desktop = window.matchMedia('(pointer: fine) and (min-width: 1024px)').matches;
    const slow = nav.connection?.saveData || /(^|-)2g|3g/.test(nav.connection?.effectiveType ?? '');
    if (!desktop || slow) return;
    const start = () => {
      setActive(true);
    };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(start, { timeout: 2500 });
      return () => {
        window.cancelIdleCallback(id);
      };
    }
    const timer = setTimeout(start, 1200);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  if (active) return <ModelViewer {...props} autoLoad />;
  return (
    <figure className="atm-stage border-line relative overflow-hidden rounded-lg border">
      <div className={STAGE_SIZE}>
        {props.posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- LCP poster from our origin
          <img
            src={props.posterUrl}
            alt={props.posterAlt}
            fetchPriority="high"
            loading="eager"
            className="h-full w-full object-cover"
          />
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => {
          setActive(true);
        }}
        className="bg-accent text-accent-ink rounded-pill shadow-pop absolute bottom-5 left-1/2 -translate-x-1/2 px-5 py-2.5 text-sm font-medium"
      >
        {props.labels.show3d}
      </button>
    </figure>
  );
}

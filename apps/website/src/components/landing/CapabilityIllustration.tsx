'use client';

import Image from 'next/image';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DemoTheme } from './DemoThemeSelector';

const descriptions = {
  persistent:
    'Selecting a saved New York conversation restores the flight details.',
  durable:
    'The agent saves a checkpoint after finding flights, comparing fares and saving the itinerary.',
  visible:
    'The weather tool runs, then shows the temperature, humidity and wind in San Francisco.',
  reviewable:
    'A traveler approves a flight from Los Angeles to New York and the chat records that decision.',
  resumable:
    'A paused trip resumes with the flight and hotel already saved and finishes the itinerary.',
};

export type Capability = keyof typeof descriptions;

function startVideo(el: HTMLVideoElement, base: string) {
  if (!el.hasAttribute('src')) el.src = base + '.mp4';
  // Browsers may deny autoplay or interrupt it on scroll. Keep Play available
  // for another attempt. Media decoding errors are handled by onError.
  void el.play().catch(() => undefined);
}

export function CapabilityIllustration({
  capability,
  theme,
}: {
  capability: Capability;
  theme: DemoTheme;
}) {
  const base = `/media/capabilities/${capability}-${theme}`;
  const video = useRef<HTMLVideoElement>(null);
  const position = useRef(0);
  const [state, setState] = useState<
    'poster' | 'playing' | 'paused' | 'failed'
  >('poster');
  const playing = state === 'playing';
  // An explicit pause survives scrolling and theme switches.
  const preference = useRef<'auto' | 'play' | 'pause'>('auto');

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    setState('poster');

    const sync = () => {
      if (
        !visible ||
        document.hidden ||
        preference.current === 'pause' ||
        (motion.matches && preference.current === 'auto')
      ) {
        el.pause();
        return;
      }
      startVideo(el, base);
    };
    const onMotion = () => {
      if (motion.matches && preference.current === 'play')
        preference.current = 'auto';
      sync();
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.5;
        sync();
      },
      { threshold: 0.5 }
    );
    observer.observe(el);
    motion.addEventListener('change', onMotion);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', onMotion);
      document.removeEventListener('visibilitychange', sync);
      if (el.readyState >= 1) position.current = el.currentTime;
      el.pause();
    };
  }, [base]);

  function toggle(restart = false) {
    const el = video.current;
    if (!el) return;
    if (!restart && !el.paused) {
      preference.current = 'pause';
      el.pause();
      return;
    }
    preference.current = 'play';
    if (restart) {
      position.current = 0;
      el.currentTime = 0;
    }
    startVideo(el, base);
  }

  return (
    <div className="capability-player">
      <div
        className="capability-illustration"
        role="img"
        aria-label={descriptions[capability]}
      >
        <Image
          src={base + '.png'}
          alt=""
          width={1080}
          height={720}
          unoptimized
        />
        <video
          key={base}
          ref={video}
          aria-hidden="true"
          muted
          loop
          playsInline
          preload="none"
          onLoadedMetadata={(event) => {
            if (position.current)
              event.currentTarget.currentTime = position.current;
          }}
          onPlaying={() => setState('playing')}
          onPause={() =>
            setState((previous) =>
              previous === 'playing' ? 'paused' : previous
            )
          }
          onError={() => setState('failed')}
          data-ready={playing || state === 'paused'}
        />
      </div>
      <div className="capability-controls">
        {state !== 'failed' && (
          <>
            <button
              type="button"
              onClick={() => toggle()}
              aria-label={`${
                playing ? 'Pause' : 'Play'
              } ${capability} illustration`}
            >
              {playing ? (
                <Pause size={15} fill="currentColor" />
              ) : (
                <Play size={15} fill="currentColor" />
              )}
            </button>
            <button
              type="button"
              onClick={() => toggle(true)}
              aria-label={`Replay ${capability} illustration`}
            >
              <RotateCcw size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

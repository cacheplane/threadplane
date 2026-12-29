'use client';

import { createElement, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { Play, RotateCcw } from 'lucide-react';

type PreviewProps = { framework: 'angular' | 'react' };

export function QuickstartRecording({ framework }: PreviewProps) {
  const [played, setPlayed] = useState(false);
  const recording = useRef<HTMLImageElement>(null);
  const src = '/screenshots/quickstart/' + framework + '-model';
  const Icon = played ? RotateCcw : Play;

  function play() {
    // Assigning src again restarts a single-play GIF, even when cached.
    if (recording.current) recording.current.src = src + '.gif';
    setPlayed(true);
  }

  return (
    <figure className="qs-recording">
      <div className="qs-bar">
        {framework === 'react' ? 'React' : 'Angular'} chat
        <button
          type="button"
          data-mdx-chrome
          aria-label={played ? 'Replay message' : 'Play message'}
          onClick={play}
        >
          <Icon size={15} aria-hidden="true" />
          {played ? 'Replay' : 'Play'}
        </button>
      </div>
      <img
        ref={recording}
        loading="lazy"
        width={860}
        height={framework === 'angular' ? 664 : 480}
        src={src + '.webp'}
        alt="The chat streams a suggestion to start at Powell’s Books and walk to the North Park Blocks."
      />
      <figcaption>Recorded with a fixed model response.</figcaption>
    </figure>
  );
}

export function QuickstartAnswer({ framework }: PreviewProps) {
  const preview = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!preview.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(preview.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="qs-answer" ref={preview}>
      {load && (
        <>
          <link
            rel="stylesheet"
            href="/chat-gallery/quickstart-answer.css"
            precedence="library"
          />
          <Script
            type="module"
            src="/chat-gallery/quickstart-answer.js"
            onReady={() => setReady(true)}
            onError={() => setFailed(true)}
          />
        </>
      )}
      {ready ? (
        createElement('tp-quickstart-answer', { 'data-framework': framework })
      ) : (
        <span>
          {failed
            ? 'The interactive preview couldn’t load.'
            : 'Two coffees at $4 each come to $8.'}
        </span>
      )}
    </div>
  );
}

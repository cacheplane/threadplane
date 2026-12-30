import { createComponent } from '@angular/core';
import { useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import {
  VolumeSpec,
  VolumeSurface,
} from '../public/quickstart/render/angular-volume';

export default function AngularVolume({ variant }: { variant: string }) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent<VolumeSpec | VolumeSurface>(
      variant === 'spec' ? VolumeSpec : VolumeSurface,
      { environmentInjector: app.injector }
    );
    host.current.appendChild(ref.location.nativeElement);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, variant]);
  return <div ref={host} />;
}

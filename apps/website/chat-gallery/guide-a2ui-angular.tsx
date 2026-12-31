import { createComponent } from '@angular/core';
import { useLayoutEffect, useRef } from 'react';
import { useApplication } from '../galleries/application';
import { BookingComponent } from '../public/quickstart/a2ui/booking.component';

export default function AngularBooking({ initial }: { initial: string }) {
  const app = useApplication();
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!app || !host.current) return;
    const ref = createComponent(BookingComponent, {
      environmentInjector: app.injector,
    });
    ref.setInput('initial', initial);
    host.current.appendChild(ref.location.nativeElement);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
    };
  }, [app, initial]);
  return <div ref={host} />;
}

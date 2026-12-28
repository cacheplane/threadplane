import {
  provideZonelessChangeDetection,
  type ApplicationRef,
  type Provider,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { useState, useEffect } from 'react';
const empty: Provider[] = [];
export function useApplication(providers = empty) {
  const [app, set] = useState<ApplicationRef>();
  useEffect(() => {
    let disposed = false;
    const pending = createApplication({
      providers: [provideZonelessChangeDetection(), ...providers],
    });
    pending.then((value) => {
      if (!disposed) set(value);
    });
    return () => {
      disposed = true;
      pending.then((value) => value.destroy());
    };
  }, [providers]);
  return app;
}

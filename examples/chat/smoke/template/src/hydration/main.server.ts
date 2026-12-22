import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, RenderMode, withRoutes } from '@angular/ssr';
import { App, providers } from './app';

export default (context: BootstrapContext) =>
  bootstrapApplication(App, {
    providers: [
      ...providers,
      provideServerRendering(withRoutes([{ path: '', renderMode: RenderMode.Prerender }])),
    ],
  }, context);

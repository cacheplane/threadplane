import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'embed', loadComponent: () => import('./modes/embed-mode.component').then(m => m.EmbedMode) },
  { path: 'popup', loadComponent: () => import('./modes/popup-mode.component').then(m => m.PopupMode) },
  { path: 'sidebar', loadComponent: () => import('./modes/sidebar-mode.component').then(m => m.SidebarMode) },
  { path: '', pathMatch: 'full', redirectTo: 'embed' },
  { path: '**', redirectTo: 'embed' },
];

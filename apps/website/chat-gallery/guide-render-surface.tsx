import { lazy } from 'react';
import {
  VolumeSpec,
  VolumeSurface,
} from '../public/quickstart/render/react-volume';
import type { Selection } from './guide-render-data';

const AngularVolume = lazy(() => import('./guide-render-volume-angular'));

export default function Comparison({ framework, variant }: Selection) {
  const Player = variant === 'spec' ? VolumeSpec : VolumeSurface;
  return (
    <div className={'native jr-example ' + framework}>
      <div className="jr-card jr-volume" data-scene={variant}>
        {framework === 'angular' ? (
          <AngularVolume variant={variant} />
        ) : (
          <Player />
        )}
      </div>
    </div>
  );
}

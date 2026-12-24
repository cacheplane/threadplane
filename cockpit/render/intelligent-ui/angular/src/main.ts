import { bootstrapWithCockpitHarness } from '@threadplane/cockpit-telemetry';
import { AnswerView, appConfig } from './app';
import { showFailure } from '@threadplane-internal/intelligent-ui-cockpit/playback';

void bootstrapWithCockpitHarness(AnswerView, appConfig).catch(showFailure);

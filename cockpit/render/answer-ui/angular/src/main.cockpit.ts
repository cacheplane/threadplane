import { bootstrapWithCockpitHarness } from '@threadplane/cockpit-telemetry';
import { AnswerUiView, appConfig } from './app';
import { showFailure } from '@threadplane-internal/answer-ui-cockpit/playback';

void bootstrapWithCockpitHarness(AnswerUiView, appConfig).catch(showFailure);

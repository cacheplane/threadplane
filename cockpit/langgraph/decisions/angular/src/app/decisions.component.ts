import { Component } from '@angular/core';
import { ChatComponent, tools, view } from '@threadplane/angular/chat';
import { ChatDebugComponent } from '@threadplane/angular/chat/debug';
import { injectAgent } from '@threadplane/angular';
import { ExampleChatLayoutComponent } from '@threadplane/example-layouts';
import { AirportInfoComponent } from './components/airport-info.component';
import { DeparturesBoardComponent } from './components/departures-board.component';
import { FlightStatusComponent } from './components/flight-status.component';
import { WeatherCardComponent } from './components/weather-card.component';
import { DECISIONS_AGENT_REF } from './agent-ref';
import { OfferedPanelComponent } from './offered-panel.component';
import {
  airportInfoSchema,
  departuresBoardSchema,
  flightStatusSchema,
  weatherCardSchema,
} from './schemas';

/**
 * Model-decisions demo. The browser declares four view components as client
 * tools. Before the chat model runs, a decision model picks which of them the
 * run may offer, and the graph records that choice in `decisions`. The side
 * panel shows the record; the debug panel shows it with the rest of the run.
 * Each view is terminal (`followUp: false`), so the component is the answer.
 */
// #region tool-registry
const clientTools = tools({
  weather_card: view(
    'Current weather at one airport: temperature, conditions and wind.',
    weatherCardSchema,
    WeatherCardComponent,
    { followUp: false },
  ),
  flight_status: view(
    'The status of one flight: route, scheduled and estimated times, and gate.',
    flightStatusSchema,
    FlightStatusComponent,
    { followUp: false },
  ),
  departures_board: view(
    'A list of the next departures from one airport.',
    departuresBoardSchema,
    DeparturesBoardComponent,
    { followUp: false },
  ),
  airport_info: view(
    'Facts about one airport: name, city, elevation and runways.',
    airportInfoSchema,
    AirportInfoComponent,
    { followUp: false },
  ),
});
// #endregion

// #region chat-wiring
@Component({
  selector: 'app-decisions',
  standalone: true,
  imports: [ChatComponent, ChatDebugComponent, ExampleChatLayoutComponent, OfferedPanelComponent],
  styles: `
    /* The debug panel publishes its measured size; keep the example clear of it. */
    example-chat-layout {
      box-sizing: border-box;
      padding-left: var(--tplane-chat-debug-claim-left, 0px);
      padding-right: var(--tplane-chat-debug-claim-right, 0px);
      padding-bottom: var(--tplane-chat-debug-claim-bottom, 0px);
    }
    :host-context([data-threadplane-chat-debug]) .open-debug { display: none; }
  `,
  template: `
    <example-chat-layout example="langgraph/decisions"
      title="Model decisions"
      description="A decision model picks which components the assistant may show. All data is sample data."
    >
      <button headerActions type="button" [disabled]="agent.status() === 'running'"
        (click)="newConversation(conversation)">New conversation</button>
      <button headerActions type="button" class="open-debug" aria-label="Open chat devtools"
        (click)="debug.setOpen(true)">Devtools</button>
      <chat placeholder="Ask about weather, a flight or an airport…" #conversation [welcomeDisabled]="true" main [agent]="agent" [clientTools]="clientTools">
        <p chatFooterStatus role="status" class="example-submission-status">{{ agent.status() === 'running' ? 'Receiving response…' : agent.error() ? 'Response failed. Try again.' : 'Ready.' }}</p>
      </chat>
      <app-offered-panel sidebar [decisions]="agent.decisions()" [catalog]="catalog" />
    </example-chat-layout>
    <chat-debug #debug [agent]="agent" launcher="none" [closeOnOutsideClick]="false" />
  `,
})
export class DecisionsComponent {
  protected newConversation(conversation: ChatComponent): void {
    if (this.agent.status() === 'running') return;
    this.agent.switchThread(null);
    conversation.clearDraft();
  }

  protected readonly agent = injectAgent(DECISIONS_AGENT_REF);
  protected readonly clientTools = clientTools;
  /** The component names, in the order the model is told about them. */
  protected readonly catalog = [
    'weather_card',
    'flight_status',
    'departures_board',
    'airport_info',
  ] as const;
}
// #endregion

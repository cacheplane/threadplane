import { useId } from 'react';
import '../../../styles/chat-guide-figure.css';

export type ChatGuideExample =
  | 'dashboard'
  | 'messages'
  | 'models'
  | 'checkpoint'
  | 'suggestions'
  | 'layouts'
  | 'sidebar'
  | 'palette'
  | 'trips'
  | 'upgrade'
  | 'gate'
  | 'booking'
  | 'versions';

export function ChatGuideFigure({
  framework,
  example,
}: {
  framework: 'angular' | 'react';
  example: ChatGuideExample;
}) {
  const filter = useId();
  const angular = framework === 'angular';
  function screenshot(
    file: string,
    width: number,
    height: number,
    alt: string,
    mobile?: { width: number; height: number }
  ) {
    const src = `/screenshots/chat-guides/${framework}-${file}.webp`;
    const image = (
      <img
        src={src}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        alt={alt}
      />
    );
    return (
      <a className="chat-guide-shot" href={src} target="_blank" rel="noopener">
        {mobile ? (
          <picture>
            <source
              media="(max-width: 580px)"
              srcSet={`/screenshots/chat-guides/${framework}-${file}-mobile.webp`}
              width={mobile.width}
              height={mobile.height}
            />
            {image}
          </picture>
        ) : (
          image
        )}
        <span className="sr-only">Open full-size screenshot in a new tab</span>
      </a>
    );
  }

  switch (example) {
    case 'upgrade':
      return (
        <div className="chat-guide-pair">
          <figure>
            <figcaption>Seattle · Original thread</figcaption>
            {screenshot(
              'upgrade-seattle',
              872,
              1096,
              'Seattle still has two messages about the ferry from Bainbridge Island.'
            )}
          </figure>
          <figure>
            <figcaption>Portland · After switching back</figcaption>
            {screenshot(
              'upgrade-portland',
              872,
              1096,
              'Portland has four messages, including the follow-up and the 8:20 AM train departure.'
            )}
          </figure>
        </div>
      );
    case 'gate':
      return (
        <div className="chat-guide-pair">
          <figure>
            <figcaption>The traveler picks four seats</figcaption>
            {screenshot(
              'gate-b4',
              872,
              720,
              'The slider and data model show four seats for AS 204 at gate B4.'
            )}
          </figure>
          <figure>
            <figcaption>The agent updates the gate</figcaption>
            {screenshot(
              'gate-c8',
              872,
              720,
              'The gate is now C8. The slider and data model still show four seats.'
            )}
          </figure>
        </div>
      );
    case 'models':
      return (
        <div className="chat-guide-pair">
          <figure>
            <figcaption>Move to Careful</figcaption>
            {screenshot(
              'models',
              872,
              792,
              'Careful has keyboard focus. Fast is still checked and the draft asks about the food carts.'
            )}
          </figure>
          <figure>
            <figcaption>Press Enter</figcaption>
            {screenshot(
              'careful',
              872,
              792,
              'The trigger shows Careful, the value below the draft is careful and the question is still unsent.'
            )}
          </figure>
        </div>
      );
    case 'checkpoint':
      return (
        <div className="chat-guide-checkpoint">
          {screenshot(
            'checkpoint',
            1160,
            angular ? 960 : 1520,
            angular
              ? 'Selecting One traveler in the timeline compares it with the newer checkpoint. The seat count goes from two to one.'
              : 'The State tab compares the selected checkpoint to current state. The seat count increased from one to two.'
          )}
        </div>
      );
    case 'suggestions':
      return (
        <div className="chat-guide-pair">
          <figure>
            <figcaption>Choose Directions</figcaption>
            {screenshot(
              'draft',
              868,
              812,
              'The Directions suggestion fills the composer with “How do I get there?” The conversation still has two messages.'
            )}
          </figure>
          <figure>
            <figcaption>Edit and send</figcaption>
            {screenshot(
              'sent',
              868,
              812,
              'The user adds Powell’s Books as the starting point and the assistant gives walking directions.'
            )}
          </figure>
        </div>
      );
    case 'messages':
      return screenshot(
        'messages',
        1644,
        1120,
        'The completed answer shows boarding at 2:40 PM and departure at 3:20 PM in a table. The composer holds an unsent follow-up about arriving at 2:15 PM.',
        { width: 792, height: 1068 }
      );
    case 'sidebar':
      return (
        <div className="chat-guide-pair chat-guide-layouts">
          <figure>
            <figcaption>Beside the itinerary</figcaption>
            {screenshot(
              'sidebar',
              1676,
              900,
              'The Portland itinerary takes up half the page. A question about lunch is in the chat composer on the right.'
            )}
          </figure>
          <figure>
            <figcaption>Full screen</figcaption>
            {screenshot(
              'sidebar-mobile',
              788,
              900,
              'On a phone, the same draft stays in the full-width chat. Close is in the top right.'
            )}
          </figure>
        </div>
      );
    case 'layouts':
      return (
        <div className="chat-guide-pair chat-guide-layouts">
          <figure>
            <figcaption>Expanded sidenav</figcaption>
            {screenshot(
              'sidenav',
              1676,
              898,
              'The saved trips sit beside the Portland conversation. A question about lunch is still in the composer.'
            )}
          </figure>
          <figure>
            <figcaption>Drawer</figcaption>
            {screenshot(
              'drawer',
              788,
              898,
              'On a phone the trip list opens over the same conversation, with a scrim behind it.'
            )}
          </figure>
        </div>
      );
    case 'palette':
      return screenshot(
        'ocean',
        1908,
        1320,
        'Ocean selected in the theme picker. The chat compares two flight times in a table and the composer still has a draft about fares.'
      );
    case 'trips':
      return screenshot(
        'trips',
        1916,
        1140,
        'Portland weekend open beside the saved trips. The itinerary is in the transcript and “Where should we eat on Sunday?” is still in the composer.'
      );
    case 'dashboard':
      return (
        <figure
          className="chat-overview chat-guide-dashboard"
          aria-label="Airline operations dashboard"
        >
          <div className="qs-bar">
            <fieldset>
              <legend className="sr-only">Disruption filter</legend>
              <label>
                <input type="radio" name={filter} defaultChecked />
                All flights
              </label>
              <label>
                <input type="radio" name={filter} value="cancelled" />
                Cancelled only
              </label>
            </fieldset>
          </div>
          <div className="chat-guide-boards">
            {screenshot(
              'airline-board',
              1408,
              1458,
              'Four metrics, an on-time trend and flights by airline above five recent delays and cancellations.'
            )}
            {screenshot(
              'cancelled-flights',
              1408,
              1290,
              'The same metrics and charts above the three cancelled flights AA456, UA204 and UA640.'
            )}
          </div>
        </figure>
      );
    case 'booking':
      return (
        <div className="chat-guide-pair">
          <figure>
            <figcaption>Waiting for approval</figcaption>
            {screenshot(
              'approval',
              912,
              angular ? 568 : 744,
              'A request for a table for two at 7pm with Confirm booking and Don’t book actions.'
            )}
          </figure>
          <figure>
            <figcaption>After confirmation</figcaption>
            {screenshot(
              'confirmation',
              912,
              angular ? 436 : 470,
              'The approval is recorded above the assistant’s confirmation of the 7pm booking.'
            )}
          </figure>
        </div>
      );
    case 'versions':
      return (
        <div className="chat-guide-pair">
          <figure>
            <figcaption>Version 1 · Sunny</figcaption>
            {screenshot(
              'sunny',
              892,
              934,
              'The sunny plan includes a riverside walk and a follow-up about lunch at Midtown Beer Garden.'
            )}
          </figure>
          <figure>
            <figcaption>Version 2 · Rainy</figcaption>
            {screenshot(
              'rainy',
              892,
              934,
              'The edited plan visits Powell’s Books and the Portland Art Museum. There is no lunch question on this branch.'
            )}
          </figure>
        </div>
      );
  }
}

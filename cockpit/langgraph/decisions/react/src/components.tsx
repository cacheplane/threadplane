import type {
  AirportInfoProps,
  DeparturesBoardProps,
  FlightStatusProps,
  ShownComponent,
  WeatherCardProps,
} from './tools';

/** Current weather at one airport. */
export function WeatherCard({ airport, temperatureC, conditions, windKts }: Readonly<WeatherCardProps>) {
  return (
    <div className="decision-card" data-component="weather_card">
      <div className="decision-card__title">{airport}</div>
      <div className="decision-card__big">{temperatureC}°C</div>
      <div className="decision-card__sub">{conditions}</div>
      <div className="decision-card__sub">Wind {windKts} kt</div>
    </div>
  );
}

/** The status of one flight. */
export function FlightStatus({ flight, origin, destination, scheduled, estimated, gate }: Readonly<FlightStatusProps>) {
  return (
    <div className="decision-card" data-component="flight_status">
      <div className="decision-card__title">{flight}</div>
      <div className="decision-card__big">{origin} → {destination}</div>
      <dl className="decision-card__meta">
        <div><dt>Scheduled</dt><dd>{scheduled}</dd></div>
        <div><dt>Estimated</dt><dd>{estimated}</dd></div>
        <div><dt>Gate</dt><dd>{gate}</dd></div>
      </dl>
    </div>
  );
}

/** The next departures from one airport. */
export function DeparturesBoard({ airport, departures }: Readonly<DeparturesBoardProps>) {
  return (
    <div className="decision-card" data-component="departures_board">
      <div className="decision-card__title">Departures from {airport}</div>
      <ul className="decision-card__rows">
        {departures.map((departure, index) => (
          <li key={index}>
            <span className="decision-card__flight">{departure.flight}</span>
            <span>{departure.destination}</span>
            <span className="decision-card__time">{departure.time}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Facts about one airport. */
export function AirportInfo({ code, name, city, elevationFt, runways }: Readonly<AirportInfoProps>) {
  return (
    <div className="decision-card" data-component="airport_info">
      <div className="decision-card__big">{code}</div>
      <div className="decision-card__title">{name}</div>
      <div className="decision-card__sub">{city}</div>
      <dl className="decision-card__meta">
        <div><dt>Elevation</dt><dd>{elevationFt} ft</dd></div>
        <div><dt>Runways</dt><dd>{runways}</dd></div>
      </dl>
    </div>
  );
}

/** The component a tool call displayed. */
export function ShownComponentView({ entry }: { readonly entry: ShownComponent }) {
  switch (entry.component) {
    case 'weather_card': return <WeatherCard {...entry.props} />;
    case 'flight_status': return <FlightStatus {...entry.props} />;
    case 'departures_board': return <DeparturesBoard {...entry.props} />;
    case 'airport_info': return <AirportInfo {...entry.props} />;
  }
}

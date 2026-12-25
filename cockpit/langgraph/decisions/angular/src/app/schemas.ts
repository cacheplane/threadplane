/**
 * Zod schemas for the four view components the decision model chooses from.
 * Each matches the parameters the Python graph's tests expect, field for field.
 */
import { z } from 'zod/v4';

/** Schema for the `weather_card` view tool. */
export const weatherCardSchema = z.object({
  airport: z.string(),
  temperatureC: z.number(),
  conditions: z.string(),
  windKts: z.number(),
});

/** Schema for the `flight_status` view tool. */
export const flightStatusSchema = z.object({
  flight: z.string(),
  origin: z.string(),
  destination: z.string(),
  scheduled: z.string(),
  estimated: z.string(),
  gate: z.string(),
});

/** Schema for the `departures_board` view tool. */
export const departuresBoardSchema = z.object({
  airport: z.string(),
  departures: z.array(
    z.object({
      flight: z.string(),
      destination: z.string(),
      time: z.string(),
    }),
  ),
});

/** Schema for the `airport_info` view tool. */
export const airportInfoSchema = z.object({
  code: z.string(),
  name: z.string(),
  city: z.string(),
  elevationFt: z.number(),
  runways: z.number(),
});

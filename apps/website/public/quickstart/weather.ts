import {
  createFakeAgentSession,
  type FakeAgentSession,
} from '@threadplane/core/testing';

export const question = 'Will I need a jacket in Portland?';
const choice = { id: 'city', message: 'Which city are you visiting?' };
type City = 'Portland' | 'Bend';
interface WeatherTools {
  lookup_city: { args: { city: City }; result: string };
  get_weather: { args: { city: City; day: string }; result: number };
}

function forecast(city: City, turn: number) {
  const calls = [
    {
      id: 'city-' + turn,
      name: 'lookup_city',
      args: { city },
      status: 'complete',
      result: city + ', OR',
    },
    {
      id: 'weather-' + turn,
      name: 'get_weather',
      args: { city, day: 'Saturday' },
      status: 'complete',
      result: city === 'Portland' ? 64 : 55,
    },
  ] as const;
  const row = {
    role: 'assistant',
    content: '',
    toolCallIds: calls.map((tool) => tool.id),
  } as const;
  const answer =
    city === 'Portland'
      ? 'Bring a light jacket for your morning walk in Portland.'
      : 'Pack a warm layer for the afternoon in Bend.';
  return { calls, row, answer };
}

async function checkWeather(
  fake: FakeAgentSession<WeatherTools>,
  city: City
): Promise<'aborted' | 'success'> {
  const stoppedAt = fake.stopCount;
  const stopped = () => fake.disposed || fake.stopCount !== stoppedAt;
  fake.setStatus('running');
  await new Promise((resolve) => setTimeout(resolve, 1400));
  if (stopped()) return 'aborted';

  const { toolCalls, messages } = fake.session.getSnapshot();
  const { calls, row, answer } = forecast(city, messages.length);
  fake.set({
    toolCalls: [...toolCalls, ...calls],
    messages: [...messages, row],
  });
  const stream = fake.stream();
  for (const word of answer.match(/\S+\s*/g) ?? []) {
    if (stopped()) return 'aborted';
    stream.append(word);
    await new Promise((resolve) => setTimeout(resolve, 160));
  }
  const outcome = stopped() ? 'aborted' : 'success';
  stream.complete(outcome);
  return outcome;
}

/** One local session per chat. No network connection or model key required. */
export function createWeatherSession({ askCity = false, replay = false } = {}) {
  if (askCity) {
    return createFakeAgentSession<WeatherTools>({
      messages: [{ role: 'user', content: 'What should I pack for Saturday?' }],
      interrupts: [choice],
      onResume([answer], fake) {
        return checkWeather(
          fake,
          answer.value === 'Bend' ? 'Bend' : 'Portland'
        );
      },
      onSubmit(_, fake) {
        fake.setInterrupts([{ ...choice, id: 'city-' + fake.submits.length }]);
        return 'paused';
      },
    }).session;
  }

  const { calls, row, answer } = forecast('Portland', 0);
  return createFakeAgentSession<WeatherTools>({
    messages: replay
      ? []
      : [
          { role: 'user', content: question },
          row,
          { role: 'assistant', content: answer },
        ],
    toolCalls: replay ? [] : calls,
    onSubmit: (_, fake) => checkWeather(fake, 'Portland'),
  }).session;
}

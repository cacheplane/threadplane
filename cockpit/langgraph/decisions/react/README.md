# React model-decisions cockpit

This React app shares the Python `decisions` assistant with Angular. The browser declares four view components as client tools: `weather_card`, `flight_status`, `departures_board` and `airport_info`. Before the chat model runs, a decision model (which reads its key from the `TYPESAFE_API_KEY` environment variable on the server) picks which of them the run may offer, and the graph records that choice in the `decisions` state key. All data is sample data.

Native React `Chat` observes one confirmed application-owned session with `useAgent`. Each component tool is terminal (`followUp: false`): its handler checks the arguments and adds the component to the Components section, so the component is the answer. The Offered panel reads the newest `choose-components` record from the session's `decisions` and shows, for each component, the probability the decision model gave it and whether it was offered. When the decision abstained or failed, every component was offered.

Thread creation and execution use zero SDK retries. Stop, failures, uncertain creation, unexpected root pauses, unknown tools, and unresolved tool observations require New conversation. Page exit disposes the owner. A new conversation clears the components and the transcript.

Use `npx nx build cockpit-langgraph-decisions-react`, `npx nx test cockpit-langgraph-decisions-react`, and `npx nx lint cockpit-langgraph-decisions-react`.

The isolated build consumes local packages and checks strict installed declarations and emitted modules. No npm publication is implied. Assets use `/langgraph/decisions/react/`.

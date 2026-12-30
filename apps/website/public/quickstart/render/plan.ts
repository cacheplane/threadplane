function stop(time: string, name: string) {
  return {
    type: 'Stop',
    props: { time, name },
    on: { press: { action: 'choose', params: { name } } },
  };
}

export const plan = {
  root: 'day',
  elements: {
    day: {
      type: 'Day',
      props: { title: 'Saturday in Portland' },
      children: ['garden', 'books'],
    },
    garden: stop('9:00 AM', 'Japanese Garden'),
    books: stop('12:00 PM', 'Powell’s Books'),
  },
};

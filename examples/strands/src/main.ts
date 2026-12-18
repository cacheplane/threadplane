import { read, subscribe } from './approval';
const root = document.querySelector('meeting-app')!;
const status = document.createElement('p');
status.role = 'status';
const actions = document.createElement('div');
root.append(status, actions);
function render() {
  const view = read();
  status.textContent = view.message;
  actions.replaceChildren(
    ...view.actions.map((a) => {
      const button = document.createElement('button');
      button.textContent = a.label;
      button.onclick = a.run;
      return button;
    })
  );
}
subscribe(render);
render();

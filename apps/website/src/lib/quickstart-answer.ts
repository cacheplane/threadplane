export const COFFEE_QUESTION = 'What will coffee cost our group?';

export const COFFEE_REPLY = `Let’s budget **$4 per cup**.

\`\`\`answer-ui-v1
function Answer() {
  const [cups, setCups] = useState(2)
  return (
    <stack>
      <input type="range"
        label="Coffees"
        min={1} max={8}
        value={cups}
        onChange={setCups} />
      <metric label="Total"
        value={"$" + cups * 4} />
    </stack>
  )
}
\`\`\``;

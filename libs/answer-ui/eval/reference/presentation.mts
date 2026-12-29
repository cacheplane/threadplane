export const presentation: Record<string, string[]> = {
  'css-wrap': [
    `The three gaps take **36 px**. Four cards need 592 px plus those gaps, or **628 px** in all. Your container is 4 px short.

\`\`\`answer-ui-v1
function Answer() {
  const [width, setWidth] = useState(624)
  const required = 4 * 148 + 3 * 12
  return <stack>
    <input type="range" label="Content width" min={600} max={650} step={1} value={width} display={width + " px"} onChange={setWidth} />
    <grid columns={2}>
      <metric label="Cards in first row" value={width >= required ? 4 : 3} />
      <metric label="Extra width needed" value={Math.max(0, required - width) + " px"} />
    </grid>
  </stack>
}
\`\`\``,
    '622',
    `\`\`\`answer-ui-v1
function Answer() {
  const [width, setWidth] = useState(621)
  return <stack>
    <input type="range" label="Content width" min={610} max={634} step={1} value={width} display={width + " px"} onChange={setWidth} />
    <metric label="Cards in first row" value={width >= 4 * 148 + 3 * 10 ? 4 : 3} />
  </stack>
}
\`\`\``,
  ],
};

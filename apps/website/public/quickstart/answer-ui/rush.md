Prints cost **$2 each**. Rush pickup adds **$18**.

```answer-ui-v1
function Answer() {
  const [copies, setCopies] = useState(30)
  const [rush, setRush] = useState(false)
  const cost = copies * 2 + (rush ? 18 : 0)
  return (
    <stack>
      <input type="range" label="Copies"
        min={10} max={100} step={5}
        value={copies} onChange={setCopies} />
      <input type="checkbox" label="Ready tomorrow"
        checked={rush} onChange={setRush} />
      <metric label="Printing" value={"$" + cost} />
    </stack>
  )
}
```

Standard pickup takes **three days**.

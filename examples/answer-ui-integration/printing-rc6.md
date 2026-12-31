Two dollars a copy, and eighteen more if you need them tomorrow.

```answer-ui-v1
function Answer() {
  const [copies, setCopies] = useState(30)
  const [rush, setRush] = useState(false)
  const cost = copies * 2 + (rush ? 18 : 0)
  return (
    <stack>
      <input type="range" label="Copies" min={10} max={100} step={5} value={copies} display={copies + " copies"} onChange={setCopies} />
      <input type="checkbox" label="Ready tomorrow" checked={rush} onChange={setRush} />
      <metric label="Printing" value={"$" + cost} />
    </stack>
  )
}
```

Order ten first if you want to see a proof.

Look at **p95 latency** in milliseconds.

```answer-ui-v1
function Answer() {
  const [hit, setHit] = useState(true)
  return (
    <stack>
      <input type="checkbox" label="Cache hit"
        checked={hit} onChange={setHit} />
      <chart kind="bar" label="Request time"
        unit="ms" labels={["Before", "After"]}
        values={[240, hit ? 60 : 260]} />
    </stack>
  )
}
```

A miss adds a **20 ms** lookup.

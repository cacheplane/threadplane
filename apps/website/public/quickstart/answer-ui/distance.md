At **six minutes per kilometer**, 10 km takes an hour.

```answer-ui-v1
function Answer() {
  const [km, setKm] = useState(10)
  return (
    <stack>
      <input type="range" label="Kilometers"
        min={1} max={21}
        value={km} onChange={setKm} />
      <metric label="Minutes" value={km * 6} />
    </stack>
  )
}
```

Allow extra time for breaks.

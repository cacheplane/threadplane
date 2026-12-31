Compare **two distances**.

```answer-ui-v1
function Answer() {
  const [km, setKm] = useState(10)
  return <input type="range" label="Distance A"
    min={1} max={21} value={km}
    onChange={setKm} />
}
```

Now set the **second distance**.

```answer-ui-v1
function Answer() {
  const [km, setKm] = useState(10)
  return <input type="range" label="Distance B"
    min={1} max={21} value={km}
    onChange={setKm} />
}
```

Each distance is independent.

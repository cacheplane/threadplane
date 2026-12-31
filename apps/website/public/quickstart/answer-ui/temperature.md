Each degree Celsius adds **1.8°F**.

```answer-ui-v1
function Answer() {
  const [c, setC] = useState(20)
  return (
    <stack>
      <input type="range" label="Celsius"
        min={0} max={100} step={5}
        value={c} onChange={setC} />
      <metric label="Fahrenheit"
        value={c * 9 / 5 + 32 + "°F"} />
    </stack>
  )
}
```

Water freezes at **32°F**.

Start with **three people** on Basic.

```answer-ui-v1
function Answer() {
  const [n, setN] = useState(3)
  return (
    <stack>
      <input type="range" label="People"
        min={1} max={10}
        value={n} onChange={setN} />
      <metric label="Monthly" value={"$" + n * 8} />
      <button disabled={n === 3}
        onPress={() => setN(3)}>Reset to 3</button>
    </stack>
  )
}
```

Basic costs **$8 per person**.

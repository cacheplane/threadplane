**Basic** costs $8 per person. **Pro** costs $12.

```answer-ui-v1
function Answer() {
  const [plan, setPlan] = useState("Basic")
  const [n, setN] = useState(3)
  const rate = plan === "Pro" ? 12 : 8
  return (
    <stack>
      <choice label="Plan"
        options={["Basic", "Pro"]}
        value={plan} onChange={setPlan} />
      <input type="range" label="People"
        min={1} max={10}
        value={n} onChange={setN} />
      <metric label="Monthly"
        value={"$" + n * rate} />
    </stack>
  )
}
```

Prices exclude tax.

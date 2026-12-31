Compare **monthly** costs.

```answer-ui-v1
function Answer() {
  const [n, setN] = useState(3)
  return (
    <stack>
      <input type="range" label="People"
        min={1} max={10}
        value={n} onChange={setN} />
      <table label="Monthly cost"
        columns={["Plan", "Cost"]}
        rows={[["Basic", "$" + n * 8],
          ["Pro", "$" + n * 12]]} />
    </stack>
  )
}
```

Basic is **$8** per person. Pro is **$12**.

```answer-ui-v1
function Answer() {
  const [count, setCount] = useState(10)
  return <stack>
    <input type="range" label="Samples" min={0} max={99999999} step={1} value={count} onChange={setCount} />
    <metric label="Pairs" value={count * 2} />
  </stack>
}
```

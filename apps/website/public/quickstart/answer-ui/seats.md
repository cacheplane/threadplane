Seats cost **$15 each**.

```answer-ui-v1
function Answer() {
  const [n, setN] = useState(4)
  return (
    <stack>
      <input type="range" label="Seats"
        min={1} max={8} step={1}
        value={n} onChange={setN} />
      <metric label="Cost" value={"$" + n * 15} />
    </stack>
  )
}
```

The room seats **eight**.

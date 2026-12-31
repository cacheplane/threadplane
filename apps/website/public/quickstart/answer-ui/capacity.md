The room holds **50 people**.

```answer-ui-v1
function Answer() {
  const [n, setN] = useState(32)
  return (
    <stack>
      <input type="range" label="Reserved"
        min={0} max={50}
        value={n} onChange={setN} />
      <metric label="Available" value={50 - n} />
    </stack>
  )
}
```

Bookings close on Friday.

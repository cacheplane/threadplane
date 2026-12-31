Shipping costs **$3 per parcel**.

```answer-ui-v1
function Answer() {
  const [n, setN] = useState(2)
  return (
    <stack>
      <input type="range" label="Parcels"
        min={1} max={8}
        value={n} onChange={setN} />
      <metric label="Shipping" value={"$" + n * 3} />
    </stack>
  )
}
```

Delivery takes **two days**.

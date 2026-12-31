Prints cost **$2 each**.

```answer-ui-v1
function Answer() {
  const [copies, setCopies] = useState(30)
  return (
    <stack>
      <input type="range" label="Copies"
        min={10} max={100} step={5}
        value={copies} onChange={setCopies} />
      <metric label="Printing"
        value={"$" + copies * 2} />
    </stack>
  )
}
```

Standard pickup takes **three days**.

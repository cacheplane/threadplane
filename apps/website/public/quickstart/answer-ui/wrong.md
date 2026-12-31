A box holds **six mugs**.

```answer-ui-v1
function Answer() {
  const [n, setN] = useState(13)
  return (
    <stack>
      <input type="range" label="Mugs"
        min={1} max={30}
        value={n} onChange={setN} />
      <metric label="Boxes"
        value={Math.floor(n / 6)} />
    </stack>
  )
}
```

Count a partially filled box as a whole box.

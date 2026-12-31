The drive holds **64 GB**.

```answer-ui-v1
function Answer() {
  const [gb, setGb] = useState(48)
  return (
    <stack>
      <input type="range" label="Files (GB)"
        min={0} max={64} step={4}
        value={gb} onChange={setGb} />
      <meter kind="dial" label="Storage"
        max={64} value={gb} unit="GB" />
    </stack>
  )
}
```

The dial shows used space.

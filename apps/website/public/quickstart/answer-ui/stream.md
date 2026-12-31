The connection sends **4 MB per second**.

```answer-ui-v1
function Answer() {
  const [mb, setMb] = useState(40)
  return (
    <stack>
      <input type="range" label="File size (MB)"
        min={4} max={80} step={4}
        value={mb} onChange={setMb} />
      <metric label="Seconds" value={mb / 4} />
    </stack>
  )
}
```

This estimate excludes connection setup.

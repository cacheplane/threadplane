Reserve **6,000 tokens** for the prompt and reply.

```answer-ui-v1
function Answer() {
  const [docs, setDocs] = useState(4)
  const used = 6000 + docs * 2000
  return (
    <stack>
      <input type="range" label="Documents"
        min={1} max={13} value={docs}
        onChange={setDocs} />
      <meter kind="dial" label="Context used"
        value={used} max={32000} />
      <metric label="Remaining"
        value={32000 - used + " tokens"} />
    </stack>
  )
}
```

This assumes **2,000 tokens** per document.

The API can skip the database.

```answer-ui-v1
function Answer() {
  const [i, setI] = useState(0)
  return (
    <sequence label="Cache hit"
      actors={["App", "API", "Cache"]}
      messages={[[0, 1, "GET"],
        [1, 2, "Read"],
        [2, 1, "Hit", "reply"],
        [1, 0, "200", "reply"]]}
      mark={i} onMark={setI} />
  )
}
```

The API returns the cached value.

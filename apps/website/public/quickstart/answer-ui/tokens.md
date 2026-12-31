Select a part of the command.

```answer-ui-v1
function Answer() {
  const [i, setI] = useState(0)
  return (
    <tokens label="Create a branch"
      parts={[["git ", "Run Git"],
        ["switch ", "Change branches"],
        ["-c ", "Create a branch"],
        ["docs", "New branch name"]]}
      mark={i} onMark={setI} />
  )
}
```

The name of the new branch is **docs**.

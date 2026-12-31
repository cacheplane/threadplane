You have **eight hours** for the release.

```answer-ui-v1
function Answer() {
  const [hours, setHours] = useState([4, 3, 1])
  return (
    <chart kind="bar" label="Release day"
      labels={["Build", "Test", "Ship"]}
      values={hours} unit="h" total={8}
      step={0.5}
      onChange={(i, v, all) => setHours(all)} />
  )
}
```

Keep some time for **testing** before you ship.

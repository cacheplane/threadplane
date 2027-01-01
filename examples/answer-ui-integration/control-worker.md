```answer-ui-v1
function Answer() {
  const [count, setCount] = useState(10)
  const [pack, setPack] = useState("Single")
  const [proof, setProof] = useState(false)
  const copies = count * (pack === "Pair" ? 2 : 1)
  return <stack>
    <input type="range" label="Samples" min={0} max={99999999} step={1} value={count} onChange={setCount} />
    <select label="Pack" options={["Single", "Pair"]} value={pack} onChange={setPack} />
    <input type="checkbox" label="Proof" checked={proof} onChange={setProof} />
    <metric label="Copies" value={copies + (proof ? 1 : 0)} />
  </stack>
}
```

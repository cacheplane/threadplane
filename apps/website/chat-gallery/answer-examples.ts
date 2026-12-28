export const answers = {
  context: `function Answer() {
  const [docs, setDocs] = useState(4)
  const [size, setSize] = useState(2000)
  const budget = 32000
  const used = 6000 + docs * size
  const left = budget - used
  return (
    <stack>
      <input type="range" label="Documents"
        min={1} max={12} value={docs}
        onChange={setDocs} />
      <input type="range" label="Tokens per document"
        min={500} max={4000} step={500}
        value={size} onChange={setSize} />
      <meter kind="dial" label="Context used"
        value={Math.min(used, budget)} max={budget} />
      <metric label={left < 0 ? "Over by" : "Remaining"}
        value={Math.abs(left) + " tokens"}
        detail="6,000 reserved for prompt and reply" />
    </stack>
  )
}`,
  savings: `function Answer() {
  const [monthly, setMonthly] = useState(90)
  const months = Math.ceil((2500 - 650) / monthly)
  return (
    <stack>
      <input type="range" label="Monthly deposit ($)"
        min={10} max={300} step={10}
        value={monthly} onChange={setMonthly} />
      <metric label="Time to $2,500"
        value={months + " months"}
        detail="$650 saved · No interest" />
    </stack>
  )
}`,
  chart: `function Answer() {
  const [hours, setHours] = useState([4, 3, 1])
  return (
    <chart kind="bar" label="An eight-hour day"
      labels={["Build", "Review", "Plan"]}
      values={hours} unit="h" total={8} step={0.5}
      onChange={(i, v, all) => setHours(all)} />
  )
}`,
  sequence: `function Answer() {
  const [step, setStep] = useState(0)
  return (
    <sequence label="A slider change"
      actors={["Browser", "Worker"]}
      messages={[
        [0, 1, "setMonthly(150)"],
        [1, 1, "Math.ceil(1850 / 150)"],
        [1, 0, "13 months", "reply"]
      ]}
      mark={step} onMark={setStep} />
  )
}`,
  compass: `function Answer() {
  const [from, setFrom] = useState(300)
  return (
    <stack>
      <input type="range" label="Wind from (°)"
        min={0} max={350} step={10}
        value={from} onChange={setFrom} />
      <compass label="Runway wind"
        strips={[[60, "06/24"], [150, "15/33"]]}
        winds={[[from, 15, 25]]} parts />
    </stack>
  )
}`,
} as const;

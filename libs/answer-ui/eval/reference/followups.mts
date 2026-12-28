const block = (source: string) => '```answer-ui-v1\n' + source + '\n```';

const entries = `  const inserts = [[7, "Oak"], [4, "Ash"], [7, "Elm"]]
  const captions = inserts.map(pair => "ID " + pair[0] + " · " + pair[1])
  const rows = inserts.slice(0, step + 1).reduce((items, next) => {
    const found = items.findIndex(pair => pair[0] === next[0])
    if (found === -1) return [...items, next]
    if (policy === "Keep first") return items
    return items.map((pair, i) => i === found ? next : pair)
  }, [])
  const row = rows.findIndex(pair => pair[0] === inserts[step][0])`;

const cardControls = `    <input type="range" label="Gap" min={0} max={40} step={1} value={gap} display={gap + " px"} onChange={setGap} />
    <metric label="Card width" value={Number(width.toFixed(2)) + " px"} />`;

export const followups: Record<string, string[]> = {
  'harbor-02': [
    'A `Map` keeps one name per ID. The third call replaces **Oak** with **Elm** at ID 7. That key keeps its place ahead of ID 4, leaving two entries.\n\n' +
    block(`function Answer() {
  const [step, setStep] = useState(0)
  const policy = "Keep last"
${entries}
  return <stack>
    <player label="Insert" step={step} captions={captions} onChange={setStep} />
    <table columns={["ID", "Name"]} rows={rows} mark={row} />
  </stack>
}`),
    '[7, 4]',
    block(`function Answer() {
  const [step, setStep] = useState(2)
  const [policy, setPolicy] = useState("Keep last")
${entries}
  return <stack>
    <choice label="Duplicate ID" options={["Keep last", "Keep first"]} value={policy} onChange={setPolicy} />
    <player label="Insert" step={step} captions={captions} onChange={setStep} />
    <table columns={["ID", "Name"]} rows={rows} mark={row} />
  </stack>
}`),
  ],
  'grove-03': [
    block(`function Answer() {
  const [gap, setGap] = useState(20)
  const width = (640 - 2 * gap) / 3
  return <stack>
${cardControls}
  </stack>
}`),
    '192 px',
    'A gap sits between each pair of neighbors. Three cards have two gaps and four cards have three. Subtract those gaps from 640 px, then divide the remaining width equally.\n\n' +
    block(`function Answer() {
  const [gap, setGap] = useState(32)
  const [cards, setCards] = useState("3")
  const count = Number(cards)
  const width = (640 - (count - 1) * gap) / count
  return <stack>
    <choice label="Cards" options={["3", "4"]} value={cards} onChange={setCards} />
${cardControls}
  </stack>
}`),
  ],
};

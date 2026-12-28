const fence = (language: string, source: string) =>
  '```' + language + '\n' + source.trim() + '\n```';
const example = (intro: string, source: string) =>
  intro + '\n\n' + fence('answer-ui-v1', source);

const bounds = (test: 'i < length' | '0 <= i && i <= length', start: number) =>
  `function Answer() {
  const [i, setI] = useState(${start})
  const [length, setLength] = useState(3)
  const rows = [
    ["${test}", String(${test})],
    ["0 <= i && i < length", String(0 <= i && i < length)]
  ]
  return <stack>
    <input type="number" label="Index i" step={1} value={i} onChange={setI} />
    <input type="number" label="Array length" min={0} max={8} step={1} value={length} onChange={setLength} />
    <table label={length === 0 ? "Empty array" : "Last valid index " + (length - 1)} columns={["Check", "Result"]} rows={rows} />
  </stack>
}`;

export const programming: Record<string, string[]> = {
  'conversation-routing-01': ['4', '3'],
  'capability-selection-01': [
    example(
      'Let **Map key** come back first. The later reply from the older save overwrites the preview with **Map**. When the replies arrive in submission order, the newer title wins. The preview alone cannot tell you which title was stored.',
      `function Answer() {
  const [first, setFirst] = useState("Map key")
  const titles = ["Map", "Map key"]
  const order = first === "Map key" ? [1, 0] : [0, 1]
  const replies = order.map((i, at) => [at + 1, i + 1, titles[i]])
  return <stack>
    <choice label="First reply" options={["Map key", "Map"]} value={first} onChange={setFirst} />
    <table columns={["Reply", "Revision", "Preview"]} rows={[["Start", "—", "Draft"], ...replies]} />
  </stack>
}`
    ),
    'Map key',
    fence(
      'answer-ui-v1',
      `function Answer() {
  const [first, setFirst] = useState("Map key")
  const titles = ["Map", "Map key"]
  const order = first === "Map key" ? [1, 0] : [0, 1]
  const latest = titles.length - 1
  const replies = order.map((i, at) => {
    const accepted = order.slice(0, at + 1).includes(latest)
    return ["Revision " + (i + 1), titles[i], accepted ? titles[latest] : "Draft"]
  })
  return <stack>
    <choice label="First reply" options={["Map key", "Map"]} value={first} onChange={setFirst} />
    <table label="Preview after each reply" columns={["Reply", "Current", "Latest only"]} rows={[["Start", "Draft", "Draft"], ...replies]} />
  </stack>
}`
    ),
  ],
  'capability-selection-07': [
    example(
      'The checks ran at **450 ms** and **740 ms**. The keys at 120 and 270 ms each cancelled a pending check. The next gap lasted 290 ms, enough for the 180 ms delay to expire. After the last key, nothing cancelled the final check. This replay gives the keypress priority when it lands exactly on a deadline.',
      `function Answer() {
  const [delay, setDelay] = useState(180)
  const keys = [0, 120, 270, 560]
  const rows = keys.map((key, i) => {
    const due = key + delay
    const runs = i === keys.length - 1 || due < keys[i + 1]
    return [key, due, runs ? "Runs" : "Cancelled at " + keys[i + 1] + " ms"]
  })
  return <stack>
    <input type="range" label="Delay" min={100} max={250} step={1} value={delay} display={delay + " ms"} onChange={setDelay} />
    <table columns={["Key (ms)", "Due (ms)", "Outcome"]} rows={rows} />
  </stack>
}`
    ),
    '470,760',
  ],
  'capability-selection-09': [
    fence('answer-ui-v1', bounds('i < length', -1)),
    'No, a positive integer already satisfies `0 <= i`, so both checks depend only on `i < length`.',
    example(
      'The extra `=` admits **one index past the end**. At length 3, both checks accept 2, but only yours accepts 3. For an empty array yours accepts 0 even though there are no elements.',
      bounds('0 <= i && i <= length', 3)
    ),
  ],
  'code-reading-02': [
    example(
      'The answer is **314**. Each call shifts `acc` one decimal place to the left and adds the next digit.',
      `function Answer() {
  const [i, setI] = useState(0)
  const source = [
    "const nums = [3, 1, 4]",
    "const answer = nums.reduce((acc, n) => {",
    "  return acc * 10 + n",
    "}, 0)"
  ]
  const nums = [3, 1, 4]
  const acc = [0, 3, 31, 314]
  const before = i === 0 ? "—" : acc[i - 1]
  const n = i === 0 ? "—" : nums[i - 1]
  const note = i === 0 ? "Start with acc = 0" : before + " × 10 + " + n + " = " + acc[i]
  const line = i === 0 ? 4 : 3
  return <stack>
    <player label="Reduce" step={i} captions={["Seed", "First call", "Second call", "Last call"]} onChange={setI} />
    <code language="js" lines={source} mark={line} notes={[[line, note]]} />
    <cells label="nums" items={nums} index mark={i === 0 ? [] : [i - 1]} onPress={(at) => setI(at + 1)} />
    <facts rows={[["acc before", before], ["Digit n", n], ["acc after", acc[i]]]} />
  </stack>
}`
    ),
    example(
      'Yes, both return **314**. Removing `, 0` makes the first digit the initial `acc`, so the callback count drops from three to two.',
      `function Answer() {
  const [i, setI] = useState(0)
  const source = [
    "const nums = [3, 1, 4]",
    "const answer = nums.reduce((acc, n) => {",
    "  return acc * 10 + n",
    "})"
  ]
  const rows = [
    [0, "0 × 10 + 3 = 3", "Start at 3"],
    [1, "3 × 10 + 1 = 31", "3 × 10 + 1 = 31"],
    [2, "31 × 10 + 4 = 314", "31 × 10 + 4 = 314"]
  ]
  const line = i === 0 ? 4 : 3
  const note = i === 0 ? "No seed here. Take nums[0] as acc." : rows[i][2]
  return <stack>
    <player label="Input" step={i} captions={["Index 0 · digit 3", "Index 1 · digit 1", "Index 2 · digit 4"]} onChange={setI} />
    <table columns={["Index", "With 0", "No seed"]} rows={rows} mark={i} onMark={setI} />
    <code label="Without the seed" language="js" lines={source} mark={line} notes={[[line, note]]} />
  </stack>
}`
    ),
    example(
      'Only `[]` gives different outcomes. The original returns its seed of `0`. Without a seed, `reduce` throws a `TypeError` because there’s no first element to use as `acc`.',
      `function Answer() {
  const [i, setI] = useState(0)
  const nums = [[], [7], [3, 1, 4]][i]
  const digit = (acc, n) => acc * 10 + n
  const seeded = nums.reduce(digit, 0)
  const unseeded = nums.length ? nums.reduce(digit) : ["TypeError", "warn"]
  const rows = [
    ["0", 0, nums.length, seeded],
    ["Omitted", nums.length ? nums[0] : "—", Math.max(0, nums.length - 1), unseeded]
  ]
  return <stack>
    <choice label="nums" options={["[]", "[7]", "[3, 1, 4]"]} value={i} onChange={setI} />
    <table columns={["Seed", "First acc", "Calls", "Result"]} rows={rows} strong={3} />
  </stack>
}`
    ),
    fence(
      'js',
      `let answer = 0
for (const n of nums) {
  answer = answer * 10 + n
}`
    ),
  ],
  'data-shaping-02': [
    example(
      'A duplicate here is a repeated `(desk, day)` pair. The first two rows have different counts, but both land in the same cell. `pivot` can’t choose between 3 and 5.',
      `function Answer() {
  const [i, setI] = useState(0)
  const source = [["A", "Mon", 3], ["A", "Mon", 5], ["B", "Tue", 2]]
  const target = [["A", ["3 and 5", "warn"], ""], ["B", "", 2]]
  return <stack>
    <choice label="Destination" options={["A Mon", "B Tue"]} value={i} onChange={setI} />
    <table label="Source rows" columns={["desk", "day", "books"]} rows={source} mark={i === 0 ? [0, 1] : [2]} />
    <table label="Where the values land" columns={["desk", "Mon", "Tue"]} rows={target} mark={i} />
    <note label={i === 0 ? "Two contributors" : "One contributor"}>{i === 0
      ? "Before adding 3 and 5, check whether the rows cover separate work or one corrects the other."
      : "Only one row supplies a value for B on Tuesday, so that cell gets 2."}</note>
  </stack>
}`
    ),
    example(
      'Desk A recorded **8 books** on Monday, averaging **4 per shift**. Desk B had one Tuesday shift, so both measures give 2. The notebook displays missing values as blanks.',
      `function Answer() {
  const [i, setI] = useState(0)
  const fn = i === 0 ? "sum" : "mean"
  const aggregate = (values) => {
    const total = values.reduce((sum, books) => sum + books, 0)
    return i === 0 ? total : total / values.length
  }
  const rows = [["A", aggregate([3, 5]), ""], ["B", "", aggregate([2])]]
  const source = [
    "out = df.pivot_table(",
    '    index="desk",',
    '    columns="day",',
    '    values="books",',
    '    aggfunc="' + fn + '"',
    ")",
    'out.style.format(na_rep="")'
  ]
  return <stack>
    <choice label="Measure" options={["Total books", "Mean per shift"]} value={i} onChange={setI} />
    <table columns={["desk", "Mon", "Tue"]} rows={rows} />
    <code language="python" lines={source} mark={5} />
  </stack>
}`
    ),
    fence('python', '# Each row represents a separate shift, so sum the book counts for each desk and day.'),
  ],
  'testing-07': [
    example(
      '`total` returns **2** because `0` makes `not x` true. The `break` on line 5 exits the loop before it reaches `3`.',
      `function Answer() {
  const [i, setI] = useState(0)
  const source = [
    "def total(xs):",
    "    n = 0",
    "    for x in xs:",
    "        if not x:",
    "            break",
    "        n += x",
    "    return n"
  ]
  const trace = [
    [2, "Start with n unset", "unset", "unset"],
    [2, "Assign 0 to n", "unset", 0],
    [3, "Take the first item", 2, 0],
    [4, "2 is truthy. Skip the break.", 2, 0],
    [6, "0 + 2 = 2", 2, 2],
    [3, "Take the second item", 0, 2],
    [4, "0 is falsy. Enter the if block.", 0, 2],
    [5, "Exit the loop. The 3 is never read.", 0, 2],
    [7, "Return the partial sum", 0, 2]
  ]
  const [line, note, x, n] = trace[i]
  return <stack>
    <player label="Trace" step={i} count={trace.length} onChange={setI} />
    <code label="total([2, 0, 3])" language="python" lines={source} mark={line} notes={[[line, note]]} />
    <facts rows={[["x", x], ["n", n], ["Return value", line === 7 ? n : "pending"]]} />
  </stack>
}`
    ),
    example(
      'The corrected function returns **4**. `if x is None` skips only the missing value, so both `0` and `-1` reach the addition.',
      `function Answer() {
  const [i, setI] = useState(0)
  const source = [
    "def total(xs):",
    "    n = 0",
    "    for x in xs:",
    "        if x is None:",
    "            continue",
    "        n += x",
    "    return n"
  ]
  const trace = [
    [2, "Set n to 0", "—", "Start", 0],
    [6, "0 + 2 = 2", 2, "Add 2", 2],
    [5, "Skip None and move to the next item", "None", "Skip", 2],
    [6, "2 + 0 = 2. Zero is included.", 0, "Add 0", 2],
    [6, "2 + (−1) = 1", -1, "Add −1", 1],
    [6, "1 + 3 = 4", 3, "Add 3", 4]
  ]
  const [line, note] = trace[i]
  const rows = trace.slice(1).map((row) => [row[2], row[3], row[4]])
  const notes = i === rows.length ? [[line, note], [7, "Return " + trace[i][4]]] : [[line, note]]
  return <stack>
    <player label="Trace" step={i} count={trace.length} onChange={setI} />
    <code language="python" lines={source} mark={line} notes={notes} />
    <table columns={["x", "Action", "Running total"]} rows={rows} strong={2} mark={i ? [i - 1] : []} onMark={(row) => setI(row + 1)} />
  </stack>
}`
    ),
    fence(
      'python',
      `import pytest


@pytest.mark.parametrize(
    "xs, expected",
    [
        ([2, 0, 3], 5),
        ([2, None, 0, -1, 3], 4),
        ([], 0),
    ],
)
def test_total(xs, expected):
    assert total(xs) == expected`
    ),
  ],
  'ui-state-01': [
    example(
      'The next render shows **1**. All three calls read the same `count` of 0, so each asks React to replace the count with 1.',
      `function Answer() {
  const [i, setI] = useState(0)
  const source = [
    "function more() {",
    "  setCount(count + 1)",
    "  setCount(count + 1)",
    "  setCount(count + 1)",
    "}"
  ]
  const captions = ["Before the first call", "First call", "Second call", "Third call", "Process the queue", "Commit the new count"]
  const entries = [1, 1, 1].slice(0, i)
  const line = i === 0 ? 2 : i + 1
  const notes = i === 0 ? [[2, "The handler starts with count = 0."]] : i <= 3
    ? [[line, "0 + 1 = 1. Queue a replacement with 1."]] : []
  return <stack>
    <player label="One click" step={i} captions={captions} onChange={setI} />
    <code language="js" lines={source} mark={i <= 3 ? line : []} notes={notes} />
    <cells label="Replacements queued this click" items={entries} />
    <facts rows={[
      ["Count captured by the handler", 0],
      ["Processing order", i >= 4 ? "0 → 1 → 1 → 1" : "Pending"],
      ["Committed count", i === 5 ? 1 : 0]
    ]} />
  </stack>
}`
    ),
    example(
      'Two separate clicks take the count from **0 to 3 to 6**. The first call queues a replacement, then each updater adds 1 to the result so far.',
      `function Answer() {
  const [i, setI] = useState(0)
  const mixed = i === 0
  const replacement = "  setCount(count + 1)"
  const last = mixed ? "  setCount(n => n + 1)" : replacement
  const source = ["function more() {", replacement, last, last, "}"]
  const notes = mixed
    ? [[3, "The first updater adds 1 to the pending count."], [4, "The second updater adds 1 again."]]
    : [[3, "Read the same count as line 2."], [4, "Queue the same replacement a third time."]]
  const click = (number, start) => {
    const first = start + 1
    const second = mixed ? first + 1 : first
    const third = mixed ? second + 1 : first
    return [number, start, first, second, third, third]
  }
  const one = click(1, 0)
  const two = click(2, one[5])
  return <stack>
    <choice label="Handler" options={["Mixed", "Original"]} value={i} onChange={setI} />
    <code language="js" lines={source} mark={[3, 4]} notes={notes} />
    <table label="Count after each update" columns={["Click", "Start", "1st", "2nd", "3rd", "End"]} rows={[one, two]} strong={5} />
  </stack>
}`
    ),
    fence('js', 'setCount(n => n + 3)'),
  ],
};

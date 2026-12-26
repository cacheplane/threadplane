import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
// Backend: aimock replays cockpit/ag-ui/client-tools/angular/e2e/fixtures (the
// cockpit model of the react-parity client-tools server, as fixtures) into
// the example's real AG-UI server; the browser executes the client tools. The
// recording proxy (scripts/react-cockpit/ag-ui-proxy.mjs) records each run's
// real events live, holds runs, and serves aimock's request journal: what the
// model actually received.
interface WireMessage { id: string; role: string; content: string; toolCallId?: string; toolCalls?: {id: string}[] }
interface ModelMessage { role: string; content: string; tool_call_id?: string }
interface WireRecord {
  body: {threadId: string; runId: string; messages: WireMessage[]; tools: {name: string}[]};
  events: {type: string; messages?: WireMessage[]; delta?: string}[];
  /** Every model call so far, oldest first. */
  modelMessages: ModelMessage[][];
  held: boolean; closed: boolean;
}
const base = '/ag-ui/client-tools/react/';
const names = ['get_weather', 'slow_status_check', 'weather_card', 'weather_snapshot', 'confirm_booking'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function records(request: APIRequestContext): Promise<WireRecord[]> {
  const wire = await (await request.get('/__requests')).json();
  const journal: { body: { messages?: ModelMessage[] } }[] = await (await request.get('/__model-requests')).json();
  const modelMessages = journal.map(entry => entry.body.messages ?? []);
  return wire.map((row: WireRecord) => ({ ...row, modelMessages }));
}
async function send(page: Page, text: string) {
  await page.getByLabel('Message', {exact:true}).fill(text);
  await page.getByRole('button', {name:'Send', exact:true}).click();
}
/** The application's own status line, below Chat's composer. */
const status = (page: Page) => page.locator('.tp-chat-input__footer > [role="status"]');
/** The composer's Stop; the running tool group has its own. */
const stop = (page: Page) => page.locator('.tp-chat-input__stop');
async function complete(page: Page) { await expect(status(page)).toHaveText('Command complete.'); }
function causal(wire: WireRecord[], count: number) {
  expect(wire).toHaveLength(count);
  expect(wire[0].body.messages).toHaveLength(1);
  expect(wire[0].body.messages[0].role).toBe('user');
  expect(new Set(wire.map(row => row.body.threadId)).size).toBe(1);
  expect(new Set(wire.map(row => row.body.runId)).size).toBe(count);
  for (const row of wire) {
    expect(row.body.runId).toMatch(uuid);
    expect(row.body.threadId).toMatch(uuid);
    expect(row.body.tools.map((tool: {name: string}) => tool.name)).toEqual(names);
    const snapshot = row.events.filter(event => event.type === 'MESSAGES_SNAPSHOT').at(-1)?.messages ?? [];
    for (const result of row.body.messages.filter(message => message.role === 'tool')) {
      const caller = row.body.messages.find(message => message.toolCalls?.some(call => call.id === result.toolCallId));
      expect(caller).toBeDefined();
      expect(row.body.messages.filter(message => message.id === result.id)).toHaveLength(1);
      // The model received the browser's exact result for that call.
      expect(row.modelMessages.some(messages => messages.filter(message => message.role === 'tool' && message.tool_call_id === result.toolCallId && message.content === result.content).length === 1)).toBe(true);
      expect(snapshot.filter(message => message.role === 'tool' && message.id === result.id && message.toolCallId === result.toolCallId && message.content === result.content)).toHaveLength(1);
    }
  }
}
test.beforeEach(async ({request}) => { expect((await request.post('/__reset')).ok()).toBe(true); });
test('mount issues no physical request and offers six example prompts', async ({page,request}) => {
  await page.goto(base);
  await expect(page.getByRole('group', {name:'Example prompts'}).getByRole('button')).toHaveCount(6);
  expect(await records(request)).toEqual([]);
});
// The example's styles take the gap out of Chat's column, so nothing there may make up for one.
test('"Scroll to latest" stays put and takes no height while a control in the transcript is in use', async ({page}) => {
  await page.goto(base);
  const conversation = page.getByRole('region', {name:'Conversation'});
  const latest = page.getByRole('button', {name:/^Scroll to latest/});
  const grow = (height: number) => conversation.evaluate((region, height) => {
    const block = document.createElement('div');
    block.style.height = `${height}px`;
    region.firstElementChild?.append(block);
  }, height);
  await conversation.evaluate(region => {
    const control = document.createElement('button');
    control.textContent = 'In use';
    region.firstElementChild?.append(control);
  });
  await grow(2000);
  await expect.poll(() => conversation.evaluate(region => region.scrollHeight - region.clientHeight - region.scrollTop)).toBeLessThan(1);
  await conversation.getByRole('button', {name:'In use'}).evaluate((control: HTMLElement) => control.focus({preventScroll:true}));
  const box = await conversation.boundingBox();
  const changes = page.evaluate(() => new Promise<number>(done => {
    let count = 0;
    new MutationObserver(records => {
      for (const record of records) for (const node of [...record.addedNodes, ...record.removedNodes])
        if (node instanceof Element && (node.matches('.tp-scroll-bubble') || node.querySelector('.tp-scroll-bubble'))) count++;
    }).observe(document.body, {childList:true, subtree:true});
    setTimeout(() => done(count), 1000);
  }));
  await grow(40);
  expect(await changes).toBe(1);
  await expect(latest).toBeVisible();
  expect(await conversation.boundingBox()).toEqual(box);
  await latest.click();
  await expect(latest).toHaveCount(0);
  await expect(conversation).toBeFocused();
});
test('a planned trip shows Chat progress with plan steps, waits for the booking, records it and returns focus', async ({page,request}) => {
  await page.goto(base);
  await page.getByRole('button', {name:'Plan a trip', exact:true}).click();
  const conversation = page.getByRole('region', {name:'Conversation'});
  const group = conversation.locator('.tp-tool-activity-group[data-active="true"]');
  await expect(group).toBeVisible();
  await expect(group.getByRole('button', {name:'Stop', exact:true})).toBeVisible();
  // The booking is an ask tool: its card sits below the tool calls, and the call keeps its running group.
  const card = conversation.locator('[data-tool-prompt] .tp-approval-card');
  await expect(card).toContainText('Fictional trip to Portland');
  await expect(page.getByRole('button', {name:'Confirm booking'})).toBeFocused();
  await expect(page.getByLabel('Message', {exact:true})).toHaveAttribute('placeholder', 'Answer the booking to continue');
  causal(await records(request), 1);
  // Opened while running: a static count, then the plan's pending steps after the calls.
  await group.locator('.tp-tool-activity-group__details > summary').click();
  await expect(group.locator('.tp-tool-activity-group__details > summary')).toContainText('Working · 1 of 2 done');
  await expect(group.locator('.tp-tool-activity-group__plan-step')).toHaveText(['Summarize the results']);
  await page.getByRole('button', {name:'Confirm booking'}).click();
  await expect(conversation.getByText('Approved: Booking', {exact:true})).toBeVisible();
  await complete(page);
  await expect(card).toHaveCount(0);
  await expect(page.getByLabel('Message', {exact:true})).toBeFocused();
  await expect(page.getByLabel('Message', {exact:true})).toHaveAttribute('placeholder', 'Try an example prompt…');
  // Settled: no upcoming steps.
  await expect(conversation.locator('.tp-tool-activity-group__plan-step')).toHaveCount(0);
  const wire = await records(request); causal(wire, 2);
  expect(wire[1].body.messages.filter(message => message.role === 'tool').map(message => JSON.parse(message.content))).toEqual([
    {location:'Portland',temperatureF:68,conditions:'Sunny',humidity:55,windMph:8}, {confirmed:true},
  ]);
});
test('Scroll to latest floats over the transcript and never moves it', async ({page}) => {
  await page.setViewportSize({width:1280,height:560});
  await page.goto(base); await send(page, 'Use weather_card'); await complete(page);
  const region = page.getByRole('region', {name:'Conversation'});
  const latest = page.getByRole('button', {name:'Scroll to latest'});
  const layout = () => region.evaluate(element => ({
    height: element.clientHeight,
    content: element.scrollHeight,
    composer: document.querySelector('.tp-chat-input')!.getBoundingClientRect().top,
  }));
  await expect(latest).toHaveCount(0);
  const before = await layout();
  expect(before.content - before.height).toBeGreaterThan(32);
  await region.evaluate(element => { element.scrollTop = 0; });
  await expect(latest).toBeVisible();
  expect(await layout()).toEqual(before);
  const [list, button] = await Promise.all([region.boundingBox(), latest.boundingBox()]);
  expect(button!.y).toBeGreaterThan(list!.y);
  expect(button!.y + button!.height).toBeLessThan(list!.y + list!.height);
  expect(Math.abs(button!.x + button!.width / 2 - (list!.x + list!.width / 2))).toBeLessThan(10);
  await latest.click();
  await expect(latest).toHaveCount(0);
  await expect(region).toBeFocused();
  expect(await layout()).toEqual(before);
  expect(await region.evaluate(element => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThan(1);
});
for (const tool of ['get_weather','weather_card']) {
  test(`${tool} produces one local receipt and one fresh physical continuation`, async ({page,request}) => {
    await page.goto(base); await send(page, `Use ${tool}`); await complete(page);
    const wire = await records(request); causal(wire, 2);
    const result = wire[1].body.messages.filter((message:WireMessage) => message.role === 'tool');
    expect(result).toHaveLength(1);
    expect(wire[1].modelMessages.at(-1)?.filter((message:ModelMessage) => message.role === 'tool')).toHaveLength(1);
    expect(wire[1].body.tools).toEqual(wire[0].body.tools);
    expect(result[0].content).toBe(tool === 'get_weather' ? JSON.stringify({location:'San Francisco',temperatureF:68,conditions:'Sunny',humidity:55,windMph:8}) : JSON.stringify({displayed:true}));
    await expect(page.locator('[data-native-call]')).toHaveCount(1);
    const owner = wire[1].body.messages.find(message => message.toolCalls?.some(call => call.id === result[0].toolCallId));
    if (!owner) throw new Error('Missing canonical assistant call owner');
    await expect(page.locator(`[data-native-call="${result[0].toolCallId}"]`)).toHaveCount(1);
    await expect(page.getByRole('region', {name:'Local tool evidence'})).toContainText('Delivery: observed');
    await expect(page.getByRole('region',{name:'Conversation'})).toContainText('Canonical local results received');
    if (tool === 'weather_card') {
      const card = page.getByRole('region',{name:'Simulated weather for San Francisco'});
      for (const text of ['68°F','Sunny','55%','8 mph']) await expect(card).toContainText(text);
      await card.screenshot({path: test.info().outputPath('weather-desktop.png')});
    }
  });
}
test('terminal snapshot stays local and next explicit human retains it without replay', async ({page,request}) => {
  await page.goto(base); await send(page,'Use weather_snapshot'); await complete(page);
  causal(await records(request),1);
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Delivery: unsent');
  await send(page,'Plain next human'); await complete(page);
  const wire = await records(request); causal(wire,2);
  expect(wire[1].body.messages.filter((message:WireMessage)=>message.role === 'tool')).toHaveLength(1);
  expect(wire[1].body.messages.at(-1)?.content).toBe('Plain next human');
  await expect(page.locator('[data-native-call]')).toHaveCount(1);
});
for (const decision of [true,false]) {
  test(`fictional booking requires explicit ${decision} and continues once`, async ({page,request}) => {
    await page.goto(base); await send(page,'Use confirm_booking');
    const panel = page.locator('.tp-approval-card');
    await expect(panel).toContainText('No real reservation'); causal(await records(request),1);
    const choice = page.getByRole('button',{name:decision?'Confirm booking':"Don't book",exact:true});
    const oldChoice = await choice.elementHandle();
    if (!oldChoice) throw new Error('Missing authored booking control');
    await choice.click(); await complete(page);
    await oldChoice.evaluate((button:HTMLElement)=>button.click());
    const wire = await records(request); causal(wire,2);
    expect(wire[1].body.messages.filter((message:WireMessage)=>message.role==='tool').map((message:WireMessage)=>JSON.parse(message.content))).toEqual([{confirmed:decision}]);
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole('region',{name:'Conversation'}).getByText(decision?'Approved: Booking':'Declined: Booking',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'New conversation',exact:true}).click();
    await oldChoice.evaluate((button:HTMLElement)=>button.click());
    expect(await records(request)).toHaveLength(2);
    await send(page,'Plain fresh human'); await complete(page);
    const after = await records(request);
    expect(after[2].body.threadId).not.toBe(wire[0].body.threadId);
    expect(after[2].body.messages).toHaveLength(1);
  });
}
test('slow status Stop cancels three-second local work without continuation or late completion', async ({page,request}) => {
  await page.goto(base); await send(page,'Use slow_status_check');
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Local execution: running');
  await expect(page.getByRole('button',{name:'New conversation',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Send',exact:true}).evaluate((button:HTMLButtonElement)=>button.click());
  await stop(page).click();
  await expect(status(page)).toHaveText('Start a new conversation to continue.');
  await page.waitForTimeout(3200); causal(await records(request),1);
  await expect(page.locator('main')).not.toContainText('"status":"complete"');
});
test('plain text is an actual canonical answer without tools', async ({page,request}) => {
  await page.goto(base); await send(page,'Hello canonical'); await complete(page); causal(await records(request),1);
  await expect(page.getByRole('region',{name:'Conversation'})).toContainText('Canonical plain answer: Hello canonical');
  await expect(page.locator('[data-native-call]')).toHaveCount(0);
});
test('editing the first of two messages replaces its turn and sends only the edited message', async ({page,request}) => {
  await page.goto(base);
  const conversation = page.getByRole('region',{name:'Conversation'});
  const answers = conversation.getByRole('article',{name:'assistant message'});
  await send(page,'First question'); await complete(page);
  await send(page,'Second question'); await complete(page);
  await expect(answers).toHaveCount(2);
  await expect(answers.locator('p')).toHaveText(['Canonical plain answer.','Canonical plain answer.']);
  const edits = page.getByRole('button',{name:'Edit message',exact:true});
  await expect(edits).toHaveCount(2);
  // A sent message's Edit is revealed on hover.
  await conversation.getByRole('article',{name:'user message'}).first().hover();
  await edits.first().click();
  const editor = page.locator('.tp-message-editor');
  await expect(editor.getByLabel('Message text')).toHaveValue('First question');
  await editor.getByLabel('Message text').fill('Hello canonical');
  await editor.getByRole('button',{name:'Send',exact:true}).click();
  await expect(conversation).toContainText('Canonical plain answer: Hello canonical');
  await complete(page);
  // Only the edited turn remains: an appended edit would keep the two turns above it.
  await expect(conversation.getByRole('article')).toHaveCount(2);
  await expect(conversation).not.toContainText('First question');
  await expect(conversation).not.toContainText('Second question');
  await expect(edits).toHaveCount(1);
  await expect(editor).toHaveCount(0);
  const wire = await records(request); causal(wire,3);
  expect(wire[1].body.messages.filter(message => message.role === 'user').map(message => message.content)).toEqual(['First question','Second question']);
  expect(wire[2].body.messages.map(message => [message.role,message.content])).toEqual([['user','Hello canonical']]);
  // The server replaced the turn too: the model was asked about the edited message alone.
  expect(wire[2].modelMessages.at(-1)?.filter(message => message.role !== 'system').map(message => [message.role,message.content])).toEqual([['user','Hello canonical']]);
  const snapshot = wire[2].events.filter(event => event.type === 'MESSAGES_SNAPSHOT').at(-1)?.messages ?? [];
  expect(snapshot.map(message => [message.role,message.content])).toEqual([['user','Hello canonical'],['assistant','Canonical plain answer: Hello canonical']]);
});
/** Opens the editor of the nth sent message (its Edit is revealed on hover) and sends new text. */
async function edit(page: Page, index: number, text: string) {
  await page.getByRole('region',{name:'Conversation'}).getByRole('article',{name:'user message'}).nth(index).hover();
  await page.getByRole('button',{name:'Edit message',exact:true}).nth(index).click();
  const editor = page.locator('.tp-message-editor');
  await editor.getByLabel('Message text').fill(text);
  await editor.getByRole('button',{name:'Send',exact:true}).click();
  await expect(editor).toHaveCount(0);
}
test('an edit after a client-tool turn keeps that turn and its local result and replaces only the edited turn', async ({page,request}) => {
  await page.goto(base);
  const conversation = page.getByRole('region',{name:'Conversation'});
  const users = conversation.getByRole('article',{name:'user message'});
  await send(page,'Use get_weather'); await complete(page);
  await send(page,'Second question'); await complete(page);
  const before = await records(request); causal(before,3);
  await edit(page,1,'Edited question');
  await expect(users).toHaveText([/Use get_weather/,/Edited question/]);
  await complete(page);
  await expect(conversation).not.toContainText('Second question');
  // The weather call of the kept turn is not run again: one call, one local receipt.
  await expect(page.locator('[data-native-call]')).toHaveCount(1);
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Delivery: observed');
  const wire = await records(request); causal(wire,4);
  const sent = wire[3].body.messages;
  expect(sent.map(message => message.role)).toEqual(['user','assistant','tool','assistant','user']);
  // The kept turn is sent as it was, identities included; only the last message is new.
  expect(sent.slice(0,4)).toEqual(before[2].body.messages.slice(0,4));
  expect(sent[4].content).toBe('Edited question');
  expect(sent[4].id).not.toBe(before[2].body.messages[4].id);
  expect(wire[3].modelMessages.at(-1)?.filter(message => message.role === 'user').map(message => message.content)).toEqual(['Use get_weather','Edited question']);
});
test('editing a booking turn replaces it: the answered record and the call leave with the turn', async ({page,request}) => {
  await page.goto(base);
  const conversation = page.getByRole('region',{name:'Conversation'});
  await send(page,'Use confirm_booking');
  await page.getByRole('button',{name:'Confirm booking',exact:true}).click(); await complete(page);
  await expect(conversation.getByText('Approved: Booking',{exact:true})).toBeVisible();
  await send(page,'Second question'); await complete(page);
  await expect(conversation.getByText('Approved: Booking',{exact:true})).toBeVisible();
  await edit(page,0,'Hello canonical');
  await expect(conversation).toContainText('Canonical plain answer: Hello canonical');
  await complete(page);
  await expect(conversation.getByRole('article')).toHaveCount(2);
  await expect(conversation.getByText(/^(Approved|Declined): Booking$/)).toHaveCount(0);
  await expect(page.locator('.tp-approval-card')).toHaveCount(0);
  await expect(page.locator('[data-native-call]')).toHaveCount(0);
  const wire = await records(request); causal(wire,4);
  expect(wire[3].body.messages.map(message => [message.role,message.content])).toEqual([['user','Hello canonical']]);
  expect(wire[3].modelMessages.at(-1)?.filter(message => message.role !== 'system').map(message => [message.role,message.content])).toEqual([['user','Hello canonical']]);
});
test('a blocked conversation shows Edit disabled and sends nothing until a new conversation', async ({page,request}) => {
  await page.goto(base);
  const conversation = page.getByRole('region',{name:'Conversation'});
  const edits = page.getByRole('button',{name:'Edit message',exact:true});
  await send(page,'Hello canonical'); await complete(page);
  await conversation.getByRole('article',{name:'user message'}).first().hover();
  await expect(edits.first()).toBeEnabled();
  await send(page,'Use slow_status_check');
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Local execution: running');
  await stop(page).click();
  await expect(status(page)).toHaveText('Start a new conversation to continue.');
  await expect(edits).toHaveCount(2);
  for (const index of [0,1]) {
    await conversation.getByRole('article',{name:'user message'}).nth(index).hover();
    await expect(edits.nth(index)).toBeVisible();
    await expect(edits.nth(index)).toBeDisabled();
  }
  await edits.first().click({force:true});
  await expect(page.locator('.tp-message-editor')).toHaveCount(0);
  expect(await records(request)).toHaveLength(2);
});
for (const text of ['Unknown','Malformed']) {
  test(`${text} canonical calls never project a local weather or booking panel`, async ({page,request}) => {
    await page.goto(base); await send(page,text);
    await expect(status(page)).toHaveText('Start a new conversation to continue.');
    causal(await records(request),text === 'Malformed' ? 2 : 1);
    await expect(page.locator('.weather-card, .tp-approval-card')).toHaveCount(0);
  });
}
for (const action of ['release','Stop','page exit']) {
  test(`actual streamed arguments held before terminal: ${action} respects execution boundary`, async ({page,request}) => {
    // Hold every run just before its terminal event; weather_card's arguments
    // stream in several chunks (fixture chunkSize).
    await request.post('/__hold/stream',{data:{beforeType:'RUN_FINISHED',persist:true}});
    await page.goto(base); await send(page,'Use weather_card');
    await expect.poll(async()=> (await records(request))[0]?.held).toBe(true);
    await expect(page.locator('.weather-card, .tp-approval-card')).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
    const wire = await records(request);
    expect(wire[0].events.filter((event:{type:string})=>event.type==='TOOL_CALL_ARGS').length).toBeGreaterThan(1);
    if (action==='Stop') await stop(page).click();
    if (action==='page exit') await page.goto('/');
    if (action!=='release') await expect.poll(async()=> (await records(request))[0].closed).toBe(true);
    await request.post('/__release');
    if (action==='release') {
      // Continuation is held independently by the same owned canonical server.
      await expect.poll(async()=> (await records(request))[1]?.held).toBe(true);
      await request.post('/__release'); await complete(page); causal(await records(request),2);
    } else {
      causal(await records(request),1);
      if (action==='Stop') await expect(status(page)).toHaveText('Start a new conversation to continue.');
    }
  });
}
test('multiple native groups keep distinct causal identities on retained history', async ({page,request}) => {
  await page.goto(base); await send(page,'Mixed'); await complete(page);
  await send(page,'Use weather_card'); await complete(page);
  const wire=await records(request); causal(wire,4);
  await expect(page.locator('[data-native-call]')).toHaveCount(3);
  const ids=wire[3].body.messages.flatMap((message:WireMessage)=>message.toolCalls?.map((call:{id:string})=>call.id)??[]);
  expect(new Set(ids).size).toBe(3);
  expect(wire[3].modelMessages.at(-1)?.filter((message:ModelMessage)=>message.role==='tool')).toHaveLength(3);
});
test('mobile literal content and weather readings remain safe', async ({page,request}) => {
  await page.setViewportSize({width:390,height:844}); await page.goto(base);
  await send(page,'Literal weather_card'); await complete(page); causal(await records(request),2);
  await expect(page.locator('.weather-card')).toContainText('<script>San Francisco</script>');
  await expect(page.locator('main script, main img')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('.weather-card').screenshot({path:test.info().outputPath('weather-mobile.png')});
  await page.locator('.weather-card').scrollIntoViewIfNeeded();
  await page.screenshot({path:test.info().outputPath('client-tools-mobile.png'),fullPage:true});
});
test('slow status naturally completes once and delivers its actual local result', async ({page,request}) => {
  await page.goto(base); await send(page,'Use slow_status_check');
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Local execution: running');
  await complete(page); const wire=await records(request); causal(wire,2);
  expect(wire[1].body.messages.filter((message:WireMessage)=>message.role==='tool').map((message:WireMessage)=>JSON.parse(message.content))).toEqual([{label:'demo check',status:'complete'}]);
});
test('one explicit human runs two actual client-tool groups and final canonical receipt', async ({page,request}) => {
  await page.goto(base); await send(page,'Rounds get_weather'); await complete(page);
  const wire=await records(request); causal(wire,3);
  expect(wire[2].body.messages.filter(message=>message.role==='user')).toHaveLength(1);
  expect(wire[2].body.messages.filter(message=>message.role==='tool')).toHaveLength(2);
  await expect(page.locator('[data-native-call]')).toHaveCount(2);
  expect(new Set(wire[2].body.messages.flatMap(message=>message.toolCalls?.map(call=>call.id)??[])).size).toBe(2);
});
for(const action of ['Stop','page exit']) {
  test(`pending booking ${action} revokes controls without result or physical continuation`,async({page,request})=>{
    await page.goto(base); await send(page,'Use confirm_booking');
    await expect(page.locator('.tp-approval-card')).toContainText('No real reservation');
    const control=await page.getByRole('button',{name:'Confirm booking',exact:true}).elementHandle();
    if(!control) throw new Error('Missing pending booking control');
    if(action==='Stop') {
      await stop(page).click();
      await control.evaluate((button:HTMLElement)=>button.click());
      await expect(status(page)).toHaveText('Start a new conversation to continue.');
      await expect(page.locator('.tp-approval-card')).toHaveCount(0);
      await expect(page.getByText(/^(Approved|Declined): Booking$/)).toHaveCount(0);
    } else await page.goto('/');
    const wire=await records(request); causal(wire,1);
    expect(wire[0].body.messages.filter(message=>message.role==='tool')).toEqual([]);
  });
}
test('Stop during actual held continuation preserves complete sent-unconfirmed local evidence without replay',async({page,request})=>{
  // Hold the continuation (the second run) before the server acknowledges the
  // result: right after it starts.
  await request.post('/__hold/stream',{data:{afterType:'RUN_STARTED',persist:true,fromRequest:1}});
  await page.goto(base); await send(page,'Use get_weather');
  await expect.poll(async()=> (await records(request))[1]?.held).toBe(true);
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Local execution: complete');
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Delivery: sent-unconfirmed');
  await stop(page).click();
  await expect.poll(async()=> (await records(request))[1].closed).toBe(true);
  await request.post('/__release');
  await expect(status(page)).toHaveText('Start a new conversation to continue.');
  causal(await records(request),2);
  await expect(page.getByRole('region',{name:'Local tool evidence'})).toContainText('Delivery: sent-unconfirmed');
  await page.getByRole('button',{name:'New conversation',exact:true}).click();
  expect(await records(request)).toHaveLength(2);
});

/** Complete open examples. These replies use only supplied inputs and host actions. */
function block(lead: string, element: string) {
  const body = 'function Answer() {\n  return ' + element + '\n}';
  return (lead ? lead + '\n\n' : '') + '```answer-ui-v1\n' + body + '\n```';
}

export const local: Record<string, string[]> = {
  'text-encoding-01': [
    block(
      'JavaScript counts five UTF-16 units. The woman and laptop take two each, and the joiner takes one. Together the three code points form one grapheme.',
      '<unicode original="👩‍💻" />'
    ),
    block('', '<unicode original="👩‍💻" limit={10} />'),
    '1',
  ],
  'text-encoding-02': ['1'],
  'text-encoding-03': [
    block('', '<unicode original="café" />'),
    block(
      'The original e and combining accent take three bytes. NFC combines them into é, which takes two.',
      '<unicode original={"e\\u0301"} />'
    ),
  ],
  'linked-motion-01': [
    block(
      'You travel 8 m forward in the first four seconds and 8 m back in the last four. The signed areas cancel, so displacement is zero even though you travel 16 m.',
      '<motion mode="velocity" points={[[0,4],[8,-4]]} />'
    ),
    block(
      'You reverse after 5⅓ seconds. Your average velocity is now 1 m/s, so after eight seconds you finish 8 m ahead of where you started.',
      '<motion mode="velocity" points={[[0,4],[8,-2]]} />'
    ),
    '8 m',
  ],
  'linked-motion-02': ['No'],
  'linked-motion-03': [
    block('', '<motion mode="position" points={[[0,2],[3,8],[5,8],[11,2]]} />'),
    block('', '<motion mode="position" points={[[0,2],[3,8],[7,8],[13,2]]} />'),
  ],
  'retry-order': [
    block(
      'On the first save, **body.kept fell from 9 to 8**. The extra status belongs to attempt 2. These rows alone do not say when it ran.',
      '<traces label={"Import logs"} before={[["load",1,"rows",9],["save",1,"status",200],["save",1,"body.kept",9]]} after={[["load",1,"rows",9],["save",2,"status",200],["save",1,"body.kept",8],["save",1,"status",200]]} />'
    ),
    block(
      'The counts match. The first save now reports the text **"200"** where the original reported the number **200**.',
      '<traces label={"Clean export"} before={[["load",1,"rows",9],["save",1,"status",200],["save",1,"body.kept",9]]} after={[["load",1,"rows",9],["save",1,"status","200"],["save",1,"body.kept",9]]} />'
    ),
    block(
      '',
      '<traces label={"Final export"} before={[["load",1,"rows",9],["save",1,"status",200],["save",1,"body.kept",9]]} after={[["save",1,"body.kept",null],["load",1,"rows",9]]} />'
    ),
    'The new run recorded a retry and one fewer retained row on the first save, but the logs do not establish the cause.',
  ],
  'archived-pins': [
    block('', '<counterexample operation="take" limit={2} length={4} />'),
    '1',
    block(
      'Yes. Skipping two first uses one skip on the archived pin, leaving **pin 3** visible. Hiding it first leaves two visible pins, so skipping two removes both.',
      '<counterexample operation="drop" limit={2} length={4} sample="AVV" />'
    ),
  ],
  'prefix-order': [
    block(
      'The orders differ on **3 of 15 lists**. In the first failure, the archived tickets fill both slots and the visible ticket never gets a chance.',
      '<counterexample operation={"take"} limit={2} length={3} />'
    ),
    block(
      'Both orders agree on all **15 lists through length three** because a page of three can hold any of them. Try a four-ticket list.',
      '<counterexample operation={"take"} limit={3} length={3} />'
    ),
    block(
      'Skipping two gives **12 differences in 31 lists**. When only ticket 3 is visible, filtering first removes the archived tickets and then skips the sole remaining ticket.',
      '<counterexample operation={"drop"} limit={2} length={4} />'
    ),
    'The modeled orders return different tickets on a three-ticket input. Check that case against the actual query and its ordering before deciding to ship.',
  ],
  'linear-practice': [
    block(
      'Look at the **4 inside the parentheses**. What should the outside 3 multiply?',
      '<equation original={"3(x + 4) = 30"} attempt={"3x + 4 = 30"} />'
    ),
    block(
      'You **divided both sides by 3**. That is a valid step. Distributing would multiply both terms inside the parentheses by 3.',
      '<equation original={"3(x + 4) = 30"} attempt={"x + 4 = 10"} />'
    ),
    block(
      '',
      '<equation original={"(x - 1)/3 = 0.2"} />'
    ),
    'No. Both 3 and −3 square to 9, so x = 3 alone loses a solution.',
  ],
  'event-budget': [
    block(
      'Each demo gets **10½ minutes**. Resets and questions take 18 minutes, leaving 42 to split four ways.',
      '<balance total={60} unit={"min"} terms={[["Demos",4,12],["Resets",3,2],["Questions",1,12]]} />'
    ),
    block(
      'At **66 minutes** the four planned demos fit exactly. Change the demo count to split the same 48 minutes among more presenters.',
      '<balance total={66} unit={"min"} terms={[["Demos",4,12],["Resets",3,2],["Questions",1,12]]} />'
    ),
    block(
      'You need **9 more minutes** for the planned demos. Choose the total to see the 69-minute booking, or keep the hour and shorten each demo to 6½ minutes.',
      '<balance total={60} unit={"min"} terms={[["Demos",6,8],["Resets",3,2],["Questions",1,15]]} />'
    ),
    '6 minutes 30 seconds',
  ],
  'sample-tags': [
    block(
      'The sample counts **P1 twice**. Each wet row adds seven, raising the joined tally from 14 to 21. Select P1 to check the two matches.',
      '<lineage label={"Pebbles by plot"} records={[["P1",7],["P2",5],["P3",2]]} matches={[["P1","wet"],["P1","wet"],["P2","dry"],["P3","wet"]]} />'
    ),
    block(
      'Distinct counts give **9** because both plots have seven. Counting each matched plot once gives **16**. Counting every label match gives **23**.',
      '<lineage label={"Corrected survey"} records={[["P1",7],["P2",7],["P3",2]]} matches={[["P1","wet"],["P1","wet"],["P2","dry"],["P3","wet"]]} />'
    ),
    block(
      'P2 loses its only match. Those missing seven pebbles offset the extra seven from P1, so **both totals read 16** even though the plots differ.',
      '<lineage label={"Wet labels only"} records={[["P1",7],["P2",7],["P3",2]]} matches={[["P1","wet"],["P1","wet"],["P3","wet"]]} />'
    ),
    'No. P1 and P2 both had seven, so you need the plot IDs or another reliable way to match the rows.',
  ],
  'slice-keyboard': [
    block(
      'An edge-on view can look like a line. The cut stays a hexagon. Focus the cube and use the arrow keys to turn it or Home to reset the view.',
      '<slice offset={1.4} />'
    ),
    block(
      'The plane moved **0.2/√3 ≈ 0.1155 units** perpendicular to the cut. Move the offset back to 1.4 to check.',
      '<slice offset={1.6} />'
    ),
  ],
  'cube-slice': [
    block(
      'It has six sides, but they alternate between **0.25√2 and 0.75√2**. Move the plane toward the center and watch the two lengths converge.',
      '<slice label={"Section of a cubic crystal"} offset={1.25} />'
    ),
    block(
      'At **1.5** the plane passes through six edge midpoints. Its cross section is a regular hexagon with side length 0.5√2.',
      '<slice label={"Central section"} offset={1.5} />'
    ),
    block(
      '',
      '<slice label={"Approaching the corner"} offset={2} />'
    ),
    'The model describes a plane through an ideal cube and cannot predict how a real crystal fractures.',
  ],
  'release-edits': [
    block(
      'The publication change targets the **second Friday**. Keep either edit and copy the resulting note.',
      '<edits label={"Publication note"} original={"Draft ready.\\n\\nPreview Friday. Publish Friday.\\nOwner\\tLee\\n"} changes={[["Draft ready.","Draft ready for review."],["Friday","Monday",2]]} />'
    ),
    block(
      'The opener stays **Draft ready.** You can now choose the publication date and owner independently.',
      '<edits label={"Date and owner"} original={"Draft ready.\\n\\nPreview Friday. Publish Friday.\\nOwner\\tLee\\n"} changes={[["Friday","Monday",2],["Lee","Jo"]]} />'
    ),
    block(
      '',
      '<edits label={"Owners"} original={"Review\\tLee\\nPublish\\tLee\\n"} changes={[["Lee","Jo",1],["Lee","Sam",2]]} />'
    ),
    'Jo reviews and Sam publishes',
  ],
  'capture-review': [
    block(
      'Start with **Studio hours** and the revised **Open studio hours**. Move the divider to compare them, then advance to the link.',
      '<regions label={"Newsletter proofs"} before={"newsletter@1"} after={"newsletter@2"} boxes={[["Headline",8,8,84,20],["Read more",50,72,40,12]]} />'
    ),
    block(
      '',
      '<regions label={"Link first"} before={"newsletter@1"} after={"newsletter@2"} boxes={[["Read more",50,72,40,12],["Headline",8,8,84,20]]} />'
    ),
    block(
      'The widths differ. The boxes identify areas on the **400-pixel original**. Use the 320-pixel proof alongside it to check the narrower layout.',
      '<regions label={"Different widths"} before={"newsletter@1"} after={"newsletter@3"} boxes={[["Read more",50,72,40,12],["Headline",8,8,84,20]]} />'
    ),
    'The title alone cannot identify the rule. Compare the button’s computed styles and its parent layout at both widths.',
  ],
};

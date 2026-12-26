// What a state can hold, in the words of both the compiler and the guest. The
// advice comes first: a report in the console keeps only the start.
/** What every value of a state is. */
export const stateRule =
  'a state is a finite number, a text of at most 1,024 characters, true or false, null, or a flat list of at most 256 of these';
/** What a state is given most often that it cannot hold. */
export const notState = {
  object: `holds an object. Give each field a useState of its own: ${stateRule}`,
  nested: `holds a list with objects or lists in it. Use one flat list, or a list for each field: ${stateRule}`,
};

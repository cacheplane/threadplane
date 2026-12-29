import area from './answer-area.txt?raw';
import pancakes from './answer-pancakes.txt?raw';
import growth from './answer-growth.txt?raw';

export const savedAnswers = {
  area: {
    title: 'Triangle area',
    prompt:
      'Why does the area of a triangle stay the same when I move the top sideways?',
    source: area,
    hint: 'Drag the top vertex or use the slider.',
  },
  pancakes: {
    title: 'Pancakes',
    prompt:
      'My pancake recipe uses 240 g of flour and two eggs for four people. How much do I need for a crowd?',
    source: pancakes,
    hint: 'Compare the egg count for four and five people.',
  },
  growth: {
    title: 'Compound interest',
    prompt: 'Help me understand compound interest.',
    source: growth,
    hint: 'Use 1 period per year for annual compounding or 12 for monthly.',
  },
};

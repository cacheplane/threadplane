import area from './answer-area.txt?raw';
import pancakes from './answer-pancakes.txt?raw';
import growth from './answer-growth.txt?raw';

export const savedAnswers = {
  area: {
    title: 'Triangle area',
    prompt:
      'Why does the area of a triangle stay the same when I move the top sideways?',
    source: area,
    hint: 'Saved OpenAI response · Move the peak sideways and watch the area stay constant.',
  },
  pancakes: {
    title: 'Pancakes',
    prompt:
      'My pancake recipe uses 240 g of flour and two eggs for four people. How much do I need for a crowd?',
    source: pancakes,
    hint: 'Saved OpenAI response · Change the guest count and watch both ingredients scale.',
  },
  growth: {
    title: 'Compound interest',
    prompt: 'Help me understand compound interest.',
    source: growth,
    hint: 'Saved OpenAI response · Compare monthly and yearly compounding.',
  },
};

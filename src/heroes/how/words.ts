/** Everything the hero says. */
export interface Words {
  readonly question: string;
  readonly answer: string;
}

export const HELLO: Words = {
  question: 'Everything has an inside.',
  answer: 'There’s a voice in my head that won’t stop asking how things work. This is where I open them up. Start with a letter.',
};

export type LetterName = 'H' | 'O' | 'W' | '?';

/** What is inside each letter. `label` is for the button that opens it. */
export const LETTERS: readonly (Words & { readonly name: LetterName; readonly label: string })[] = [
  {
    name: 'H',
    label: 'Open the H and see a lift',
    question: 'How does a small motor lift ten people?',
    answer: 'It hardly has to. A heavy weight in the other leg goes down as you go up, so the motor only lifts the difference.',
  },
  {
    name: 'O',
    label: 'Open the O and see a watch',
    question: 'How does a spring know what a second is?',
    answer: 'It doesn’t. The big wheel at the bottom takes the same time for every swing, and each swing lets the spring turn one small step.',
  },
  {
    name: 'W',
    label: 'Open the W and see a glass fibre',
    question: 'How does a message cross an ocean?',
    answer: 'As flashes in a thread of glass. The light meets the wall at such a low angle that it bounces instead of leaking out. These flashes spell HOW?',
  },
  {
    name: '?',
    label: 'Open the question mark and see a siphon',
    question: 'How can water climb uphill by itself?',
    answer: 'The water falling down the long side draws the rest up and over the top. A toilet empties itself the same way.',
  },
];

/** What the voice asks on the way down through the dot, one for each level below the word. */
export const LEVELS: readonly Words[] = [
  {
    question: 'Wait, what is that dot made of?',
    answer: 'Pixels. Each one is three tiny lamps. Here red and green are bright and blue is dim, and your eye mixes them into amber.',
  },
  {
    question: 'But how does a lamp that small work?',
    answer: 'Electrons come from one side and gaps from the other. Where they meet, it glows. Other screens shine white light through coloured windows.',
  },
  {
    question: 'But why does it glow?',
    answer: 'An electron drops to a lower energy, and what it loses leaves as a speck of light. The bigger the drop, the bluer the light.',
  },
  {
    question: 'But where does the light go?',
    answer: 'In here. This is your eye, about two billionths of a second later.',
  },
  {
    question: 'But how does an eye see anything?',
    answer: 'A cell at the back catches the light and turns it into an electric signal. Signals are all your brain ever gets.',
  },
  {
    question: 'So who keeps asking all this?',
    answer: 'You. Billions of cells pass signals around until they add up to a thought. Look closely at this one.',
  },
];

/** After a full lap. */
export const AGAIN: Words = {
  question: 'And there it is again.',
  answer: 'That voice never stops asking. This is where I chase what it asks.',
};

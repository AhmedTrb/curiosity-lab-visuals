import { expect, test } from 'vitest';
import { listenToSlider } from './steady-slider';

function start() {
  const slider = new (class extends EventTarget {
    value = '10';
    get valueAsNumber() {
      return Number(this.value);
    }
  })();
  const heard: number[] = [];
  listenToSlider(slider as unknown as HTMLInputElement, new AbortController().signal, (value) => heard.push(value));
  const send = (type: string, clientX = 0, pointerType = 'touch') => slider.dispatchEvent(Object.assign(new Event(type), { clientX, pointerType }));
  const set = (value: number) => {
    slider.value = String(value);
    send('input');
  };
  return { slider, heard, send, set };
}

test('a finger that scrolls the page changes nothing', () => {
  const { slider, heard, send, set } = start();
  send('pointerdown', 50);
  set(70);
  send('pointercancel', 50);
  expect(heard).toEqual([]);
  expect(slider.value).toBe('10');
});

test('a tap and a sideways drag move the slider', () => {
  const { heard, send, set } = start();
  send('pointerdown', 50);
  set(70);
  send('pointerup', 50);
  expect(heard).toEqual([70]);
  send('pointerdown', 50);
  send('pointermove', 60);
  set(80);
  expect(heard).toEqual([70, 80]);
});

test('the keyboard and the mouse work at once', () => {
  const { heard, send, set } = start();
  set(11);
  send('pointerdown', 50, 'mouse');
  set(40);
  expect(heard).toEqual([11, 40]);
});

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds + 1e-6));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Finds the part of the page marked `data-name`. */
export const find = <T extends HTMLElement>(name: string): T =>
  document.querySelector<T>(`[data-${name}]`)!;

export function makeButton(text: string, onClick: () => void, isQuiet = true): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = isQuiet ? 'button quiet' : 'button';
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

/** Gives everything with a `data-hint` a small "?" button that shows one sentence of help. */
export function addHints(): void {
  document.querySelectorAll<HTMLElement>('[data-hint]').forEach((element, i) => {
    const hint = document.createElement('p');
    hint.className = 'hint-text';
    hint.id = `hint-${i}`;
    hint.hidden = true;
    hint.textContent = element.dataset.hint!;
    const about = element.querySelector('label')!.firstChild!.textContent!.trim();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hint';
    button.textContent = '?';
    button.setAttribute('aria-label', `About ${about || element.textContent!.trim()}`);
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', hint.id);
    button.addEventListener('click', () => {
      hint.hidden = !hint.hidden;
      button.setAttribute('aria-expanded', String(!hint.hidden));
    });
    element.append(button, hint);
  });
}

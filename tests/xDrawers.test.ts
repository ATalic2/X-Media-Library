import { expect, it, vi } from 'vitest';
import { collapseXDrawers } from '../src/popup/xDrawers';

it('collapses open X drawers and leaves closed drawers alone', () => {
  document.body.innerHTML = '<div data-testid="GrokDrawer" style="height: 628px"><button aria-label="Collapse"></button></div><div data-testid="chat-drawer-root" style="height: 55px"><button data-testid="chat-drawer-main"></button></div>';
  const grok = document.querySelector<HTMLButtonElement>('[data-testid="GrokDrawer"] button')!;
  const chatRoot = document.querySelector<HTMLElement>('[data-testid="chat-drawer-root"]')!;
  const chat = chatRoot.querySelector<HTMLButtonElement>('button')!;
  const grokClick = vi.spyOn(grok, 'click');
  const chatClick = vi.spyOn(chat, 'click');
  collapseXDrawers();

  expect(grokClick).toHaveBeenCalledOnce();
  expect(chatClick).not.toHaveBeenCalled();
  chatRoot.style.height = '500px';
  collapseXDrawers();

  expect(chatClick).toHaveBeenCalledOnce();
  document.body.replaceChildren();
});

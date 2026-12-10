import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { type WebMenuItem, nextEnabledIndex, placeMenu, toMenuGroups } from './webMenu';

describe('toMenuGroups', () => {
  it('keeps loose actions in one group, with id or title as the event', () => {
    assert.deepEqual(toMenuGroups([{ id: 'pause', title: 'Pause' }, { title: 'Stop' }]), [
      {
        items: [
          { event: 'pause', title: 'Pause', destructive: false, disabled: false },
          { event: 'Stop', title: 'Stop', destructive: false, disabled: false },
        ],
      },
    ]);
  });

  it('gives each section its own group and title, in order', () => {
    const groups = toMenuGroups([
      { title: 'Edit' },
      {
        id: 'section-1',
        title: '',
        displayInline: true,
        subactions: [{ title: 'Delete', attributes: { destructive: true } }],
      },
      { title: 'Repeat', subactions: [{ id: 'weekly', title: 'Weekly', state: 'on' }] },
    ]);

    assert.deepEqual(
      groups.map((group) => [group.title, group.items.map((item) => item.event)]),
      [
        [undefined, ['Edit']],
        [undefined, ['Delete']],
        ['Repeat', ['weekly']],
      ],
    );
    assert.equal(groups[1]?.items[0]?.destructive, true);
    assert.equal(groups[2]?.items[0]?.checked, true);
  });

  it('marks unchecked state, and leaves out hidden actions and empty sections', () => {
    const groups = toMenuGroups([
      { title: 'Never', state: 'off' },
      { title: 'Secret', attributes: { hidden: true } },
      { title: 'Empty', subactions: [{ title: 'Gone', attributes: { hidden: true } }] },
    ]);

    assert.equal(groups.length, 1);
    assert.deepEqual(
      groups[0]?.items.map((item) => [item.title, item.checked]),
      [['Never', false]],
    );
  });

  it('returns nothing for no actions', () => {
    assert.deepEqual(toMenuGroups([]), []);
  });
});

const item = (title: string, disabled = false): WebMenuItem => ({
  event: title,
  title,
  destructive: false,
  disabled,
});

describe('nextEnabledIndex', () => {
  const items = [item('a'), item('b', true), item('c')];

  it('steps over disabled items and wraps around', () => {
    assert.equal(nextEnabledIndex(items, 0, 1), 2);
    assert.equal(nextEnabledIndex(items, 2, 1), 0);
    assert.equal(nextEnabledIndex(items, 0, -1), 2);
  });

  it('starts from the first or last item when nothing is focused', () => {
    assert.equal(nextEnabledIndex(items, -1, 1), 0);
    assert.equal(nextEnabledIndex(items, items.length, -1), 2);
  });

  it('returns -1 when every item is disabled or there are none', () => {
    assert.equal(nextEnabledIndex([item('a', true)], -1, 1), -1);
    assert.equal(nextEnabledIndex([], -1, 1), -1);
  });
});

describe('placeMenu', () => {
  const viewport = { width: 390, height: 844 };
  const menu = { width: 220, height: 200 };

  it('opens below a trigger near the top, lined up with its left edge', () => {
    assert.deepEqual(placeMenu({ x: 16, y: 100, width: 100, height: 44 }, menu, viewport), {
      top: 148,
      left: 16,
    });
  });

  it('lines up with the right edge for a trigger in the right half', () => {
    assert.deepEqual(placeMenu({ x: 330, y: 50, width: 48, height: 48 }, menu, viewport), {
      top: 102,
      left: 158,
    });
  });

  it('opens above a trigger near the bottom', () => {
    assert.deepEqual(placeMenu({ x: 16, y: 760, width: 100, height: 44 }, menu, viewport), {
      top: 556,
      left: 16,
    });
  });

  it('stays inside the window when it does not fit either way', () => {
    const tall = { width: 220, height: 900 };
    assert.deepEqual(placeMenu({ x: 16, y: 100, width: 100, height: 44 }, tall, viewport), {
      top: 8,
      left: 16,
    });
  });
});

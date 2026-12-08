import { describe, expect, it } from 'vitest';
import {
  addLink,
  launchStatuses,
  nextNodes,
  placeAfter,
  previousNodes,
  progress,
  removeLink,
  rootNodes,
  type ScenarioNode,
  unlinkEverywhere,
} from './scenario';

const node = (
  title: string,
  links: string[] = [],
  status: ScenarioNode['status'] = 'todo',
  x = 0,
  y = 0,
): ScenarioNode => ({
  title,
  kind: 'scene',
  x,
  y,
  links: links.map((to) => ({ to, label: '' })),
  status,
  sceneId: null,
  journalIds: [],
  actorIds: [],
  notes: '',
});

const g = {
  a: node('Arrivée', ['b', 'c'], 'active'),
  b: node('Taverne', ['d'], 'todo', 340, 0),
  c: node('Port', ['d', 'zz'], 'todo', 340, 160),
  d: node('Final'),
};

describe('scenario', () => {
  it('suites, precedents, racines', () => {
    expect(nextNodes(g, 'a').map((x) => x.id)).toEqual(['b', 'c']);
    expect(nextNodes(g, 'c').map((x) => x.id)).toEqual(['d']);
    expect(previousNodes(g, 'd').sort()).toEqual(['b', 'c']);
    expect(rootNodes(g)).toEqual(['a']);
  });
  it('liens sans doublon ni boucle', () => {
    expect(addLink(g.b, 'd').links).toHaveLength(1);
    expect(addLink(g.b, 'b', '', 'b').links).toHaveLength(1);
    expect(addLink(g.b, 'c', 'si la garde arrive').links[1]).toEqual({
      to: 'c',
      label: 'si la garde arrive',
    });
    expect(removeLink(g.a, 'b').links.map((l) => l.to)).toEqual(['c']);
    expect(unlinkEverywhere(g, 'd')).toEqual({ b: [], c: [{ to: 'zz', label: '' }] });
  });
  it('lancement et progression', () => {
    expect(launchStatuses(g, 'b')).toEqual({ a: 'done', b: 'active' });
    expect(launchStatuses(g, 'a')).toEqual({});
    expect(progress({ ...g, a: { ...g.a, status: 'done' }, c: { ...g.c, status: 'skipped' } })).toEqual({
      done: 1,
      total: 3,
    });
  });
  it('placement libre', () => {
    expect(placeAfter(g, 'a')).toEqual({ x: 340, y: 320 });
    expect(placeAfter({}, null)).toEqual({ x: 0, y: 0 });
  });
});

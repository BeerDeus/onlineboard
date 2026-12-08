import { describe, expect, it } from 'vitest';
import { findMemberByName, parseChatInput } from './chatCommands';

describe('parseChatInput', () => {
  it('texte simple', () => {
    expect(parseChatInput('  Bonjour  ')).toEqual({ kind: 'text', text: 'Bonjour' });
  });
  it('jets publics et secrets avec libelle', () => {
    expect(parseChatInput('/r 1d20+5 # Attaque')).toEqual({
      kind: 'roll',
      expression: '1d20+5',
      label: 'Attaque',
      secret: false,
    });
    expect(parseChatInput('/roll 2d6')).toEqual({
      kind: 'roll',
      expression: '2d6',
      label: '',
      secret: false,
    });
    expect(parseChatInput('/gr 1d20')).toMatchObject({ kind: 'roll', secret: true });
  });
  it('chuchotement', () => {
    expect(parseChatInput('/w Alice on se retrouve ce soir')).toEqual({
      kind: 'whisper',
      target: 'Alice',
      text: 'on se retrouve ce soir',
    });
  });
  it('tables, pioche, emote', () => {
    expect(parseChatInput('/table Rencontres des marais')).toEqual({
      kind: 'table',
      name: 'Rencontres des marais',
      secret: false,
    });
    expect(parseChatInput('/gt Trésors')).toMatchObject({ kind: 'table', secret: true });
    expect(parseChatInput('/pioche Tarot des brumes 3')).toEqual({
      kind: 'card',
      deck: 'Tarot des brumes',
      count: 3,
    });
    expect(parseChatInput('/pioche Tarot 99')).toMatchObject({ count: 5 });
    expect(parseChatInput('/pioche Tarot')).toMatchObject({ count: 1, deck: 'Tarot' });
    expect(parseChatInput('/me dégaine')).toEqual({ kind: 'emote', text: 'dégaine' });
    expect(parseChatInput('/table')).toMatchObject({ kind: 'error' });
  });
  it('erreurs et aide', () => {
    expect(parseChatInput('/r')).toMatchObject({ kind: 'error' });
    expect(parseChatInput('/w Alice')).toMatchObject({ kind: 'error' });
    expect(parseChatInput('/inconnu')).toMatchObject({ kind: 'error' });
    expect(parseChatInput('/aide')).toEqual({ kind: 'help' });
  });
});

describe('findMemberByName', () => {
  const members = [{ displayName: 'Élodie Martin' }, { displayName: 'Alice' }, { displayName: 'Aliénor' }];
  it('insensible aux accents et a la casse, exact puis prefixe', () => {
    expect(findMemberByName(members, 'alice')?.displayName).toBe('Alice');
    expect(findMemberByName(members, 'elodie')?.displayName).toBe('Élodie Martin');
    expect(findMemberByName(members, 'alie')?.displayName).toBe('Aliénor');
    expect(findMemberByName(members, 'bob')).toBeNull();
  });
});

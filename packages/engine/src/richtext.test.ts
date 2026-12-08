import { describe, expect, it } from 'vitest';
import {
  ensureSecretIds,
  excerpt,
  isSafeUrl,
  parseInline,
  parseRich,
  publicSource,
  secretSections,
} from './richtext';

describe('parseInline', () => {
  it('gras, italique, texte', () => {
    expect(parseInline('a **b** *c* _d_')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'b', c: [{ t: 'text', v: 'b' }] },
      { t: 'text', v: ' ' },
      { t: 'i', c: [{ t: 'text', v: 'c' }] },
      { t: 'text', v: ' ' },
      { t: 'i', c: [{ t: 'text', v: 'd' }] },
    ]);
  });
  it('jets inline avec et sans libelle', () => {
    expect(parseInline('Frappe [[1d20+3|Attaque]] puis [[2d6]]')).toEqual([
      { t: 'text', v: 'Frappe ' },
      { t: 'roll', expr: '1d20+3', label: 'Attaque' },
      { t: 'text', v: ' puis ' },
      { t: 'roll', expr: '2d6', label: '2d6' },
    ]);
  });
  it('renvois et liens surs uniquement', () => {
    expect(parseInline('Voir @[Ayla Brisevent]')[1]).toEqual({ t: 'mention', name: 'Ayla Brisevent' });
    expect(parseInline('[ici](https://ex.org/a)')[0]).toMatchObject({ t: 'link', href: 'https://ex.org/a' });
    // javascript: n'est jamais un lien
    expect(parseInline('[x](javascript:alert(1))').every((n) => n.t === 'text')).toBe(true);
  });
  it('echappements et etoiles isolees', () => {
    expect(parseInline('5 \\* 3 = 15')).toEqual([{ t: 'text', v: '5 * 3 = 15' }]);
    expect(parseInline('a * b')).toEqual([{ t: 'text', v: 'a * b' }]);
  });
});

describe('parseRich', () => {
  it('blocs de base', () => {
    const b = parseRich(
      '# Titre\n\nUn paragraphe\nsur deux lignes.\n\n> cite\n\n- a\n- b\n\n1. un\n2. deux\n\n---',
    );
    expect(b.map((x) => x.t)).toEqual(['h', 'p', 'quote', 'ul', 'ol', 'hr']);
    expect(b[0]).toMatchObject({ level: 1 });
    expect(b[3]).toMatchObject({ items: [[{ t: 'text', v: 'a' }], [{ t: 'text', v: 'b' }]] });
  });
  it('images https seulement', () => {
    expect(parseRich('![Carte](https://x.org/m.png)')[0]).toEqual({
      t: 'img',
      alt: 'Carte',
      url: 'https://x.org/m.png',
    });
    expect(parseRich('![x](http://x.org/m.png)')[0]?.t).toBe('p');
  });
  it('sections secretes et revelees', () => {
    const b = parseRich('Intro\n:::secret[ab12] Le traitre\nC’est **Bran**.\n:::\nFin');
    expect(b.map((x) => x.t)).toEqual(['p', 'section', 'p']);
    expect(b[1]).toMatchObject({ id: 'ab12', title: 'Le traitre', secret: true });
    const r = parseRich(':::revealed[ab12] Le traitre\nTexte\n:::');
    expect(r[0]).toMatchObject({ secret: false, blocks: [{ t: 'p' }] });
  });
});

describe('sections secretes', () => {
  const src = 'Public\n\n:::secret[a1] Un\nSecret A\n:::\n\n:::secret[b2] Deux\nSecret B\n:::\nSuite';
  it('liste les sections', () => {
    expect(secretSections(src)).toEqual([
      { id: 'a1', title: 'Un' },
      { id: 'b2', title: 'Deux' },
    ]);
  });
  it('la version publique ne contient jamais une section non revelee', () => {
    const pub = publicSource(src, []);
    expect(pub).not.toContain('Secret');
    expect(pub).toContain('Public');
    expect(pub).toContain('Suite');
    const one = publicSource(src, ['b2']);
    expect(one).toContain(':::revealed[b2] Deux');
    expect(one).toContain('Secret B');
    expect(one).not.toContain('Secret A');
  });
  it('section non fermee : rien ne fuit', () => {
    expect(publicSource('A\n:::secret[zz] X\nfuite', [])).toBe('A');
    expect(publicSource('A\n:::secret[zz] X\nok', ['zz'])).toBe('A\n:::revealed[zz] X\nok\n:::');
  });
  it('section sans identifiant : jamais publiee, puis identifiee', () => {
    const raw = ':::secret Sans id\nx\n:::\n:::secret[dup] A\n:::\n:::secret[dup] B\n:::';
    expect(publicSource(raw, [''])).toBe('');
    let n = 0;
    const fixed = ensureSecretIds(raw, () => `id${n++}`);
    const ids = secretSections(fixed).map((s) => s.id);
    expect(ids).toEqual(['id0', 'dup', 'id1']);
  });
});

describe('utilitaires', () => {
  it('excerpt ignore les secrets', () => {
    expect(excerpt('# Titre\nTexte :::\n:::secret[a] S\ncache\n:::', 200)).toBe('Titre Texte :::');
    expect(excerpt('x'.repeat(300), 10)).toHaveLength(10);
  });
  it('isSafeUrl', () => {
    expect(isSafeUrl('https://a.b/c')).toBe(true);
    expect(isSafeUrl('data:image/png;base64,xx')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  ARCHIVE_FORMAT,
  archiveFileName,
  archiveStats,
  type CampaignArchive,
  chunk,
  collectionOf,
  collectStorageUrls,
  fileManifest,
  importedFilePath,
  NOW,
  parseArchive,
  prepareImportedDoc,
  replaceStrings,
  sortForImport,
  storagePathOfUrl,
} from './transfer';

const url = (path: string, token = 't1') =>
  `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(path)}?alt=media&token=${token}`;

const archive = (over: Partial<CampaignArchive> = {}): CampaignArchive => ({
  format: ARCHIVE_FORMAT,
  version: 1,
  exportedAt: 1,
  source: { campaignId: 'old' },
  campaign: { name: 'Brumes', description: '', coverUrl: null, maxPlayers: 4, template: 'd20' },
  docs: [
    { path: 'scenes/s1', data: { name: 'Crypte' } },
    { path: 'scenes/s1/tokens/t1', data: { name: 'Ayla' } },
    { path: 'actors/a1', data: { name: 'Ayla' } },
    { path: 'assets/x', data: { name: 'carte.png' } },
  ],
  files: [{ path: 'assets/x/carte.png', url: url('campaigns/old/assets/x/carte.png') }],
  ...over,
});

describe('chemins', () => {
  it('collection d’un document', () => {
    expect(collectionOf('scenes/a')).toBe('scenes');
    expect(collectionOf('scenes/a/tokens/b')).toBe('scenes/*/tokens');
    expect(collectionOf('journal/j/private/gm')).toBe('journal/*/private');
  });
  it('parents avant enfants', () => {
    const sorted = sortForImport([
      { path: 'scenes/a/tokens/b', data: {} },
      { path: 'scenes/a', data: {} },
    ]);
    expect(sorted.map((d) => d.path)).toEqual(['scenes/a', 'scenes/a/tokens/b']);
  });
  it('lots', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('URL Storage', () => {
  it('chemin d’une URL de téléchargement', () => {
    expect(storagePathOfUrl(url('campaigns/c/assets/a/b c.png'))).toBe('campaigns/c/assets/a/b c.png');
    expect(storagePathOfUrl('https://exemple.fr/img.png')).toBeNull();
  });
  it('collecte dans les champs et le texte riche', () => {
    const u1 = url('campaigns/c/assets/a/x.png');
    const u2 = url('campaigns/c/portraits/u/p.webp');
    const found = collectStorageUrls({ a: u1, b: [{ html: `<img src="${u2}"> fin` }], n: 3 });
    expect([...found].sort()).toEqual([u1, u2].sort());
  });
  it('manifeste limité à la campagne source', () => {
    const own = url('campaigns/c/assets/a/x.png');
    const other = url('campaigns/z/assets/a/y.png');
    const files = fileManifest('c', [{ own, other, again: own, ext: 'https://exemple.fr/a.png' }]);
    expect(files).toEqual([{ path: 'assets/a/x.png', url: own }]);
  });
  it('portraits renommés pour l’importateur', () => {
    expect(importedFilePath('portraits/ancien/p.webp', 'moi')).toBe('portraits/moi/p.webp');
    expect(importedFilePath('assets/a/x.png', 'moi')).toBe('assets/a/x.png');
  });
  it('remplacement profond, sous-chaînes comprises', () => {
    const map = new Map([
      ['campaigns/old/', 'campaigns/new/'],
      ['https://a/1', 'https://b/2'],
    ]);
    expect(
      replaceStrings({ p: 'campaigns/old/assets/x', list: ['voir https://a/1 ici'], n: 1, z: null }, map),
    ).toEqual({ p: 'campaigns/new/assets/x', list: ['voir https://b/2 ici'], n: 1, z: null });
  });
});

describe('préparation à l’import', () => {
  it('dates, auteur et accès réinitialisés', () => {
    const d = prepareImportedDoc(
      'actors/a',
      {
        name: 'Ayla',
        createdAt: { $ts: 1 },
        updatedAt: { $ts: 2 },
        createdBy: 'ancien',
        ownerIds: ['joueur'],
        readers: ['joueur', '*'],
      },
      'moi',
    );
    expect(d).toEqual({
      name: 'Ayla',
      createdAt: NOW,
      updatedAt: NOW,
      createdBy: 'moi',
      ownerIds: [],
      readers: ['*'],
    });
    expect(prepareImportedDoc('journal/j', { readers: ['joueur'] }, 'moi')).toEqual({ readers: [] });
  });
  it('paquets remélangés', () => {
    const d = prepareImportedDoc('decks/d', { cardIds: ['a', 'b'], drawn: ['a'], discard: ['a'] }, 'moi');
    expect(d).toMatchObject({ drawn: [], discard: [] });
  });
});

describe('lecture d’archive', () => {
  it('accepte une archive valide et la normalise', () => {
    const a = parseArchive(JSON.parse(JSON.stringify(archive())));
    expect(a.campaign.name).toBe('Brumes');
    expect(archiveStats(a)).toEqual({ scenes: 1, tokens: 1, actors: 1, journal: 0, assets: 1, files: 1 });
  });
  it('refuse un autre format, une version future, un chemin piégé', () => {
    expect(() => parseArchive({ format: 'autre' })).toThrow(/archive/);
    expect(() => parseArchive({ ...archive(), version: 99 })).toThrow(/récente/);
    expect(() => parseArchive(archive({ docs: [{ path: 'members/x', data: {} }] }))).toThrow(/inconnue/);
    expect(() => parseArchive(archive({ docs: [{ path: 'scenes/../x', data: {} }] }))).toThrow(/chemin/);
    expect(() => parseArchive(archive({ files: [{ path: '../../users/x/a.png', url: 'u' }] }))).toThrow(
      /fichier/,
    );
  });
  it('borne les champs de campagne', () => {
    const a = parseArchive({ ...archive(), campaign: { name: '', maxPlayers: 999 } });
    expect(a.campaign.name).toBe('Campagne importée');
    expect(a.campaign.maxPlayers).toBe(50);
  });
});

it('nom de fichier d’export', () => {
  expect(archiveFileName('Les Brumes d’Ébène !', new Date('2026-12-08T10:00:00Z'))).toBe(
    'les-brumes-d-ebene-2026-12-08.onlineboard.json',
  );
});

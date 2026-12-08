import {
  type AbilityRules,
  D20_POINT_BUY,
  type FieldDef,
  type NumberField,
  type ResourceField,
  type RuleSystem,
  type SelectField,
} from './system';

/** Gabarits de depart (generiques, librement modifiables par le MJ). */
export type TemplateId = 'blank' | 'd20' | 'd100' | 'pool' | 'narrative';

const base = { description: '', playerEditable: false, gmOnly: false };

const num = (id: string, label: string, extra: Partial<NumberField> = {}): NumberField => ({
  ...base,
  type: 'number',
  id,
  label,
  default: 0,
  min: null,
  max: null,
  modifier: null,
  roll: null,
  ...extra,
});
const text = (id: string, label: string, long = false): FieldDef => ({
  ...base,
  type: long ? 'longtext' : 'text',
  id,
  label,
  default: '',
  playerEditable: true,
});
const select = (id: string, label: string, options: string[]): SelectField => ({
  ...base,
  type: 'select',
  id,
  label,
  options: options.map((o) => ({ value: o.toLowerCase().replace(/\s+/g, '_'), label: o })),
  default: options[0]!.toLowerCase().replace(/\s+/g, '_'),
});
const resource = (id: string, label: string, max: string): ResourceField => ({
  ...base,
  type: 'resource',
  id,
  label,
  max,
  playerEditable: true,
});

function blank(): RuleSystem {
  return {
    version: 1,
    fields: [text('concept', 'Concept'), text('notes', 'Notes', true)],
    layout: {
      tabs: [
        {
          id: 'main',
          title: 'Fiche',
          sections: [{ id: 's1', title: 'Identité', columns: 1, fieldIds: ['concept', 'notes'] }],
        },
      ],
    },
    creation: {
      enabled: true,
      steps: [{ id: 'id', title: 'Identité', description: '', fieldIds: ['concept'] }],
      abilities: null,
    },
    rolls: [],
    tokenBar: null,
  };
}

function d20(): RuleSystem {
  const abilities: Array<[string, string]> = [
    ['for', 'Force'],
    ['dex', 'Dextérité'],
    ['con', 'Constitution'],
    ['int', 'Intelligence'],
    ['sag', 'Sagesse'],
    ['cha', 'Charisme'],
  ];
  const abilityFields = abilities.map(([id, label]) =>
    num(id, label, {
      default: 10,
      min: 1,
      max: 30,
      modifier: `floor((@${id} - 10) / 2)`,
      roll: '1d20 + @self.mod',
    }),
  );
  const fields: FieldDef[] = [
    select('classe', 'Classe', ['Guerrier', 'Magicien', 'Roublard', 'Clerc', 'Rôdeur', 'Barde']),
    text('origine', 'Origine'),
    text('historique', 'Historique'),
    num('niveau', 'Niveau', { default: 1, min: 1, max: 20 }),
    num('xp', 'Expérience', { min: 0, playerEditable: false }),
    ...abilityFields,
    {
      ...base,
      type: 'formula',
      id: 'maitrise',
      label: 'Bonus de maîtrise',
      formula: '2 + floor((@niveau - 1) / 4)',
      roll: null,
    },
    { ...base, type: 'formula', id: 'ca', label: 'Classe d’armure', formula: '10 + @dex.mod', roll: null },
    {
      ...base,
      type: 'formula',
      id: 'initiative',
      label: 'Initiative',
      formula: '@dex.mod',
      roll: '1d20 + @self',
    },
    resource('pv', 'Points de vie', '8 + @con.mod + (@niveau - 1) * (5 + @con.mod)'),
    num('vitesse', 'Vitesse (m)', { default: 9, min: 0 }),
    {
      ...base,
      type: 'list',
      id: 'competences',
      label: 'Compétences',
      columns: [
        { id: 'nom', label: 'Compétence', type: 'text' },
        { id: 'bonus', label: 'Bonus', type: 'number' },
      ],
      roll: '1d20 + @row.bonus',
      playerEditable: true,
    },
    {
      ...base,
      type: 'list',
      id: 'inventaire',
      label: 'Inventaire',
      columns: [
        { id: 'objet', label: 'Objet', type: 'text' },
        { id: 'qte', label: 'Qté', type: 'number' },
      ],
      roll: null,
      playerEditable: true,
    },
    text('notes', 'Notes', true),
  ];
  const ab: AbilityRules = {
    fieldIds: abilities.map(([id]) => id),
    methods: ['pointbuy', 'roll', 'manual'],
    pointBuy: { budget: 27, min: 8, max: 15, costs: D20_POINT_BUY },
    rollExpression: '4d6kh3',
  };
  return {
    version: 1,
    fields,
    layout: {
      tabs: [
        {
          id: 'main',
          title: 'Personnage',
          sections: [
            {
              id: 'ident',
              title: 'Identité',
              columns: 4,
              fieldIds: ['classe', 'origine', 'historique', 'niveau', 'xp'],
            },
            { id: 'carac', title: 'Caractéristiques', columns: 3, fieldIds: abilities.map(([id]) => id) },
            {
              id: 'combat',
              title: 'Combat',
              columns: 4,
              fieldIds: ['pv', 'ca', 'initiative', 'maitrise', 'vitesse'],
            },
            { id: 'comp', title: 'Compétences', columns: 1, fieldIds: ['competences'] },
          ],
        },
        {
          id: 'equip',
          title: 'Équipement & notes',
          sections: [{ id: 'inv', title: 'Inventaire', columns: 1, fieldIds: ['inventaire', 'notes'] }],
        },
      ],
    },
    creation: {
      enabled: true,
      steps: [
        {
          id: 'id',
          title: 'Identité',
          description: 'Qui est ton personnage ?',
          fieldIds: ['classe', 'origine', 'historique'],
        },
        {
          id: 'carac',
          title: 'Caractéristiques',
          description: 'Répartis tes points ou lance les dés.',
          fieldIds: [],
        },
        {
          id: 'fin',
          title: 'Derniers détails',
          description: 'Compétences maîtrisées, équipement de départ.',
          fieldIds: ['competences', 'inventaire'],
        },
      ],
      abilities: ab,
    },
    rolls: [
      { id: 'attaque', label: 'Attaque', expression: '1d20 + @maitrise + @for.mod' },
      { id: 'avantage', label: 'Jet avec avantage', expression: '2d20kh1' },
    ],
    tokenBar: 'pv',
  };
}

function d100(): RuleSystem {
  const skills: Array<[string, string, number]> = [
    ['combat', 'Combat', 40],
    ['discretion', 'Discrétion', 30],
    ['perception', 'Perception', 35],
    ['persuasion', 'Persuasion', 30],
    ['erudition', 'Érudition', 25],
    ['survie', 'Survie', 30],
  ];
  return {
    version: 1,
    fields: [
      text('occupation', 'Occupation'),
      num('age', 'Âge', { default: 30, min: 0, playerEditable: false }),
      ...skills.map(([id, label, d]) =>
        num(id, label, { default: d, min: 1, max: 99, roll: '1d100<=@self' }),
      ),
      resource('pv', 'Points de vie', '12'),
      resource('sang_froid', 'Sang-froid', '50'),
      text('notes', 'Notes', true),
    ],
    layout: {
      tabs: [
        {
          id: 'main',
          title: 'Personnage',
          sections: [
            { id: 'ident', title: 'Identité', columns: 2, fieldIds: ['occupation', 'age'] },
            { id: 'etat', title: 'État', columns: 2, fieldIds: ['pv', 'sang_froid'] },
            { id: 'comp', title: 'Compétences (%)', columns: 3, fieldIds: skills.map(([id]) => id) },
            { id: 'notes', title: 'Notes', columns: 1, fieldIds: ['notes'] },
          ],
        },
      ],
    },
    creation: {
      enabled: true,
      steps: [{ id: 'id', title: 'Identité', description: '', fieldIds: ['occupation', 'age'] }],
      abilities: {
        fieldIds: skills.map(([id]) => id),
        methods: ['pointbuy', 'manual'],
        pointBuy: { budget: 60, min: 10, max: 80, costs: null },
        rollExpression: '3d6*5',
      },
    },
    rolls: [],
    tokenBar: 'pv',
  };
}

function pool(): RuleSystem {
  const attrs: Array<[string, string]> = [
    ['physique', 'Physique'],
    ['finesse', 'Finesse'],
    ['esprit', 'Esprit'],
    ['presence', 'Présence'],
  ];
  return {
    version: 1,
    fields: [
      text('concept', 'Concept'),
      ...attrs.map(([id, label]) => num(id, label, { default: 2, min: 1, max: 5, roll: '(@self)d10>=7' })),
      resource('sante', 'Santé', '@physique + 5'),
      resource('volonte', 'Volonté', '@esprit + 3'),
      text('notes', 'Notes', true),
    ],
    layout: {
      tabs: [
        {
          id: 'main',
          title: 'Personnage',
          sections: [
            { id: 'ident', title: 'Concept', columns: 1, fieldIds: ['concept'] },
            { id: 'attr', title: 'Attributs (dés)', columns: 4, fieldIds: attrs.map(([id]) => id) },
            { id: 'etat', title: 'État', columns: 2, fieldIds: ['sante', 'volonte'] },
            { id: 'notes', title: 'Notes', columns: 1, fieldIds: ['notes'] },
          ],
        },
      ],
    },
    creation: {
      enabled: true,
      steps: [{ id: 'id', title: 'Concept', description: '', fieldIds: ['concept'] }],
      abilities: {
        fieldIds: attrs.map(([id]) => id),
        methods: ['pointbuy'],
        pointBuy: { budget: 6, min: 1, max: 4, costs: null },
        rollExpression: '1d4',
      },
    },
    rolls: [{ id: 'chance', label: 'Coup de chance', expression: '1d10>=7' }],
    tokenBar: 'sante',
  };
}

function narrative(): RuleSystem {
  const attrs: Array<[string, string]> = [
    ['audace', 'Audace'],
    ['ruse', 'Ruse'],
    ['coeur', 'Cœur'],
  ];
  return {
    version: 1,
    fields: [
      text('concept', 'Concept'),
      text('motivation', 'Motivation'),
      ...attrs.map(([id, label]) => num(id, label, { default: 0, min: -1, max: 3, roll: '2d6 + @self' })),
      resource('stress', 'Stress', '6'),
      text('notes', 'Notes', true),
    ],
    layout: {
      tabs: [
        {
          id: 'main',
          title: 'Personnage',
          sections: [
            { id: 'ident', title: 'Qui', columns: 2, fieldIds: ['concept', 'motivation'] },
            { id: 'attr', title: 'Approches', columns: 3, fieldIds: attrs.map(([id]) => id) },
            { id: 'etat', title: 'État', columns: 1, fieldIds: ['stress', 'notes'] },
          ],
        },
      ],
    },
    creation: {
      enabled: true,
      steps: [{ id: 'id', title: 'Qui es-tu ?', description: '', fieldIds: ['concept', 'motivation'] }],
      abilities: {
        fieldIds: attrs.map(([id]) => id),
        methods: ['pointbuy'],
        pointBuy: { budget: 3, min: -1, max: 2, costs: null },
        rollExpression: '1d3',
      },
    },
    rolls: [],
    tokenBar: 'stress',
  };
}

export function systemFromTemplate(id: TemplateId): RuleSystem {
  switch (id) {
    case 'd20':
      return d20();
    case 'd100':
      return d100();
    case 'pool':
      return pool();
    case 'narrative':
      return narrative();
    default:
      return blank();
  }
}

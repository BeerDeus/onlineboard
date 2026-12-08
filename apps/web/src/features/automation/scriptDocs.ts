/** Reference de l'API des scripts (affichee dans l'atelier et reprise dans docs/SCRIPTING.md). */
export const SCRIPT_API: Array<[string, string]> = [
  [
    'ob.event',
    'Événement déclencheur : enter, leave, bar-zero, turn-start, round-start, door-open, crit, manual.',
  ],
  ['ob.token', 'Jeton concerné ({ id, name, x, y, hidden, conditions, bar, player }) ou null.'],
  ['ob.tokens', 'Tous les jetons de la scène active.'],
  ['ob.region', 'Nom de la région franchie (enter / leave), sinon null.'],
  ['ob.round', 'Round de combat en cours (0 hors combat).'],
  [
    'ob.regions / ob.doors',
    'Régions ({ id, name, x, y } au centre) et portes ({ id, open, locked }) de la scène.',
  ],
  ['ob.find(nom)', 'Premier jeton dont le nom contient « nom ».'],
  ['ob.chat(texte, { secret })', 'Message dans le chat ; secret : visible du MJ seulement.'],
  ['ob.whisper(texte)', 'Raccourci de ob.chat(texte, { secret: true }).'],
  ['ob.roll(formule, libellé, { secret })', 'Lance les dés, publie le jet et renvoie { total, text, crit }.'],
  [
    'ob.damage(jeton, n) / ob.heal(jeton, n)',
    'Retire / rend n points à la jauge du jeton (ou de sa fiche liée).',
  ],
  [
    'ob.addCondition(jeton, état) / ob.removeCondition',
    'Ajoute ou retire un état (« à terre », « empoisonné »…).',
  ],
  ['ob.move(jeton, x, y) / ob.moveToRegion(jeton, nom)', 'Déplace un jeton (aimanté à la grille).'],
  ['ob.door(id, état)', 'Porte : "open", "close", "lock" ou "unlock".'],
  ['ob.sound(url, volume, nom)', 'Joue un effet sonore chez toute la table.'],
  ['ob.playlist(id, stop)', 'Lance (ou arrête si stop) une playlist.'],
  ['ob.showJournal(id) / ob.scene(id)', 'Montre une page du journal / change la scène des joueurs.'],
  ['ob.notify(texte)', 'Notification pour le MJ seulement (hors chat).'],
  ['ob.random(n) / console.log(…)', 'Entier de 1 à n ; journal visible dans « Tester ».'],
];

export const SCRIPT_EXAMPLE = `// Piège à fosse : jet de sauvegarde, puis chute si raté.
if (!ob.token) return;
const save = ob.roll('1d20', 'Sauvegarde de ' + ob.token.name);
if (save.total < 12) {
  ob.chat(ob.token.name + ' bascule dans la fosse !');
  ob.damage(ob.token, ob.roll('2d6', 'Chute').total);
  ob.addCondition(ob.token, 'à terre');
} else {
  ob.chat(ob.token.name + ' se rattrape au bord.');
}
`;

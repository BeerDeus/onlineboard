# Scripts d’automatisation (niveau 3)

Les scripts complètent les déclencheurs visuels (onglet **Automatisation** du hub de campagne).
Un script est du JavaScript exécuté dans un **bac à sable QuickJS** (WebAssembly) : il n’a accès ni au DOM, ni au réseau, ni à Firebase.
Il **décrit** des actions via l’objet `ob`. La table les applique ensuite, dans l’ordre.

## Modèle d’exécution
- Exécution **dans le navigateur du MJ** : un seul onglet par MJ est « exécutant » (verrou Web Locks `ob-automation-<campagne>`). L’indicateur « ● active ici » apparaît dans le panneau *Outils* de la table.
- Sans MJ connecté, rien ne se déclenche (pas de Cloud Functions).
- Un script est lancé :
  - par l’action **Script** d’un déclencheur (régions, portes, combat, critiques, jauge à zéro) ;
  - à la main avec « Exécuter » (panneau Outils, sur le jeton sélectionné) ;
  - à blanc avec « Tester » dans l’atelier, qui affiche les actions produites sans les appliquer.
- Le code est le corps d’une fonction : `return` est permis pour sortir tôt.
- Les valeurs de `ob.roll()` sont calculées immédiatement : le résultat est connu du script, puis le jet est publié dans le chat.

## Limites
| Limite | Valeur |
|---|---|
| Durée | 1000 ms (interruption) |
| Mémoire | 16 Mo |
| Pile | 512 Ko |
| Actions par exécution | 60 |
| Taille du code | 20 000 caractères |

Une boucle infinie ou une exception arrête le script ; l’erreur est notée pour le MJ seulement.
Les actions émises avant l’erreur sont tout de même appliquées.

## API `ob`
| Élément | Rôle |
|---|---|
| `ob.event` | Événement déclencheur : `enter`, `leave`, `bar-zero`, `turn-start`, `round-start`, `door-open`, `crit`, `manual`. |
| `ob.token` | Jeton concerné `{ id, name, x, y, hidden, conditions, bar, player }` ou `null`. |
| `ob.tokens` | Tous les jetons de la scène active. |
| `ob.region` | Nom de la région franchie (`enter` / `leave`), sinon `null`. |
| `ob.round` | Round de combat en cours (0 hors combat). |
| `ob.regions` / `ob.doors` | Régions `{ id, name, x, y }` (centre) et portes `{ id, open, locked }` de la scène. |
| `ob.args` | Arguments libres (réservé). |
| `ob.find(nom)` | Premier jeton dont le nom contient `nom`. |
| `ob.chat(texte, { secret })` | Message dans le chat ; `secret` : visible du MJ seulement. |
| `ob.whisper(texte)` | Raccourci de `ob.chat(texte, { secret: true })`. |
| `ob.roll(formule, libellé, { secret })` | Lance les dés, publie le jet et renvoie `{ total, text, crit }`. |
| `ob.damage(jeton, n)` / `ob.heal(jeton, n)` | Retire / rend `n` points à la jauge du jeton (ou de sa fiche liée), bornés. |
| `ob.addCondition(jeton, état)` / `ob.removeCondition(jeton, état)` | Ajoute ou retire un état. |
| `ob.move(jeton, x, y)` / `ob.moveToRegion(jeton, nom)` | Déplace un jeton (aimanté à la grille), même scène. |
| `ob.door(id, état)` | Porte : `"open"`, `"close"`, `"lock"`, `"unlock"`. |
| `ob.sound(url, volume, nom)` | Joue un effet sonore chez toute la table. |
| `ob.playlist(id, stop)` | Lance (ou arrête si `stop`) une playlist. |
| `ob.showJournal(id)` / `ob.scene(id)` | Montre une page du journal / change la scène des joueurs. |
| `ob.notify(texte)` | Note pour le MJ seulement. |
| `ob.random(n)` | Entier de 1 à `n`. |
| `ob.log(…)` / `console.log(…)` | Journal visible dans « Tester ». |

`jeton` accepte un objet jeton (`ob.token`, `ob.find(...)`) ou son identifiant.

## Exemples
### Fosse
```js
if (!ob.token) return;
const save = ob.roll('1d20', 'Sauvegarde de ' + ob.token.name);
if (save.total < 12) {
  ob.chat(ob.token.name + ' bascule dans la fosse !');
  ob.damage(ob.token, ob.roll('2d6', 'Chute').total);
  ob.addCondition(ob.token, 'à terre');
} else {
  ob.chat(ob.token.name + ' se rattrape au bord.');
}
```

### Autel maudit (aveugle et referme toutes les portes)
```js
if (!ob.token) return;
ob.chat('Une lueur noire jaillit de l’autel.');
ob.addCondition(ob.token, 'aveuglé');
for (const d of ob.doors) if (d.open) ob.door(d.id, 'close');
```

### Renforts au round 3
```js
if (ob.round !== 3) return;
ob.whisper('Les renforts arrivent par la porte nord.');
ob.sound('https://exemple.org/cor.mp3', 0.8, 'Cor');
const chef = ob.find('Capitaine');
if (chef) ob.moveToRegion(chef, 'Porte nord');
```

## Déclencheurs (niveau 2, sans code)
- **Quand** : entrée / sortie de région, jauge à zéro, début de tour, début de round, porte ouverte, coup critique, manuel.
- **Si** : qui (tous, PJ, PNJ, nom), une seule fois, chance en %.
- **Alors** (≤ 12 actions) : message, jet, dégâts, état, page du journal, son, playlist, porte, téléportation vers une région, scène, table aléatoire, script.
- Texte des messages : `{jeton}`, `{region}`, `{round}` sont remplacés.
- Le bouton « Piège » de l’outil Régions crée un piège prêt à l’emploi (message + 2d6 dégâts, une fois, PJ seulement).

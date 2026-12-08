import {
  TRIGGER_ACTION_LABELS,
  TRIGGER_EVENT_LABELS,
  TRIGGER_WHO_LABELS,
  type TriggerDoc,
} from '@onlineboard/shared';

/** Resume lisible : « Joueur · 1 fois · 50 % → Message, Dégâts au jeton ». */
export function describeTrigger(t: TriggerDoc): string {
  const c = t.condition;
  const bits: string[] = [];
  if (t.event.type !== 'enter' && t.event.type !== 'leave') bits.push(TRIGGER_EVENT_LABELS[t.event.type]);
  else bits.push(t.event.type === 'enter' ? 'À l’entrée' : 'À la sortie');
  if (c.who !== 'any') bits.push(c.who === 'named' ? `jeton « ${c.name} »` : TRIGGER_WHO_LABELS[c.who]);
  if (c.once) bits.push('une fois');
  if (c.chance < 100) bits.push(`${c.chance} %`);
  const acts = t.actions.map((a) => TRIGGER_ACTION_LABELS[a.type]).join(', ') || 'aucune action';
  return `${bits.join(' · ')} → ${acts}`;
}

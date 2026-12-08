import type { Token, WithId } from '@onlineboard/shared';
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { loadTexture } from './textures';

export const C = {
  night950: 0x0a0f0e,
  night900: 0x0f1614,
  night700: 0x24332d,
  vellum50: 0xf7f0e1,
  vellum100: 0xebe2cd,
  vellum400: 0x8b8471,
  wax500: 0xdc4f2f,
  wax400: 0xec6a4a,
  verdigris: 0x5cc0a8,
  ochre: 0xe2b65c,
  crimson: 0xe0475f,
  ochre400: 0xe2b65c,
  verdigris400: 0x5cc0a8,
  crimson500: 0xe0475f,
  lapis400: 0x8ea6e6,
};

export const hex = (color: string) => Number.parseInt(color.replace('#', ''), 16);

export interface TokenRenderContext {
  gridSize: number;
  isGM: boolean;
  uid: string;
}

const LABEL_FONT = 'Instrument Sans Variable, sans-serif';

/**
 * Representation d'un jeton : disque masque + liseré colore (ou image libre pour les objets),
 * nom, jauge, etats, halo de selection.
 */
export class TokenSprite extends Container {
  readonly tokenId: string;
  data!: WithId<Token>;
  private readonly body = new Container();
  private readonly ring = new Graphics();
  private readonly fallback = new Graphics();
  private readonly mask_ = new Graphics();
  private readonly selection = new Graphics();
  private readonly nameText = new Text({
    text: '',
    style: { fontFamily: LABEL_FONT, fontSize: 13, fill: C.vellum50, fontWeight: '600' },
    resolution: 2,
  });
  private readonly nameBg = new Graphics();
  private readonly initials = new Text({
    text: '',
    style: { fontFamily: 'Fraunces Variable, serif', fontSize: 28, fill: C.vellum50 },
    resolution: 2,
  });
  private readonly bar = new Graphics();
  private readonly conditions = new Text({
    text: '',
    style: { fontFamily: 'IBM Plex Mono, monospace', fontSize: 10, fill: C.ochre, letterSpacing: 0.5 },
    resolution: 2,
  });
  private sprite: Sprite | null = null;
  private imageUrl: string | null = null;
  /** Empreinte de l'apparence : un simple deplacement ne redessine rien. */
  private visualKey = '';
  private selected = false;
  private turn = false;
  private readonly turnRing = new Graphics();
  private ctx!: TokenRenderContext;

  /** Position cible pour l'interpolation des deplacements distants. */
  target = { x: 0, y: 0 };

  constructor(token: WithId<Token>, ctx: TokenRenderContext) {
    super();
    this.tokenId = token.id;
    this.eventMode = 'static';
    this.body.addChild(this.fallback, this.initials, this.ring);
    this.addChild(
      this.turnRing,
      this.selection,
      this.body,
      this.bar,
      this.nameBg,
      this.nameText,
      this.conditions,
    );
    this.update(token, ctx);
    this.position.set(token.x, token.y);
    this.target = { x: token.x, y: token.y };
  }

  get radius(): number {
    return (this.data.size * this.ctx.gridSize) / 2;
  }

  canMove(): boolean {
    if (this.ctx.isGM) return true;
    return this.data.ownerIds.includes(this.ctx.uid) && !this.data.locked && this.data.layer === 'token';
  }

  isOwned(): boolean {
    return this.ctx.isGM || this.data.ownerIds.includes(this.ctx.uid);
  }

  setSelected(v: boolean) {
    if (this.selected === v) return;
    this.selected = v;
    this.drawSelection();
  }

  /** Marque du combattant dont c'est le tour (couronne d'ocre en pointilles). */
  setTurn(v: boolean) {
    if (this.turn === v) return;
    this.turn = v;
    this.drawTurn();
  }

  private drawTurn() {
    this.turnRing.clear();
    if (!this.turn) return;
    const r = this.radius;
    const w = Math.max(2, r * 0.08);
    const R = r + w * 5;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / n / 2;
      this.turnRing
        .moveTo(Math.cos(a0) * R, Math.sin(a0) * R)
        .arc(0, 0, R, a0, a1)
        .stroke({ color: C.ochre, width: w, alpha: 0.95 });
    }
  }

  update(token: WithId<Token>, ctx: TokenRenderContext) {
    this.data = token;
    this.ctx = ctx;
    // Les textes Pixi regenerent leur texture a chaque changement de style : on ne redessine
    // que si l'apparence change (pas pour x/y, altitude, vision ou horodatages).
    const key = JSON.stringify([
      token.name,
      token.imageUrl,
      token.size,
      token.rotation,
      token.layer,
      token.hidden,
      token.locked,
      token.ownerIds,
      token.color,
      token.showName,
      token.bar,
      token.conditions,
      ctx.gridSize,
      ctx.isGM,
      ctx.uid,
    ]);
    if (key === this.visualKey) return;
    this.visualKey = key;
    const r = this.radius;
    const isObject = token.layer === 'object';

    this.alpha = token.hidden ? 0.45 : 1;
    this.cursor = this.canMove() ? 'grab' : 'pointer';
    this.body.rotation = (token.rotation * Math.PI) / 180;
    this.zIndex = isObject ? 0 : 10;

    // Disque de repli (initiales) tant que l'image n'est pas chargee / absente
    this.fallback.clear();
    if (!isObject || !token.imageUrl) {
      this.fallback.circle(0, 0, r).fill({ color: C.night900 });
      this.fallback.circle(0, 0, r * 0.86).fill({ color: hex(token.color), alpha: 0.25 });
    }
    this.initials.text = token.imageUrl ? '' : initialsOf(token.name);
    this.initials.style.fontSize = Math.max(10, r * 0.8);
    this.initials.anchor.set(0.5);

    // Liseré
    this.ring.clear();
    if (!isObject) {
      const w = Math.max(2, r * 0.09);
      this.ring.circle(0, 0, r - w / 2).stroke({ color: hex(token.color), width: w });
      this.ring.circle(0, 0, r).stroke({ color: C.night950, width: 1, alpha: 0.8 });
    }

    // Image
    if (token.imageUrl !== this.imageUrl) {
      this.imageUrl = token.imageUrl;
      if (this.sprite) {
        this.sprite.destroy();
        this.sprite = null;
      }
      if (token.imageUrl) {
        const url = token.imageUrl;
        loadTexture(url)
          .then((tex) => {
            if (this.destroyed || this.imageUrl !== url) return;
            this.sprite = new Sprite(tex);
            this.sprite.anchor.set(0.5);
            this.body.addChildAt(this.sprite, 1);
            this.layoutSprite();
          })
          .catch(() => {
            this.initials.text = initialsOf(token.name);
          });
      }
    }
    this.layoutSprite();

    // Nom
    const showLabel = token.name && (token.showName || ctx.isGM || this.isOwned());
    this.nameText.text = showLabel ? token.name : '';
    this.nameText.style.fontSize = clamp(r * 0.36, 11, 22);
    this.nameText.anchor.set(0.5, 0);
    this.nameText.position.set(0, r + 6);
    this.nameBg.clear();
    if (showLabel) {
      const w = this.nameText.width + 10;
      const h = this.nameText.height + 2;
      this.nameBg
        .rect(-w / 2, r + 5, w, h)
        .fill({ color: C.night950, alpha: token.showName ? 0.8 : 0.5 })
        .stroke({ color: hex(token.color), width: 1, alpha: 0.6 });
    }

    // Jauge
    this.bar.clear();
    const showBar = token.bar && (token.bar.public || ctx.isGM || this.isOwned());
    if (showBar && token.bar) {
      const w = r * 1.6;
      const h = Math.max(4, r * 0.12);
      const ratio = token.bar.max > 0 ? clamp(token.bar.value / token.bar.max, 0, 1) : 0;
      const color = ratio > 0.5 ? C.verdigris : ratio > 0.25 ? C.ochre : C.crimson;
      const y = -r - h - 4;
      this.bar.rect(-w / 2, y, w, h).fill({ color: C.night950, alpha: 0.85 });
      this.bar.rect(-w / 2, y, w * ratio, h).fill({ color });
      this.bar.rect(-w / 2, y, w, h).stroke({ color: C.night950, width: 1 });
    }

    // Etats
    this.conditions.text = token.conditions.length ? token.conditions.join(' · ').toUpperCase() : '';
    this.conditions.style.fontSize = clamp(r * 0.2, 9, 14);
    this.conditions.anchor.set(0.5, 1);
    this.conditions.position.set(0, showBar ? -r - Math.max(4, r * 0.12) - 8 : -r - 4);

    this.hitArea = { contains: (x: number, y: number) => x * x + y * y <= r * r };
    this.drawSelection();
  }

  private layoutSprite() {
    if (!this.sprite) return;
    const r = this.radius;
    const tex = this.sprite.texture;
    if (this.data.layer === 'object') {
      // Objet : image entiere, cote le plus long = taille en cases
      const k = (r * 2) / Math.max(tex.width, tex.height);
      this.sprite.scale.set(k);
      this.sprite.mask = null;
      this.mask_.clear();
    } else {
      const k = (r * 2) / Math.min(tex.width, tex.height);
      this.sprite.scale.set(k);
      this.mask_
        .clear()
        .circle(0, 0, r * 0.94)
        .fill(0xffffff);
      if (!this.mask_.parent) this.body.addChild(this.mask_);
      this.sprite.mask = this.mask_;
    }
  }

  private drawSelection() {
    this.drawTurn();
    this.selection.clear();
    if (!this.selected) return;
    const r = this.radius;
    const w = Math.max(2, r * 0.07);
    if (this.data.layer === 'object') {
      this.selection.rect(-r - 4, -r - 4, 2 * r + 8, 2 * r + 8).stroke({ color: C.wax400, width: w });
    } else {
      this.selection.circle(0, 0, r + w * 1.8).stroke({ color: C.wax400, width: w });
      // Reperes cardinaux (style boussole)
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const x = Math.cos(a) * (r + w * 3.6);
        const y = Math.sin(a) * (r + w * 3.6);
        this.selection.circle(x, y, w * 0.9).fill(C.wax400);
      }
    }
  }
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  );
}

export function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

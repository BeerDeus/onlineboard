import type { Asset, AssetKind, WithId } from '@onlineboard/shared';
import { Dialog } from '@/ui/Dialog';
import { AssetBrowser } from './AssetBrowser';

/** Selection d'un fichier de la bibliotheque (couverture, carte, token, musique…). */
export function AssetPickerDialog({
  cid,
  open,
  onOpenChange,
  kinds,
  title = 'Choisir dans la bibliothèque',
  multiple = false,
  onPick,
}: {
  cid: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kinds?: AssetKind[];
  title?: string;
  /** Laisse la fenetre ouverte pour choisir plusieurs fichiers. */
  multiple?: boolean;
  onPick: (asset: WithId<Asset>) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={
        multiple
          ? 'Clique sur chaque fichier à ajouter, puis ferme la fenêtre.'
          : 'Clique sur un fichier pour le sélectionner, ou importe-en un nouveau.'
      }
      size="full"
    >
      {open && (
        <AssetBrowser
          cid={cid}
          mode="pick"
          kinds={kinds}
          onPick={(a) => {
            onPick(a);
            if (!multiple) onOpenChange(false);
          }}
        />
      )}
    </Dialog>
  );
}

import { type ReactNode, useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Input } from './Field';

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirmer',
  danger,
  typeToConfirm,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Texte a retaper pour confirmer (actions irreversibles). */
  typeToConfirm?: string;
  onConfirm: () => Promise<void> | void;
  /** Contenu personnalise (remplace le texte par defaut). */
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const blocked = !!typeToConfirm && typed.trim() !== typeToConfirm;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setTyped('');
        onOpenChange(o);
      }}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            disabled={blocked}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onOpenChange(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children ? (
        children
      ) : typeToConfirm ? (
        <div className="flex flex-col gap-2 text-sm text-vellum-300">
          <p>
            Tape <strong className="text-vellum-100">{typeToConfirm}</strong> pour confirmer.
          </p>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </div>
      ) : (
        <p className="text-sm text-vellum-300">Cette action est définitive.</p>
      )}
    </Dialog>
  );
}

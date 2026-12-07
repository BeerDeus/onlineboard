import { ImagePlus, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { AssetPickerDialog } from '@/features/assets/AssetPickerDialog';
import { errorMessage } from '@/lib/errors';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { uploadPortrait } from './api';

/** Portrait : import direct (tous) ou choix dans la bibliotheque (MJ). */
export function PortraitPicker({
  cid,
  uid,
  isGM,
  name,
  value,
  onChange,
}: {
  cid: string;
  uid: string;
  isGM: boolean;
  name: string;
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  return (
    <div className="flex items-center gap-4">
      <Avatar name={name || '?'} src={value} size={84} color="var(--color-wax-500)" />
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            loading={busy}
            icon={<Upload className="h-3.5 w-3.5" />}
            onClick={() => input.current?.click()}
          >
            Importer un portrait
          </Button>
          {isGM && (
            <Button size="sm" icon={<ImagePlus className="h-3.5 w-3.5" />} onClick={() => setPicking(true)}>
              Bibliothèque
            </Button>
          )}
          {value && (
            <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
              Retirer
            </Button>
          )}
        </div>
        <p className="text-[11px] text-vellum-400">Image redimensionnée automatiquement (512 px).</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (file.size > 20 * 1024 * 1024) {
            toast.error('Image trop lourde (20 Mo max).');
            return;
          }
          setBusy(true);
          try {
            onChange(await uploadPortrait(cid, uid, file));
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      />
      {isGM && (
        <AssetPickerDialog
          cid={cid}
          open={picking}
          onOpenChange={setPicking}
          kinds={['image']}
          title="Portrait"
          onPick={(a) => onChange(a.url)}
        />
      )}
    </div>
  );
}

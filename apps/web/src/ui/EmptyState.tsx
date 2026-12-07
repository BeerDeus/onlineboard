import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="panel panel-ornate hatch flex flex-col items-center gap-4 px-6 py-16 text-center [--cut:20px]">
      <div className="hex flex h-14 w-14 items-center justify-center bg-night-700 text-wax-400 [&>svg]:h-6 [&>svg]:w-6">
        {icon}
      </div>
      <h3 className="text-2xl text-vellum-50">{title}</h3>
      {description && <p className="max-w-md text-sm leading-relaxed text-vellum-300">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

import type { ReactNode } from 'react';
export default function EmptyState({
  eyebrow,
  title,
  children,
  action,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h2>{title}</h2>
      {children !== undefined && children !== null && children !== false && children !== '' && (
        <p>{children}</p>
      )}
      {action}
    </div>
  );
}

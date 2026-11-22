import type { Payment } from '../lib/types';
import { initialsOf, PROVIDER_BY_ID } from '../data/providers';

export default function Badge({ payment, size, dimmed }: { payment: Payment; size: 'xs' | 'md' | 'lg'; dimmed?: boolean }) {
  const provider = payment.providerId ? PROVIDER_BY_ID[payment.providerId] : undefined;
  const label = initialsOf(provider?.name ?? payment.name);
  return (
    <span className={`badge badge-${size} ${dimmed ? 'dimmed' : ''}`} style={{ background: payment.color }}>
      {label}
    </span>
  );
}

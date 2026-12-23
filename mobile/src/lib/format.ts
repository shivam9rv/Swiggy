export function rupees(value?: string | number | null): string {
  if (value === null || value === undefined || value === '') return '₹0';
  return `₹${value}`;
}

export function statusLabel(status?: string | null): string {
  return (status || '').replaceAll('_', ' ');
}

export function clockTime(value?: string | null): string {
  return (value || '').slice(0, 5);
}

export const FALLBACK_COVER = 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800';

export const LIFECYCLE = [
  'placed',
  'payment_confirmed',
  'restaurant_notified',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'partner_assigned',
  'partner_at_restaurant',
  'picked_up',
  'out_for_delivery',
  'delivered',
];

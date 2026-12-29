import type { MethodResult } from './distance';

const NUMBER = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SIGNED = new Intl.NumberFormat('en', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

export function formatKm(km: number): string {
  return `${NUMBER.format(km)} km`;
}

export function formatDifference({ differenceKm, differencePercent }: MethodResult): string {
  return `${SIGNED.format(differenceKm)} km (${SIGNED.format(differencePercent)}%)`;
}

const WHOLE = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

export function formatWholeKm(km: number): string {
  return `${WHOLE.format(km)} km`;
}

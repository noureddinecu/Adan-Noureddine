const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export function money(n: number): string {
  return nf.format(n).replace(/ | /g, ' ');
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

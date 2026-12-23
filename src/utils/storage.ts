export function formatShortDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

export function getPersonInitial(name: string): string {
  const clean = name.trim();
  return (clean[0] || '?').toUpperCase();
}

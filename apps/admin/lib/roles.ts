export type AdminRole = 'owner' | 'admin' | 'operator';

export function isAdminRole(role?: string | null): boolean {
  return role === 'owner' || role === 'admin';
}

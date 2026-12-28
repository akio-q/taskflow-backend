export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: number;
}

export function mapUser(row: {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
}): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt.getTime(),
  };
}

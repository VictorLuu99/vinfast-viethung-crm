import { ulid } from 'ulid';

/** Generate a new time-ordered ULID. Lowercased for consistent URLs. */
export function newId(): string {
  return ulid().toLowerCase();
}

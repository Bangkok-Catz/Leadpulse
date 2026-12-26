import { describe, expect, it } from 'vitest';
import { dbError } from './db-error';

describe('dbError', () => {
  it('turns the plain object into an Error that says what went wrong, and keeps its code', () => {
    const error = dbError({ message: 'duplicate key value', code: '23505' } as { message: string });
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('duplicate key value');
    expect(error).toMatchObject({ code: '23505' });
  });

  it('leaves a real Error as it is', () => {
    const error = new Error('offline');
    expect(dbError(error)).toBe(error);
  });
});

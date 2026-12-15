import { BadRequestException, NotFoundException } from '@nestjs/common';

/** Unwrap a Supabase result, mapping PostgREST errors to HTTP exceptions. */
export function unwrap<T>(result: { data: T | null; error: any }, notFoundMessage?: string): T {
  if (result.error) {
    const msg = result.error.message ?? 'Database error';
    if (/not found|0 rows/i.test(msg) || notFoundMessage) throw new NotFoundException(notFoundMessage ?? msg);
    throw new BadRequestException(msg);
  }
  if (result.data === null && notFoundMessage) throw new NotFoundException(notFoundMessage);
  return result.data as T;
}

/** Unwrap an RPC result ({data,error}); RPC exceptions become 400s. */
export function unwrapRpc<T>(result: { data: T | null; error: any }): T {
  if (result.error) throw new BadRequestException(result.error.message ?? 'RPC failed');
  return result.data as T;
}

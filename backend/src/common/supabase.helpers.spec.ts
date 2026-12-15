import { unwrap, unwrapRpc } from './supabase.helpers';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('supabase.helpers', () => {
  it('unwrap returns data on success', () => {
    expect(unwrap({ data: { id: 1 }, error: null })).toEqual({ id: 1 });
  });

  it('unwrap throws NotFound when message provided and data null', () => {
    expect(() => unwrap({ data: null, error: null }, 'Missing')).toThrow(NotFoundException);
  });

  it('unwrap throws BadRequest on PostgREST error', () => {
    expect(() => unwrap({ data: null, error: { message: 'duplicate key' } })).toThrow(BadRequestException);
  });

  it('unwrapRpc returns rpc data', () => {
    expect(unwrapRpc({ data: { ok: true }, error: null })).toEqual({ ok: true });
  });

  it('unwrapRpc maps rpc errors to 400', () => {
    expect(() => unwrapRpc({ data: null, error: { message: 'Transition invalide' } })).toThrow(BadRequestException);
  });
});

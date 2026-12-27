import { describe, it, expect } from 'vitest';
import { authContinueUrl, safeAuthVerifyTarget, claimReturnPath, emailClaimReturnPath } from './auth-email-navigation';
const service = 'https://project.supabase.co';
const verify = (back: string) => `${service}/auth/v1/verify?token=test-only&type=magiclink&redirect_to=${encodeURIComponent(back)}`;
describe('auth email navigation', () => {
 it('keeps the current project preview and invitation query intact', () => {
  const target=verify('https://preview--rentaconopcion.lovable.app/claim?t=fixture');
  const link=new URL(authContinueUrl(target,'es'));
  expect(link.origin).toBe('https://preview--rentaconopcion.lovable.app');
  expect(link.searchParams.get('to')).toBe(target);
  expect(link.searchParams.get('lang')).toBe('es');
 });
 it.each(['https://evil.example','https://preview--rentaconopcion.lovable.app.evil.example','https://id-preview--evil.example','http://preview--rentaconopcion.lovable.app','https://preview--another.lovable.app'])('does not route auth mail to %s', back => {
  expect(new URL(authContinueUrl(verify(back),'en')).origin).toBe('https://sucasa.com');
 });
 it.each(['https://id-preview--abc.lovable.app/claim?t=x','https://project--abc-dev.lovable.app/claim?t=x'])('preserves supported legacy preview %s', back=>expect(new URL(authContinueUrl(verify(back),'en')).origin).toBe(new URL(back).origin));
 it('accepts only the configured service verification endpoint',()=>{
  expect(safeAuthVerifyTarget(verify('https://sucasa.com'),service)).toBeTruthy();
  for(const url of ['https://evil.example/auth/v1/verify',service+'/auth/v1/verify-extra','http://project.supabase.co/auth/v1/verify','https://user:pass@project.supabase.co/auth/v1/verify','bad']) expect(safeAuthVerifyTarget(url,service)).toBeNull();
 });
 it('returns to a same-origin invitation only',()=>{
  expect(claimReturnPath('https://preview--rentaconopcion.lovable.app/claim?t=fixture','https://preview--rentaconopcion.lovable.app')).toBe('/claim?t=fixture');
  expect(claimReturnPath('https://evil.example/claim?t=fixture','https://sucasa.com')).toBe('/dashboard');
  expect(claimReturnPath(null,'https://sucasa.com')).toBe('/dashboard');
 });
});

describe('email recovery in a separate browser tab', () => {
 it('returns to the invitation carried by the validated email when storage is empty',()=>{
  expect(emailClaimReturnPath(verify('https://sucasa.com/claim?t=fixture'),service,'https://sucasa.com',null)).toBe('/claim?t=fixture');
 });
 it('prefers the clicked invitation over an older stored invitation',()=>{
  expect(emailClaimReturnPath(verify('https://sucasa.com/claim?t=new'),service,'https://sucasa.com','/claim?t=old')).toBe('/claim?t=new');
 });
 it('does not follow a cross-origin redirect or an untrusted verify URL',()=>{
  expect(emailClaimReturnPath(verify('https://other.example/claim?t=fixture'),service,'https://sucasa.com',null)).toBe('/dashboard');
  expect(emailClaimReturnPath('https://other.example/auth/v1/verify?redirect_to=https://sucasa.com/claim?t=x',service,'https://sucasa.com',null)).toBe('/dashboard');
 });
 it('retains the safe storage fallback for a malformed link',()=>{
  expect(emailClaimReturnPath('invalid',service,'https://sucasa.com','/claim?t=fixture')).toBe('/claim?t=fixture');
 });
});

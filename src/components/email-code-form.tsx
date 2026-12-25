import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { translate, type Language } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Use the established auth provider to verify the complete email code; never consume it on page load. */
export function EmailCodeForm({ email, language, onVerified }: { email?: string; language: Language; onVerified: () => void }) {
  const [enteredEmail, setEnteredEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const address = email ?? enteredEmail.trim();
  return <form className="space-y-3 text-left" onSubmit={async event => {
    event.preventDefault();
    if (busy || !/^\d{6,8}$/.test(code)) return;
    setBusy(true); setFailed(false);
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: address, token: code, type: 'email' });
      if (error || !data.session) setFailed(true); else onVerified();
    } catch { setFailed(true); } finally { setBusy(false); }
  }}>
    {!email && <label className="block text-sm">{t('emailAccess.email')}
      <Input className="mt-1 text-base sm:text-sm" type="email" autoComplete="email" required value={enteredEmail} onChange={e => setEnteredEmail(e.target.value)} />
    </label>}
    <label className="block text-sm">{t('emailAccess.code')}
      <Input className="mt-1 text-base tracking-widest" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,8}" maxLength={8} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0,8))} />
    </label>
    <Button type="submit" className="h-auto min-h-11 w-full whitespace-normal" disabled={busy || !/^\d{6,8}$/.test(code)}>{t('emailAccess.verify')}</Button>
    {failed && <p role="alert" className="text-sm text-destructive">{t('emailAccess.bad')}</p>}
  </form>;
}

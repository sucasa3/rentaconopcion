import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SignupEmail } from '../email-templates/signup';
it.each(['en','es'] as const)('renders the complete provider code in a %s signup email',language=>{
 const html=renderToStaticMarkup(<SignupEmail siteName="SuCasa" siteUrl="https://sucasa.com" recipient="fixture@example.test" confirmationUrl="https://sucasa.com/auth/continue" token="12345678" language={language}/>);
 expect(html).toContain('12345678');expect(html).toContain('https://sucasa.com/auth/continue');
});
it('does not invent a code when none is supplied',()=>{
 const html=renderToStaticMarkup(<SignupEmail siteName="SuCasa" siteUrl="https://sucasa.com" recipient="fixture@example.test" confirmationUrl="https://sucasa.com/auth/continue"/>);
 expect(html).not.toContain('Or enter this code');
});

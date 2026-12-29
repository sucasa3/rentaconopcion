import { AuthCodeRecovery } from '@/lib/email-templates/auth-code-recovery'
import { authContinueUrl as continueUrl, claimLanguage, hasAuthDestination } from '@/lib/auth-email-navigation'
import * as React from 'react'
import { createAuthEmailHandler } from '@lovable.dev/email-js'
import { createFileRoute } from '@tanstack/react-router'
import { SignupEmail } from '@/lib/email-templates/signup'
import { InviteEmail } from '@/lib/email-templates/invite'
import { MagicLinkEmail } from '@/lib/email-templates/magic-link'
import { RecoveryEmail } from '@/lib/email-templates/recovery'
import { EmailChangeEmail } from '@/lib/email-templates/email-change'
import { ReauthenticationEmail } from '@/lib/email-templates/reauthentication'

// Configuration
const SITE_NAME = "SuCasa"
const SENDER_DOMAIN = "notify.sucasa.com"
const ROOT_DOMAIN = "sucasa.com"
const FROM_DOMAIN = "notify.sucasa.com"
const SITE_URL = `https://${ROOT_DOMAIN}`

// Scanner-safe sign-in: the emailed link opens /auth/continue, which uses the
// one-time token only when a person taps the button. Preview signups land on the
// preview host (where they started) so the page exists before publishing.
// The visitor's language choice made before signup is stored on their profile;
// auth emails render in that language. English is the fallback with no signal.
type AuthLang = 'en' | 'es'
async function lookupLanguage(email: string | undefined): Promise<AuthLang> {
  if (!email) return 'en'
  try {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('language')
      .ilike('email', email)
      .maybeSingle()
    return data?.language === 'es' ? 'es' : 'en'
  } catch {
    return 'en'
  }
}

// The SDK handler owns verification, dispatch, and retry semantics; this file
// owns only the email decisions: subjects, templates, and per-type props.
export const Route = createFileRoute("/lovable/email/auth/webhook")({
  server: {
    handlers: {
      POST: ({ request }) => {
        const handler = createAuthEmailHandler({
          apiKey: process.env['LOVABLE_API_KEY']!,
          from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
          senderDomain: SENDER_DOMAIN,
          sendUrl: process.env['LOVABLE_SEND_URL'],
          emails: {
            signup: {
              subject: 'Confirm your email',
              render: async (data) => {
                const language = claimLanguage(data.url) ?? await lookupLanguage(data.email)
                if (!hasAuthDestination(data.url)) {
                  return React.createElement(AuthCodeRecovery, { code: data.token ?? undefined, language })
                }
                return React.createElement(SignupEmail, {
                  siteName: SITE_NAME,
                  siteUrl: SITE_URL,
                  recipient: data.email,
                  token: data.token ?? undefined,
                  confirmationUrl: continueUrl(data.url, language),
                  language,
                })
              },
            },
            invite: {
              subject: "You've been invited",
              render: (data) =>
                React.createElement(InviteEmail, {
                  siteName: SITE_NAME,
                  siteUrl: SITE_URL,
                  confirmationUrl: data.url,
                }),
            },
            magiclink: {
              subject: 'Your login link',
              render: async (data) => {
                const language = claimLanguage(data.url) ?? await lookupLanguage(data.email)
                if (!hasAuthDestination(data.url)) {
                  return React.createElement(AuthCodeRecovery, { code: data.token ?? undefined, language })
                }
                return React.createElement(MagicLinkEmail, {
                  siteName: SITE_NAME,
                  // Scanner-safe: the link opens a page that needs a tap before the one-time token is used.
                  confirmationUrl: continueUrl(data.url, language),
                  token: data.token ?? undefined,
                  language,
                })
              },
            },
            recovery: {
              subject: 'Reset your password',
              render: async (data) => {
                const language = await lookupLanguage(data.email)
                return React.createElement(RecoveryEmail, {
                  siteName: SITE_NAME,
                  confirmationUrl: data.url,
                  language,
                })
              },
            },
            email_change: {
              subject: 'Confirm your new email',
              render: async (data) => {
                const language = await lookupLanguage(data.email)
                return React.createElement(EmailChangeEmail, {
                  siteName: SITE_NAME,
                  oldEmail: data.old_email ?? '',
                  email: data.email,
                  newEmail: data.new_email ?? '',
                  confirmationUrl: data.url,
                  language,
                })
              },
            },
            reauthentication: {
              subject: 'Your verification code',
              render: (data) =>
                React.createElement(ReauthenticationEmail, { token: data.token ?? '' }),
            },
          },
        })
        return handler(request)
      },
    },
  },
})

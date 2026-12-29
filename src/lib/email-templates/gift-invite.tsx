import * as React from 'react'
import { Button, Heading, Hr, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { EmailBrand, bodyText, eyebrow, hairlineRule, heading, mutedText, primaryButton } from './brand'

/** A professional gifts a free Home Record. Carries no address or home data. */
export interface GiftInviteProps {
  unsubscribeUrl?: string | null
  senderName?: string
  firstName?: string
  expiresAt?: string
  claimUrl?: string
  lang?: 'en' | 'es'
}

const GiftInviteEmail = ({
  expiresAt,
  senderName = '',
  firstName = '',
  claimUrl = 'https://sucasa.com/claim',
  lang = 'en',
  unsubscribeUrl,
}: GiftInviteProps) => {
  const es = lang === 'es'
  const expiry = expiresAt ? new Date(expiresAt).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC" : null
  const who = senderName || (es ? 'Alguien que conoces' : 'Someone you know')
  const hi = firstName ? (es ? `Hola ${firstName},` : `Hi ${firstName},`) : es ? 'Hola,' : 'Hi,'
  return (
    <EmailBrand
      navigationUrl={claimUrl}
      preview={es ? `${who} preparó un Registro de Hogar gratuito para ti` : `${who} set up a free Home Record for you`}
      unsubscribeUrl={unsubscribeUrl}
    >
      <Text style={eyebrow}>{es ? `Un regalo de ${who}` : `A gift from ${who}`}</Text>
      <Heading style={heading}>{es ? 'Tu Registro de Hogar gratuito te espera.' : 'Your free Home Record is waiting.'}</Heading>
      <Text style={bodyText}>
        {hi}{' '}
        {es
          ? `${who} preparó un Registro de Hogar gratuito en SuCasa para ti. Ingresa la dirección de tu casa para ver cuánto podría valer, qué necesita y cómo cuidarla.`
          : `${who} set up a free SuCasa Home Record for you. Enter your home address to see what your home may be worth, what it needs, and how to care for it.`}
      </Text>
      <Hr style={hairlineRule} />
      <Button style={primaryButton} href={claimUrl}>
        {es ? 'Abrir mi Registro de Hogar' : 'Open my Home Record'}
      </Button>
      <Text style={mutedText}>
        {es
          ? `El enlace es solo para ti y vence ${expiry ?? "en 14 días"}. Tú decides si te conectas con ${who}. Si no esperabas este mensaje, puedes ignorarlo.`
          : `The link is just for you and expires ${expiry ?? "in 14 days"}. You choose whether to connect with ${who}. If you weren’t expecting this, you can ignore this email.`}
      </Text>
      <Text style={mutedText}>
        {es ? 'Si el botón no funciona, copia esta dirección en tu navegador:' : 'If the button does not work, copy and paste this address into your browser:'}
        <br />
        {claimUrl}
      </Text>
    </EmailBrand>
  )
}

export const template: TemplateEntry = {
  component: GiftInviteEmail,
  subject: (d) =>
    d['lang'] === 'es'
      ? `${d['senderName'] || 'Alguien que conoces'} te regaló un Registro de Hogar en SuCasa`
      : `${d['senderName'] || 'Someone you know'} gifted you a SuCasa Home Record`,
  displayName: 'Gift Home Record invitation',
  previewData: { senderName: 'Neil Terc', firstName: 'Ana', claimUrl: 'https://sucasa.com/claim?t=preview' },
}

export default GiftInviteEmail

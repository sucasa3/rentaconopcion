import * as React from 'react'
import { Body, Container, Head, Heading, Html, Img, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { LOGO_URL, brandColors } from './brand'
import {
  PACKAGE_CONTACT_EMAIL, PACKAGE_CONTACT_PHONE, activationLine, formatDay, formatMoney, waveCount,
} from '@/lib/christmas-package'

/**
 * Sent once to the buyer after a homeowner-planning package payment is confirmed.
 * A personal letter from Neil; replies go to him. Contains no homeowner data.
 */
export interface PackageOnboardingProps {
  firstName?: string
  officeName?: string
  packageName?: string
  activations?: number
  waves?: number
  /** YYYY-MM-DD, first and last day of service. */
  startsOn?: string
  serviceThrough?: string
  amountPaidCents?: number
  lang?: 'en' | 'es'
}

const PackageOnboardingEmail = ({
  firstName = '', officeName = '', packageName = '', activations = 0, waves = 1,
  startsOn, serviceThrough, amountPaidCents = 0, lang = 'en',
}: PackageOnboardingProps) => {
  const es = lang === 'es'
  const office = officeName || (es ? 'su oficina' : 'your office')
  const dates = startsOn && serviceThrough
    ? es ? `del ${formatDay(startsOn, 'es')} al ${formatDay(serviceThrough, 'es')}` : `${formatDay(startsOn, 'en')} through ${formatDay(serviceThrough, 'en')}`
    : '—'
  const greeting = es ? (firstName ? `Hola, ${firstName}:` : 'Hola:') : firstName ? `Hi ${firstName},` : 'Hi,'
  return (
    <Html lang={lang} dir="ltr">
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{es ? 'Gracias por elegir SuCasa. Así empezamos.' : 'Thank you for choosing SuCasa. Here’s how we’ll get started.'}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={p}>{greeting}</Text>
          <Text style={p}>
            {es
              ? `¡Gracias por elegir SuCasa! Nos entusiasma ayudar a ${office} a darles a las familias un Perfil del Hogar para entender su casa, definir prioridades y planificar lo que viene.`
              : `Thank you for choosing SuCasa! We’re excited to help ${office} give families a Home Profile to understand their home, set priorities, and plan what comes next.`}
          </Text>

          <Text style={p}>{es ? 'Su compra incluye:' : 'Your purchase includes:'}</Text>
          <Section style={box}>
            <Text style={boxTitle}>{packageName}</Text>
            <Text style={boxLine}>{activationLine(activations, lang)}</Text>
            <Text style={boxLine}>{waveCount(waves, lang)}</Text>
            <Text style={boxLine}>{es ? `Fechas de servicio: ${dates}` : `Service dates: ${dates}`}</Text>
            <Text style={boxLine}>{es ? `Total pagado: ${formatMoney(amountPaidCents)}` : `Total paid: ${formatMoney(amountPaidCents)}`}</Text>
          </Section>
          <Text style={p}>
            {es
              ? 'Su cupo de activaciones cuenta los hogares que activan su Perfil del Hogar, no los contactos de su lista. Subir su lista no lo consume.'
              : 'Your activation allowance counts households that activate their Home Profile, not the contacts on your list. Uploading your list does not use it.'}
          </Text>

          <Text style={p}>{es ? 'Así es como empezaremos.' : 'Here’s how we’ll get started.'}</Text>

          <Heading as="h2" style={h2}>{es ? '1. Prepare su lista de propietarios' : '1. Prepare your homeowner list'}</Heading>
          <Text style={p}>
            {es
              ? 'Una hoja de cálculo CSV o Excel funciona. Incluya el nombre, correo electrónico, dirección de la propiedad, ciudad, estado y código postal de cada propietario. Si su archivo tiene columnas separadas de nombre y apellido, no hay problema.'
              : 'A CSV or Excel spreadsheet works. Include each homeowner’s name, email, property address, city, state, and ZIP code. If your file has separate first and last name columns, that’s fine.'}
          </Text>
          <Text style={p}>
            {es
              ? 'El idioma es opcional. Puede omitir esa columna si no la tiene.'
              : 'Language is optional. You can leave that column out if you don’t have it.'}
          </Text>
          <Text style={p}>
            {es
              ? 'Respóndame cuando su lista esté lista y coordinaré con usted la carga segura.'
              : 'Reply when your list is ready, and I’ll coordinate the secure upload with you.'}
          </Text>
          <Text style={p}>
            {es
              ? 'Por favor use el proceso de carga segura para su lista de propietarios.'
              : 'Please use the secure upload process for your homeowner list.'}
          </Text>

          <Heading as="h2" style={h2}>{es ? '2. Envíe los detalles de su marca' : '2. Send your branding details'}</Heading>
          <Text style={p}>
            {es
              ? 'Responda con el nombre de la oficina que quiere que vean los propietarios y su logotipo, si lo tiene.'
              : 'Reply with the office name you want homeowners to see and your logo, if available.'}
          </Text>

          <Heading as="h2" style={h2}>{es ? '3. Apruebe su invitación' : '3. Approve your invitation'}</Heading>
          <Text style={p}>
            {es
              ? 'Prepararemos su invitación y coordinaremos con usted la fecha de envío. La revisará antes de que se envíe.'
              : 'We’ll prepare your invitation and coordinate the send date with you. You’ll review it before it goes out.'}
          </Text>
          {waves >= 2 ? (
            <Text style={p}>
              {es
                ? 'Su paquete incluye una segunda ronda de invitaciones. Coordinaremos la fecha con usted. Ambas rondas comparten su cupo total de activaciones.'
                : 'Your package includes a second invitation wave. We’ll coordinate its timing with you. Both waves share your total activation allowance.'}
            </Text>
          ) : null}

          <Text style={p}>
            {es
              ? '¿Quiere incluir a sus agentes aliados? Dígamelo en su respuesta y le explicaré cómo pueden participar.'
              : 'Want to include your agent partners? Let me know in your reply, and I’ll walk you through how they can participate.'}
          </Text>
          <Text style={p}>
            {es ? 'Puede escribirme directamente si tiene cualquier pregunta.' : 'You can reach me directly with any questions.'}
          </Text>

          <Text style={p}>{es ? 'Saludos cordiales,' : 'Best regards,'}</Text>
          <Text style={signature}>
            Neil Terc<br />
            {es ? 'Fundador, SuCasa' : 'Founder, SuCasa'}<br />
            <Link href={`mailto:${PACKAGE_CONTACT_EMAIL}`} style={link}>{PACKAGE_CONTACT_EMAIL}</Link><br />
            {PACKAGE_CONTACT_PHONE}
          </Text>

          <Section style={logoRow}>
            <Link href="https://sucasa.com">
              <Img src={LOGO_URL} width="112" height="24" alt="SuCasa" style={{ display: 'block', border: '0' }} />
            </Link>
          </Section>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: PackageOnboardingEmail,
  subject: (d: Record<string, any>) => (d['lang'] === 'es' ? 'Preparemos sus invitaciones de SuCasa' : 'Let’s get your SuCasa homeowner invitations ready'),
  displayName: 'Homeowner planning package onboarding',
  previewData: {
    firstName: 'Pat', officeName: 'Fictional Title Co', packageName: 'Plus', activations: 2500, waves: 2,
    startsOn: '2026-12-09', serviceThrough: '2027-12-08', amountPaidCents: 199700,
  },
} satisfies TemplateEntry

export default PackageOnboardingEmail

const { NAVY, CHARCOAL, WARM_BG, HAIRLINE, TEXT_BODY } = brandColors
const main = { backgroundColor: '#ffffff', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', margin: '0' }
const container = { maxWidth: '580px', margin: '0 auto', padding: '32px 24px 40px' }
const p = { fontSize: '16px', color: TEXT_BODY, lineHeight: '1.65', margin: '0 0 16px' }
const h2 = { fontSize: '17px', fontWeight: '700', color: CHARCOAL, lineHeight: '1.3', margin: '26px 0 10px' }
const box = { backgroundColor: WARM_BG, border: `1px solid ${HAIRLINE}`, borderRadius: '12px', padding: '16px 20px', margin: '0 0 22px' }
const boxTitle = { fontSize: '17px', fontWeight: '700', color: CHARCOAL, margin: '0 0 6px' }
const boxLine = { fontSize: '15px', color: TEXT_BODY, lineHeight: '1.55', margin: '0' }
const signature = { fontSize: '16px', color: TEXT_BODY, lineHeight: '1.6', margin: '0 0 28px' }
const link = { color: NAVY, textDecoration: 'underline' }
const logoRow = { borderTop: `1px solid ${HAIRLINE}`, paddingTop: '22px' }

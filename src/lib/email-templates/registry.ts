import type { ComponentType } from 'react'
import { template as campaignUpdateTemplate } from './campaign-update'
import { template as agentInviteTemplate } from './agent-invite'
import { template as professionalInviteTemplate } from './professional-invite'
import { template as lenderPilotRequestTemplate } from './lender-pilot-request'
import { template as dailyReadAgentTemplate } from './daily-read-agent'
import { template as dailyReadLenderTemplate } from './daily-read-lender'
import { template as introductionInviteTemplate } from './introduction-invite'
import { template as securityAlertTemplate } from './security-alert'
import { template as teamInviteTemplate } from './team-invite'
import { template as lendingConversationRequestTemplate } from './lending-conversation-request'
import { template as packageOnboardingTemplate } from './package-onboarding'
import { template as giftInviteTemplate } from './gift-invite'




export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'campaign-update': campaignUpdateTemplate,
  'agent-invite': agentInviteTemplate,
  'professional-invite': professionalInviteTemplate,
  'lender-pilot-request': lenderPilotRequestTemplate,
  'daily-read-agent': dailyReadAgentTemplate,
  'daily-read-lender': dailyReadLenderTemplate,
  'introduction-invite': introductionInviteTemplate,
  'security-alert': securityAlertTemplate,
  'lending-conversation-request': lendingConversationRequestTemplate,
  'team-invite': teamInviteTemplate,
  'package-onboarding': packageOnboardingTemplate,
  'gift-invite': giftInviteTemplate,
}




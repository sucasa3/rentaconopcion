export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      account_change_requests: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          kind: string
          new_value: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          kind?: string
          new_value: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          new_value?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_change_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      account_deletion_requests: {
        Row: {
          completed_at: string | null
          failures: NonNullable<Json>
          id: string
          needs_admin_attention: boolean
          requested_at: string
          status: string
          steps: NonNullable<Json>
          updated_at: string
          user_hmac: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          failures?: NonNullable<Json>
          id?: string
          needs_admin_attention?: boolean
          requested_at?: string
          status?: string
          steps?: NonNullable<Json>
          updated_at?: string
          user_hmac?: string | null
          user_id: string
        }
        Update: {
          completed_at?: string | null
          failures?: NonNullable<Json>
          id?: string
          needs_admin_attention?: boolean
          requested_at?: string
          status?: string
          steps?: NonNullable<Json>
          updated_at?: string
          user_hmac?: string | null
          user_id?: string
        }
        Relationships: []
      }
      addon_products: {
        Row: {
          active: boolean
          audience: string
          created_at: string
          key: string
          kind: string
          name: string
          price_cents: number
          sort_order: number
          stripe_price_id: string | null
          unit_quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          audience: string
          created_at?: string
          key: string
          kind: string
          name: string
          price_cents: number
          sort_order?: number
          stripe_price_id?: string | null
          unit_quantity: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          audience?: string
          created_at?: string
          key?: string
          kind?: string
          name?: string
          price_cents?: number
          sort_order?: number
          stripe_price_id?: string | null
          unit_quantity?: number
          updated_at?: string
        }
        Relationships: []
      }
      agent_actions: {
        Row: {
          capability: string
          completed_at: string | null
          conversation_id: string | null
          created_at: string
          decided_at: string | null
          id: string
          payload: NonNullable<Json>
          proposed_at: string
          rationale: string | null
          required_level: number
          result: NonNullable<Json>
          source_key: string | null
          source_kind: string | null
          status: string
          summary: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capability: string
          completed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          payload?: NonNullable<Json>
          proposed_at?: string
          rationale?: string | null
          required_level?: number
          result?: NonNullable<Json>
          source_key?: string | null
          source_kind?: string | null
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          capability?: string
          completed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          payload?: NonNullable<Json>
          proposed_at?: string
          rationale?: string | null
          required_level?: number
          result?: NonNullable<Json>
          source_key?: string | null
          source_kind?: string | null
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_actions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "agent_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_base_entitlements: {
        Row: {
          created_at: string
          id: string
          org_id: string
          profile_limit: number
          reason: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          profile_limit?: number
          reason?: string
          source?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          profile_limit?: number
          reason?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_base_entitlements_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_conversations: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_credit_ledger: {
        Row: {
          created_at: string
          delta: number
          event_key: string
          id: string
          kind: string
          org_id: string
          portfolio_client_id: string | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta: number
          event_key: string
          id?: string
          kind: string
          org_id: string
          portfolio_client_id?: string | null
          reason: string
        }
        Update: {
          created_at?: string
          delta?: number
          event_key?: string
          id?: string
          kind?: string
          org_id?: string
          portfolio_client_id?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_credit_ledger_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_credit_ledger_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_discovery_runs: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          needs_address: NonNullable<Json>
          org_id: string
          pending_rows: NonNullable<Json>
          portfolio_id: string
          report: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          needs_address?: NonNullable<Json>
          org_id: string
          pending_rows?: NonNullable<Json>
          portfolio_id: string
          report?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          needs_address?: NonNullable<Json>
          org_id?: string
          pending_rows?: NonNullable<Json>
          portfolio_id?: string
          report?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_discovery_runs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_discovery_runs_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: true
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_feed_seen: {
        Row: {
          created_at: string
          first_seen_at: string
          id: string
          item_key: string
          kind: string
          portfolio_id: string
          reviewed_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_seen_at?: string
          id?: string
          item_key: string
          kind: string
          portfolio_id: string
          reviewed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          first_seen_at?: string
          id?: string
          item_key?: string
          kind?: string
          portfolio_id?: string
          reviewed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_identity: {
        Row: {
          created_at: string
          license_key: string | null
          license_number: string | null
          license_state: string | null
          phone_hash: string | null
          phone_last4: string | null
          phone_verified_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          license_key?: string | null
          license_number?: string | null
          license_state?: string | null
          phone_hash?: string | null
          phone_last4?: string | null
          phone_verified_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          license_key?: string | null
          license_number?: string | null
          license_state?: string | null
          phone_hash?: string | null
          phone_last4?: string | null
          phone_verified_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_identity_reviews: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          decision_note: string | null
          id: string
          kind: string
          org_id: string | null
          related_user_id: string | null
          signals: NonNullable<Json>
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          decision_note?: string | null
          id?: string
          kind: string
          org_id?: string | null
          related_user_id?: string | null
          signals?: NonNullable<Json>
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          decision_note?: string | null
          id?: string
          kind?: string
          org_id?: string | null
          related_user_id?: string | null
          signals?: NonNullable<Json>
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_lender_connections: {
        Row: {
          agent_org_id: string | null
          created_at: string
          disconnected_at: string | null
          id: string
          invited_by: string | null
          invited_email: string | null
          invited_name: string | null
          lender_org_id: string
          message: string | null
          owner_user_id: string | null
          responded_at: string | null
          responded_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          invited_by?: string | null
          invited_email?: string | null
          invited_name?: string | null
          lender_org_id: string
          message?: string | null
          owner_user_id?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agent_org_id?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          invited_by?: string | null
          invited_email?: string | null
          invited_name?: string | null
          lender_org_id?: string
          message?: string | null
          owner_user_id?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_lender_connections_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_lender_connections_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_lending_designations: {
        Row: {
          agent_org_id: string
          connection_id: string
          created_at: string
          designated_at: string
          designated_by: string
          id: string
          lender_org_id: string
          lo_user_id: string
          removed_at: string | null
          removed_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          connection_id: string
          created_at?: string
          designated_at?: string
          designated_by: string
          id?: string
          lender_org_id: string
          lo_user_id: string
          removed_at?: string | null
          removed_by?: string | null
        }
        Update: {
          agent_org_id?: string
          connection_id?: string
          created_at?: string
          designated_at?: string
          designated_by?: string
          id?: string
          lender_org_id?: string
          lo_user_id?: string
          removed_at?: string | null
          removed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_lending_designations_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_lending_designations_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "agent_lender_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_lending_designations_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          tool_activity: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          tool_activity?: NonNullable<Json>
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          tool_activity?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "agent_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_permissions: {
        Row: {
          capability: string
          created_at: string
          id: string
          level: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capability: string
          created_at?: string
          id?: string
          level?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          capability?: string
          created_at?: string
          id?: string
          level?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_phone_challenges: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          delivery_status: string
          expires_at: string
          id: string
          phone_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          delivery_status?: string
          expires_at: string
          id?: string
          phone_hash: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          delivery_status?: string
          expires_at?: string
          id?: string
          phone_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      agent_plans: {
        Row: {
          created_at: string
          id: string
          org_id: string
          plan_key: string
          requested_at: string | null
          requested_by: string | null
          requested_plan_key: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          plan_key?: string
          requested_at?: string | null
          requested_by?: string | null
          requested_plan_key?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          plan_key?: string
          requested_at?: string | null
          requested_by?: string | null
          requested_plan_key?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_plans_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_promo_redemptions: {
        Row: {
          id: string
          org_id: string
          phone_hash: string
          profile_grant: number
          promo_key: string
          redeemed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          org_id: string
          phone_hash: string
          profile_grant?: number
          promo_key?: string
          redeemed_at?: string
          user_id: string
        }
        Update: {
          id?: string
          org_id?: string
          phone_hash?: string
          profile_grant?: number
          promo_key?: string
          redeemed_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_log: {
        Row: {
          completion_tokens: number
          cost_micro_cents: number
          created_at: string
          detail: string | null
          feature: string
          id: string
          model: string
          ok: boolean
          org_id: string | null
          prompt_tokens: number
          total_tokens: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          completion_tokens?: number
          cost_micro_cents?: number
          created_at?: string
          detail?: string | null
          feature: string
          id?: string
          model: string
          ok?: boolean
          org_id?: string | null
          prompt_tokens?: number
          total_tokens?: number
          user_id?: string | null
        }
        Update: {
          completion_tokens?: number
          cost_micro_cents?: number
          created_at?: string
          detail?: string | null
          feature?: string
          id?: string
          model?: string
          ok?: boolean
          org_id?: string | null
          prompt_tokens?: number
          total_tokens?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      attom_call_log: {
        Row: {
          address_normalized: string | null
          cache_hit: boolean
          cost_cents: number
          created_at: string
          endpoint: string
          error_message: string | null
          id: string
          requested_by: string | null
          revenue_source: string | null
          status: number | null
        }
        ComputedFields: never
        Insert: {
          address_normalized?: string | null
          cache_hit?: boolean
          cost_cents?: number
          created_at?: string
          endpoint: string
          error_message?: string | null
          id?: string
          requested_by?: string | null
          revenue_source?: string | null
          status?: number | null
        }
        Update: {
          address_normalized?: string | null
          cache_hit?: boolean
          cost_cents?: number
          created_at?: string
          endpoint?: string
          error_message?: string | null
          id?: string
          requested_by?: string | null
          revenue_source?: string | null
          status?: number | null
        }
        Relationships: []
      }
      attom_endpoint_health: {
        Row: {
          created_at: string
          enabled: boolean
          endpoint: string
          last_unauthorized_at: string | null
          note: string | null
          unauthorized_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          endpoint: string
          last_unauthorized_at?: string | null
          note?: string | null
          unauthorized_count?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          endpoint?: string
          last_unauthorized_at?: string | null
          note?: string | null
          unauthorized_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      attom_monthly_budget: {
        Row: {
          cache_only_mode: boolean
          calls_used: number
          cost_cents_used: number
          created_at: string
          id: string
          month: string
          notes: string | null
          soft_cap_pct: number
          tier_calls_included: number
          tier_cost_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cache_only_mode?: boolean
          calls_used?: number
          cost_cents_used?: number
          created_at?: string
          id?: string
          month: string
          notes?: string | null
          soft_cap_pct?: number
          tier_calls_included?: number
          tier_cost_cents?: number
          updated_at?: string
        }
        Update: {
          cache_only_mode?: boolean
          calls_used?: number
          cost_cents_used?: number
          created_at?: string
          id?: string
          month?: string
          notes?: string | null
          soft_cap_pct?: number
          tier_calls_included?: number
          tier_cost_cents?: number
          updated_at?: string
        }
        Relationships: []
      }
      batchdata_call_log: {
        Row: {
          address_normalized: string | null
          cache_hit: boolean
          cost_cents: number
          created_at: string
          endpoint: string
          error_message: string | null
          id: string
          requested_by: string | null
          revenue_source: string | null
          status: number | null
        }
        ComputedFields: never
        Insert: {
          address_normalized?: string | null
          cache_hit?: boolean
          cost_cents?: number
          created_at?: string
          endpoint: string
          error_message?: string | null
          id?: string
          requested_by?: string | null
          revenue_source?: string | null
          status?: number | null
        }
        Update: {
          address_normalized?: string | null
          cache_hit?: boolean
          cost_cents?: number
          created_at?: string
          endpoint?: string
          error_message?: string | null
          id?: string
          requested_by?: string | null
          revenue_source?: string | null
          status?: number | null
        }
        Relationships: []
      }
      batchdata_reverse_lookups: {
        Row: {
          approved_property: Json | null
          billing_basis: string
          created_at: string
          error_message: string | null
          estimated_cost_cents: number
          handed_off_at: string | null
          http_status: number | null
          id: string
          input_email: string | null
          input_phone: string | null
          multi_person_flag: boolean
          name_evidence: string | null
          org_id: string
          person_count: number
          persons: NonNullable<Json>
          portfolio_client_id: string
          provider_request_id: string | null
          requested_by: string
          review_state: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_property?: Json | null
          billing_basis?: string
          created_at?: string
          error_message?: string | null
          estimated_cost_cents?: number
          handed_off_at?: string | null
          http_status?: number | null
          id?: string
          input_email?: string | null
          input_phone?: string | null
          multi_person_flag?: boolean
          name_evidence?: string | null
          org_id: string
          person_count?: number
          persons?: NonNullable<Json>
          portfolio_client_id: string
          provider_request_id?: string | null
          requested_by: string
          review_state?: string
          status?: string
          updated_at?: string
        }
        Update: {
          approved_property?: Json | null
          billing_basis?: string
          created_at?: string
          error_message?: string | null
          estimated_cost_cents?: number
          handed_off_at?: string | null
          http_status?: number | null
          id?: string
          input_email?: string | null
          input_phone?: string | null
          multi_person_flag?: boolean
          name_evidence?: string | null
          org_id?: string
          person_count?: number
          persons?: NonNullable<Json>
          portfolio_client_id?: string
          provider_request_id?: string | null
          requested_by?: string
          review_state?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batchdata_reverse_lookups_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      batchdata_test_results: {
        Row: {
          address_normalized: string | null
          attempt: number
          cache_hit: boolean
          completeness: string | null
          coverage: Json | null
          created_at: string
          duration_ms: number | null
          endpoint: string | null
          error_message: string | null
          home_index: number | null
          http_status: number | null
          id: string
          input_address: string
          is_duplicate_address: boolean
          is_retry: boolean
          match_confidence: string | null
          matched: boolean
          normalized: Json | null
          provider: string
          provider_property_id: string | null
          provider_request_id: string | null
          raw_response: Json | null
          readiness: string | null
          readiness_reason: string | null
          request_payload: Json | null
          request_type: string
          requested_at: string
          responded_at: string | null
          response_headers: Json | null
          source_contact_id: string | null
          source_label: string | null
          success: boolean
          test_run_id: string
          unit_designator: string | null
          usage_info: Json | null
        }
        ComputedFields: never
        Insert: {
          address_normalized?: string | null
          attempt?: number
          cache_hit?: boolean
          completeness?: string | null
          coverage?: Json | null
          created_at?: string
          duration_ms?: number | null
          endpoint?: string | null
          error_message?: string | null
          home_index?: number | null
          http_status?: number | null
          id?: string
          input_address: string
          is_duplicate_address?: boolean
          is_retry?: boolean
          match_confidence?: string | null
          matched?: boolean
          normalized?: Json | null
          provider?: string
          provider_property_id?: string | null
          provider_request_id?: string | null
          raw_response?: Json | null
          readiness?: string | null
          readiness_reason?: string | null
          request_payload?: Json | null
          request_type?: string
          requested_at?: string
          responded_at?: string | null
          response_headers?: Json | null
          source_contact_id?: string | null
          source_label?: string | null
          success?: boolean
          test_run_id: string
          unit_designator?: string | null
          usage_info?: Json | null
        }
        Update: {
          address_normalized?: string | null
          attempt?: number
          cache_hit?: boolean
          completeness?: string | null
          coverage?: Json | null
          created_at?: string
          duration_ms?: number | null
          endpoint?: string | null
          error_message?: string | null
          home_index?: number | null
          http_status?: number | null
          id?: string
          input_address?: string
          is_duplicate_address?: boolean
          is_retry?: boolean
          match_confidence?: string | null
          matched?: boolean
          normalized?: Json | null
          provider?: string
          provider_property_id?: string | null
          provider_request_id?: string | null
          raw_response?: Json | null
          readiness?: string | null
          readiness_reason?: string | null
          request_payload?: Json | null
          request_type?: string
          requested_at?: string
          responded_at?: string | null
          response_headers?: Json | null
          source_contact_id?: string | null
          source_label?: string | null
          success?: boolean
          test_run_id?: string
          unit_designator?: string | null
          usage_info?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "batchdata_test_results_test_run_id_fkey"
            columns: ["test_run_id"]
            isOneToOne: false
            referencedRelation: "batchdata_test_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      batchdata_test_runs: {
        Row: {
          api_request_count: number
          attom_call_count: number
          created_at: string
          created_by: string | null
          endpoint: string | null
          estimated_cost_cents: number
          failed_count: number
          finished_at: string | null
          green_count: number
          id: string
          input_record_count: number | null
          label: string
          matched_count: number
          notes: string | null
          provider: string
          red_count: number
          started_at: string
          status: string
          submitted_count: number
          unmatched_count: number
          updated_at: string
          yellow_count: number
        }
        ComputedFields: never
        Insert: {
          api_request_count?: number
          attom_call_count?: number
          created_at?: string
          created_by?: string | null
          endpoint?: string | null
          estimated_cost_cents?: number
          failed_count?: number
          finished_at?: string | null
          green_count?: number
          id?: string
          input_record_count?: number | null
          label: string
          matched_count?: number
          notes?: string | null
          provider?: string
          red_count?: number
          started_at?: string
          status?: string
          submitted_count?: number
          unmatched_count?: number
          updated_at?: string
          yellow_count?: number
        }
        Update: {
          api_request_count?: number
          attom_call_count?: number
          created_at?: string
          created_by?: string | null
          endpoint?: string | null
          estimated_cost_cents?: number
          failed_count?: number
          finished_at?: string | null
          green_count?: number
          id?: string
          input_record_count?: number | null
          label?: string
          matched_count?: number
          notes?: string | null
          provider?: string
          red_count?: number
          started_at?: string
          status?: string
          submitted_count?: number
          unmatched_count?: number
          updated_at?: string
          yellow_count?: number
        }
        Relationships: []
      }
      book_contacts: {
        Row: {
          book_id: string
          created_at: string
          created_batch_id: string | null
          email: string | null
          full_name: string
          id: string
          phone: string | null
          source_client_id: string | null
        }
        ComputedFields: never
        Insert: {
          book_id: string
          created_at?: string
          created_batch_id?: string | null
          email?: string | null
          full_name: string
          id?: string
          phone?: string | null
          source_client_id?: string | null
        }
        Update: {
          book_id?: string
          created_at?: string
          created_batch_id?: string | null
          email?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          source_client_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "book_contacts_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      book_property_keys: {
        Row: {
          book_id: string
          client_id: string
          property_key: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          client_id: string
          property_key: string
        }
        Update: {
          book_id?: string
          client_id?: string
          property_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_property_keys_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "book_property_keys_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      business_task_state: {
        Row: {
          completed_at: string
          created_at: string
          id: string
          org_id: string
          status: string
          task_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          created_at?: string
          id?: string
          org_id: string
          status?: string
          task_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string
          created_at?: string
          id?: string
          org_id?: string
          status?: string
          task_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_task_state_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_activations: {
        Row: {
          active: boolean
          campaign_id: string
          created_at: string
          created_by: string | null
          id: string
          lender_org_id: string
          portfolio_client_id: string | null
          portfolio_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          campaign_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          lender_org_id: string
          portfolio_client_id?: string | null
          portfolio_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          campaign_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          lender_org_id?: string
          portfolio_client_id?: string | null
          portfolio_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_activations_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_activations_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_activations_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_activations_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_approvals: {
        Row: {
          agent_org_id: string
          approved_client_ids: string[]
          campaign_id: string
          connection_id: string | null
          created_at: string
          id: string
          lender_org_id: string
          note: string | null
          opportunity_category: string | null
          proposed_by: string | null
          proposed_client_ids: string[]
          responded_at: string | null
          responded_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          approved_client_ids?: string[]
          campaign_id: string
          connection_id?: string | null
          created_at?: string
          id?: string
          lender_org_id: string
          note?: string | null
          opportunity_category?: string | null
          proposed_by?: string | null
          proposed_client_ids?: string[]
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agent_org_id?: string
          approved_client_ids?: string[]
          campaign_id?: string
          connection_id?: string | null
          created_at?: string
          id?: string
          lender_org_id?: string
          note?: string | null
          opportunity_category?: string | null
          proposed_by?: string | null
          proposed_client_ids?: string[]
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_approvals_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_approvals_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_approvals_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "agent_lender_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_approvals_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_org_overrides: {
        Row: {
          campaign_id: string
          closing: string | null
          created_at: string
          cta_label: string | null
          cta_url: string | null
          id: string
          intro: string | null
          lender_org_id: string
          subject: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          closing?: string | null
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          id?: string
          intro?: string | null
          lender_org_id: string
          subject?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          campaign_id?: string
          closing?: string | null
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          id?: string
          intro?: string | null
          lender_org_id?: string
          subject?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_org_overrides_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_org_overrides_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_sends: {
        Row: {
          benchmark_as_of: string | null
          benchmark_rate_pct: number | null
          benchmark_source: string | null
          body: string | null
          campaign_id: string
          created_at: string
          crm_error: string | null
          crm_status: string
          error_message: string | null
          ghl_contact_id: string | null
          homeowner_id: string | null
          id: string
          lender_org_id: string | null
          payload: NonNullable<Json>
          portfolio_client_id: string | null
          recipient_email: string | null
          recipient_name: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          benchmark_as_of?: string | null
          benchmark_rate_pct?: number | null
          benchmark_source?: string | null
          body?: string | null
          campaign_id: string
          created_at?: string
          crm_error?: string | null
          crm_status?: string
          error_message?: string | null
          ghl_contact_id?: string | null
          homeowner_id?: string | null
          id?: string
          lender_org_id?: string | null
          payload?: NonNullable<Json>
          portfolio_client_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          benchmark_as_of?: string | null
          benchmark_rate_pct?: number | null
          benchmark_source?: string | null
          body?: string | null
          campaign_id?: string
          created_at?: string
          crm_error?: string | null
          crm_status?: string
          error_message?: string | null
          ghl_contact_id?: string | null
          homeowner_id?: string | null
          id?: string
          lender_org_id?: string | null
          payload?: NonNullable<Json>
          portfolio_client_id?: string | null
          recipient_email?: string | null
          recipient_name?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_sends_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_sends_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_sends_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          active: boolean
          audiences: string[]
          cadence: string
          channel: string
          created_at: string
          cta_label: string | null
          cta_url: string | null
          data_fields: string[]
          description: string | null
          ghl_tag: string
          id: string
          key: string
          min_days_between: number
          name: string
          prompt_template: string
          sort_order: number
          trigger_month: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          audiences?: string[]
          cadence?: string
          channel?: string
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          data_fields?: string[]
          description?: string | null
          ghl_tag: string
          id?: string
          key: string
          min_days_between?: number
          name: string
          prompt_template: string
          sort_order?: number
          trigger_month?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          audiences?: string[]
          cadence?: string
          channel?: string
          created_at?: string
          cta_label?: string | null
          cta_url?: string | null
          data_fields?: string[]
          description?: string | null
          ghl_tag?: string
          id?: string
          key?: string
          min_days_between?: number
          name?: string
          prompt_template?: string
          sort_order?: number
          trigger_month?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      claims: {
        Row: {
          created_at: string
          id: string
          message: string | null
          pro_id: string
          quote: number | null
          request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          pro_id: string
          quote?: number | null
          request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          pro_id?: string
          quote?: number | null
          request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "claims_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claims_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claims_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      client_contact_links: {
        Row: {
          book_id: string
          client_id: string
          contact_id: string
          created_at: string
          created_batch_id: string | null
          id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          client_id: string
          contact_id: string
          created_at?: string
          created_batch_id?: string | null
          id?: string
          role: string
        }
        Update: {
          book_id?: string
          client_id?: string
          contact_id?: string
          created_at?: string
          created_batch_id?: string | null
          id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_contact_links_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_contact_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_contact_links_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "book_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_preference_events: {
        Row: {
          channel: string
          consent_text: string | null
          consent_version: string | null
          email_hmac: string | null
          id: string
          ip: string | null
          new_state: Json | null
          occurred_at: string
          phone_hmac: string | null
          prior_state: Json | null
          provider_message_id: string | null
          scope: string
          source: string
          user_agent: string | null
          user_id: string | null
          web_event_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          consent_text?: string | null
          consent_version?: string | null
          email_hmac?: string | null
          id?: string
          ip?: string | null
          new_state?: Json | null
          occurred_at?: string
          phone_hmac?: string | null
          prior_state?: Json | null
          provider_message_id?: string | null
          scope?: string
          source: string
          user_agent?: string | null
          user_id?: string | null
          web_event_id?: string | null
        }
        Update: {
          channel?: string
          consent_text?: string | null
          consent_version?: string | null
          email_hmac?: string | null
          id?: string
          ip?: string | null
          new_state?: Json | null
          occurred_at?: string
          phone_hmac?: string | null
          prior_state?: Json | null
          provider_message_id?: string | null
          scope?: string
          source?: string
          user_agent?: string | null
          user_id?: string | null
          web_event_id?: string | null
        }
        Relationships: []
      }
      communication_preferences: {
        Row: {
          created_at: string
          email_hmac: string | null
          id: string
          marketing_calls: boolean
          marketing_email: boolean
          marketing_sms: boolean
          phone_hmac: string | null
          sms_consent_at: string | null
          sms_consent_required: boolean
          sms_consent_version: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_hmac?: string | null
          id?: string
          marketing_calls?: boolean
          marketing_email?: boolean
          marketing_sms?: boolean
          phone_hmac?: string | null
          sms_consent_at?: string | null
          sms_consent_required?: boolean
          sms_consent_version?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email_hmac?: string | null
          id?: string
          marketing_calls?: boolean
          marketing_email?: boolean
          marketing_sms?: boolean
          phone_hmac?: string | null
          sms_consent_at?: string | null
          sms_consent_required?: boolean
          sms_consent_version?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      compliance_audit_events: {
        Row: {
          action: string
          actor_user_id: string | null
          category: string
          created_at: string
          detail: string | null
          entity_id: string | null
          entity_type: string | null
          homeowner_id: string | null
          id: string
          metadata: NonNullable<Json>
          org_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          category: string
          created_at?: string
          detail?: string | null
          entity_id?: string | null
          entity_type?: string | null
          homeowner_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          org_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          category?: string
          created_at?: string
          detail?: string | null
          entity_id?: string | null
          entity_type?: string | null
          homeowner_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          org_id?: string | null
        }
        Relationships: []
      }
      compliance_feature_flags: {
        Row: {
          category: string
          compliance_review_required: boolean
          created_at: string
          feature_key: string
          notes: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          compliance_review_required?: boolean
          created_at?: string
          feature_key: string
          notes?: string
          status?: string
          updated_at?: string
        }
        Update: {
          category?: string
          compliance_review_required?: boolean
          created_at?: string
          feature_key?: string
          notes?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      compliance_language_violations: {
        Row: {
          attempt: number
          created_at: string
          excerpt: string | null
          id: string
          org_id: string | null
          resolved: boolean
          surface: string
          updated_at: string
          user_id: string | null
          violations: string[]
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          created_at?: string
          excerpt?: string | null
          id?: string
          org_id?: string | null
          resolved?: boolean
          surface: string
          updated_at?: string
          user_id?: string | null
          violations?: string[]
        }
        Update: {
          attempt?: number
          created_at?: string
          excerpt?: string | null
          id?: string
          org_id?: string | null
          resolved?: boolean
          surface?: string
          updated_at?: string
          user_id?: string | null
          violations?: string[]
        }
        Relationships: []
      }
      consent_records: {
        Row: {
          consent_type: string
          context: NonNullable<Json>
          created_at: string
          disclosure_version: string
          granted_at: string
          homeowner_id: string
          id: string
          recipient_kind: string
          recipient_org_id: string | null
          revoked_at: string | null
          scope: string[]
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consent_type: string
          context?: NonNullable<Json>
          created_at?: string
          disclosure_version?: string
          granted_at?: string
          homeowner_id: string
          id?: string
          recipient_kind?: string
          recipient_org_id?: string | null
          revoked_at?: string | null
          scope?: string[]
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          consent_type?: string
          context?: NonNullable<Json>
          created_at?: string
          disclosure_version?: string
          granted_at?: string
          homeowner_id?: string
          id?: string
          recipient_kind?: string
          recipient_org_id?: string | null
          revoked_at?: string | null
          scope?: string[]
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_records_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_records_recipient_org_id_fkey"
            columns: ["recipient_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_import_batches: {
        Row: {
          book_id: string
          counts: NonNullable<Json>
          created_at: string
          created_by: string
          enrichment_hold: boolean
          file_sha256: string
          id: string
          spend_approved_at: string | null
          spend_approved_by: string | null
          spend_approved_lookups: number
          total_rows: number
          upload_flow: string | null
        }
        ComputedFields: never
        Insert: {
          book_id: string
          counts?: NonNullable<Json>
          created_at?: string
          created_by: string
          enrichment_hold?: boolean
          file_sha256: string
          id?: string
          spend_approved_at?: string | null
          spend_approved_by?: string | null
          spend_approved_lookups?: number
          total_rows: number
          upload_flow?: string | null
        }
        Update: {
          book_id?: string
          counts?: NonNullable<Json>
          created_at?: string
          created_by?: string
          enrichment_hold?: boolean
          file_sha256?: string
          id?: string
          spend_approved_at?: string | null
          spend_approved_by?: string | null
          spend_approved_lookups?: number
          total_rows?: number
          upload_flow?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_import_batches_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_import_rows: {
        Row: {
          batch_id: string
          client_id: string | null
          contact_id: string | null
          id: string
          outcome: string
          raw: NonNullable<Json>
          reason: string | null
          row_number: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          client_id?: string | null
          contact_id?: string | null
          id?: string
          outcome: string
          raw: NonNullable<Json>
          reason?: string | null
          row_number: number
        }
        Update: {
          batch_id?: string
          client_id?: string | null
          contact_id?: string | null
          id?: string
          outcome?: string
          raw?: NonNullable<Json>
          reason?: string | null
          row_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "contact_import_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "contact_import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_tokens: {
        Row: {
          created_at: string
          job_key: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_key: string
          token?: string
        }
        Update: {
          created_at?: string
          job_key?: string
          token?: string
        }
        Relationships: []
      }
      daily_read_sends: {
        Row: {
          audience: string
          clicked_at: string | null
          client_ids: NonNullable<Json>
          created_at: string
          error_message: string | null
          fingerprints: NonNullable<Json>
          id: string
          item_count: number
          new_count: number
          opened_at: string | null
          opportunity_ids: NonNullable<Json>
          org_id: string
          send_date: string
          sent_at: string | null
          state: string
          status: string
          unresolved_hash: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          clicked_at?: string | null
          client_ids?: NonNullable<Json>
          created_at?: string
          error_message?: string | null
          fingerprints?: NonNullable<Json>
          id?: string
          item_count?: number
          new_count?: number
          opened_at?: string | null
          opportunity_ids?: NonNullable<Json>
          org_id: string
          send_date: string
          sent_at?: string | null
          state: string
          status?: string
          unresolved_hash?: string | null
          user_id: string
        }
        Update: {
          audience?: string
          clicked_at?: string | null
          client_ids?: NonNullable<Json>
          created_at?: string
          error_message?: string | null
          fingerprints?: NonNullable<Json>
          id?: string
          item_count?: number
          new_count?: number
          opened_at?: string | null
          opportunity_ids?: NonNullable<Json>
          org_id?: string
          send_date?: string
          sent_at?: string | null
          state?: string
          status?: string
          unresolved_hash?: string | null
          user_id?: string
        }
        Relationships: []
      }
      daily_read_signals: {
        Row: {
          audience: string
          category: string | null
          fingerprint: string
          first_surfaced_at: string
          id: string
          last_surfaced_at: string
          opportunity_id: string | null
          org_id: string
          portfolio_client_id: string | null
          surface_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          category?: string | null
          fingerprint: string
          first_surfaced_at?: string
          id?: string
          last_surfaced_at?: string
          opportunity_id?: string | null
          org_id: string
          portfolio_client_id?: string | null
          surface_count?: number
          user_id: string
        }
        Update: {
          audience?: string
          category?: string | null
          fingerprint?: string
          first_surfaced_at?: string
          id?: string
          last_surfaced_at?: string
          opportunity_id?: string | null
          org_id?: string
          portfolio_client_id?: string | null
          surface_count?: number
          user_id?: string
        }
        Relationships: []
      }
      data_provider_health: {
        Row: {
          created_at: string
          enabled: boolean
          endpoint: string
          last_unauthorized_at: string | null
          note: string | null
          priority: number
          provider: string
          unauthorized_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          endpoint: string
          last_unauthorized_at?: string | null
          note?: string | null
          priority?: number
          provider: string
          unauthorized_count?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          endpoint?: string
          last_unauthorized_at?: string | null
          note?: string | null
          priority?: number
          provider?: string
          unauthorized_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      deletion_retained_records: {
        Row: {
          created_at: string
          deletion_request_id: string | null
          id: string
          metadata: NonNullable<Json>
          reason: string
          record_id: string | null
          record_type: string
          retained_until: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deletion_request_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          reason: string
          record_id?: string | null
          record_type: string
          retained_until?: string | null
        }
        Update: {
          created_at?: string
          deletion_request_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          reason?: string
          record_id?: string | null
          record_type?: string
          retained_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deletion_retained_records_deletion_request_id_fkey"
            columns: ["deletion_request_id"]
            isOneToOne: false
            referencedRelation: "account_deletion_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      deletion_suppressions: {
        Row: {
          address_hmac: string | null
          created_at: string
          email_hmac: string | null
          event_type: string
          id: string
          phone_hmac: string | null
          reason: string | null
          review_after: string | null
          scope: string
          source: string
        }
        ComputedFields: never
        Insert: {
          address_hmac?: string | null
          created_at?: string
          email_hmac?: string | null
          event_type?: string
          id?: string
          phone_hmac?: string | null
          reason?: string | null
          review_after?: string | null
          scope?: string
          source?: string
        }
        Update: {
          address_hmac?: string | null
          created_at?: string
          email_hmac?: string | null
          event_type?: string
          id?: string
          phone_hmac?: string | null
          reason?: string | null
          review_after?: string | null
          scope?: string
          source?: string
        }
        Relationships: []
      }
      enrichment_dispatches: {
        Row: {
          address_normalized: string
          claim_token: string
          dispatched_at: string
          grant_id: string | null
          id: string
          job_id: string
          reconciliation: NonNullable<Json>
          responded_at: string | null
          response: Json | null
          state: string
        }
        ComputedFields: never
        Insert: {
          address_normalized: string
          claim_token: string
          dispatched_at?: string
          grant_id?: string | null
          id?: string
          job_id: string
          reconciliation?: NonNullable<Json>
          responded_at?: string | null
          response?: Json | null
          state: string
        }
        Update: {
          address_normalized?: string
          claim_token?: string
          dispatched_at?: string
          grant_id?: string | null
          id?: string
          job_id?: string
          reconciliation?: NonNullable<Json>
          responded_at?: string | null
          response?: Json | null
          state?: string
        }
        Relationships: []
      }
      enrichment_intake_holds: {
        Row: {
          batch_id: string
          client_id: string
          held_at: string
          released_at: string | null
          released_by: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          client_id: string
          held_at?: string
          released_at?: string | null
          released_by?: string | null
        }
        Update: {
          batch_id?: string
          client_id?: string
          held_at?: string
          released_at?: string | null
          released_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrichment_intake_holds_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "contact_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrichment_intake_holds_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      enrichment_release_grants: {
        Row: {
          approval_note: string
          approved_by: string
          created_at: string
          expires_at: string
          id: string
          job_ids: string[]
          max_dispatches: number
          portfolio_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          approval_note: string
          approved_by: string
          created_at?: string
          expires_at: string
          id?: string
          job_ids: string[]
          max_dispatches: number
          portfolio_id: string
          revoked_at?: string | null
        }
        Update: {
          approval_note?: string
          approved_by?: string
          created_at?: string
          expires_at?: string
          id?: string
          job_ids?: string[]
          max_dispatches?: number
          portfolio_id?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      ghl_sync_queue: {
        Row: {
          attempts: number
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          last_error: string | null
          op: string
          processed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          last_error?: string | null
          op: string
          processed_at?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          last_error?: string | null
          op?: string
          processed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      ghl_sync_state: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          ghl_contact_id: string | null
          ghl_opportunity_id: string | null
          id: string
          last_synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          ghl_contact_id?: string | null
          ghl_opportunity_id?: string | null
          id?: string
          last_synced_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          ghl_contact_id?: string | null
          ghl_opportunity_id?: string | null
          id?: string
          last_synced_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      home_component_service_log: {
        Row: {
          action: string
          brand: string | null
          component_key: string
          created_at: string
          entered_by_org_id: string | null
          entered_by_role: string
          entered_by_user_id: string | null
          entry_kind: string
          id: string
          installed_year: number | null
          model: string | null
          notes: string | null
          provider: string | null
          serviced_on: string | null
          updated_at: string
          user_id: string
          version: number | null
          warranty_years: number | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          brand?: string | null
          component_key: string
          created_at?: string
          entered_by_org_id?: string | null
          entered_by_role?: string
          entered_by_user_id?: string | null
          entry_kind?: string
          id?: string
          installed_year?: number | null
          model?: string | null
          notes?: string | null
          provider?: string | null
          serviced_on?: string | null
          updated_at?: string
          user_id: string
          version?: number | null
          warranty_years?: number | null
        }
        Update: {
          action?: string
          brand?: string | null
          component_key?: string
          created_at?: string
          entered_by_org_id?: string | null
          entered_by_role?: string
          entered_by_user_id?: string | null
          entry_kind?: string
          id?: string
          installed_year?: number | null
          model?: string | null
          notes?: string | null
          provider?: string | null
          serviced_on?: string | null
          updated_at?: string
          user_id?: string
          version?: number | null
          warranty_years?: number | null
        }
        Relationships: []
      }
      home_document_facts: {
        Row: {
          confidence: number | null
          created_at: string
          doc_kind: string
          document_id: string
          id: string
          label: string
          source_excerpt: string | null
          system: string | null
          user_id: string
          value: string | null
          value_cents: number | null
          value_date: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          doc_kind: string
          document_id: string
          id?: string
          label: string
          source_excerpt?: string | null
          system?: string | null
          user_id: string
          value?: string | null
          value_cents?: number | null
          value_date?: string | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          doc_kind?: string
          document_id?: string
          id?: string
          label?: string
          source_excerpt?: string | null
          system?: string | null
          user_id?: string
          value?: string | null
          value_cents?: number | null
          value_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "home_document_facts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "home_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      home_documents: {
        Row: {
          contributed_by_org: string | null
          contributed_by_user: string | null
          created_at: string
          extracted_at: string | null
          extraction_error: string | null
          extraction_status: string | null
          id: string
          inspection_date: string | null
          kind: string
          original_filename: string | null
          proposals_applied_at: string | null
          proposals_status: string | null
          proposed_findings: Json | null
          size_bytes: number | null
          source_batch_file_id: string | null
          storage_path: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contributed_by_org?: string | null
          contributed_by_user?: string | null
          created_at?: string
          extracted_at?: string | null
          extraction_error?: string | null
          extraction_status?: string | null
          id?: string
          inspection_date?: string | null
          kind: string
          original_filename?: string | null
          proposals_applied_at?: string | null
          proposals_status?: string | null
          proposed_findings?: Json | null
          size_bytes?: number | null
          source_batch_file_id?: string | null
          storage_path: string
          updated_at?: string
          user_id: string
        }
        Update: {
          contributed_by_org?: string | null
          contributed_by_user?: string | null
          created_at?: string
          extracted_at?: string | null
          extraction_error?: string | null
          extraction_status?: string | null
          id?: string
          inspection_date?: string | null
          kind?: string
          original_filename?: string | null
          proposals_applied_at?: string | null
          proposals_status?: string | null
          proposed_findings?: Json | null
          size_bytes?: number | null
          source_batch_file_id?: string | null
          storage_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_documents_contributed_by_org_fkey"
            columns: ["contributed_by_org"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      home_inspection_findings: {
        Row: {
          condition: string | null
          created_at: string
          defects: string[]
          document_id: string
          id: string
          recommended_action: string | null
          recommended_category: string | null
          remaining_life_years: number | null
          source_excerpt: string | null
          system: string
          urgency: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          condition?: string | null
          created_at?: string
          defects?: string[]
          document_id: string
          id?: string
          recommended_action?: string | null
          recommended_category?: string | null
          remaining_life_years?: number | null
          source_excerpt?: string | null
          system: string
          urgency?: string | null
          user_id: string
        }
        Update: {
          condition?: string | null
          created_at?: string
          defects?: string[]
          document_id?: string
          id?: string
          recommended_action?: string | null
          recommended_category?: string | null
          remaining_life_years?: number | null
          source_excerpt?: string | null
          system?: string
          urgency?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_inspection_findings_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "home_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      home_memory: {
        Row: {
          confidence: number
          created_at: string
          detail: NonNullable<Json>
          id: string
          kind: string
          label: string
          memory_key: string
          source: string
          updated_at: string
          user_id: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          kind?: string
          label: string
          memory_key: string
          source?: string
          updated_at?: string
          user_id: string
          value?: string | null
        }
        Update: {
          confidence?: number
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          kind?: string
          label?: string
          memory_key?: string
          source?: string
          updated_at?: string
          user_id?: string
          value?: string | null
        }
        Relationships: []
      }
      home_plan_state: {
        Row: {
          id: string
          item_key: string
          state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_key: string
          state: string
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          item_key?: string
          state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      home_plans: {
        Row: {
          ai_why: Json | null
          created_at: string
          generated_at: string
          id: string
          plan: NonNullable<Json>
          source_hash: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_why?: Json | null
          created_at?: string
          generated_at?: string
          id?: string
          plan: NonNullable<Json>
          source_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_why?: Json | null
          created_at?: string
          generated_at?: string
          id?: string
          plan?: NonNullable<Json>
          source_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      home_predicted_actions: {
        Row: {
          action_key: string
          approved_at: string | null
          completed_at: string | null
          created_at: string
          dismissed_at: string | null
          document_id: string | null
          due_by: string | null
          due_from: string | null
          est_cost_high_cents: number | null
          est_cost_low_cents: number | null
          id: string
          inspection_date: string | null
          needs_confirmation: boolean
          service_category: string | null
          source_filename: string | null
          source_pages: number[] | null
          status: string
          system: string | null
          title: string
          updated_at: string
          urgency: string
          urgency_specified: boolean | null
          user_id: string
          why: string | null
        }
        ComputedFields: never
        Insert: {
          action_key: string
          approved_at?: string | null
          completed_at?: string | null
          created_at?: string
          dismissed_at?: string | null
          document_id?: string | null
          due_by?: string | null
          due_from?: string | null
          est_cost_high_cents?: number | null
          est_cost_low_cents?: number | null
          id?: string
          inspection_date?: string | null
          needs_confirmation?: boolean
          service_category?: string | null
          source_filename?: string | null
          source_pages?: number[] | null
          status?: string
          system?: string | null
          title: string
          updated_at?: string
          urgency?: string
          urgency_specified?: boolean | null
          user_id: string
          why?: string | null
        }
        Update: {
          action_key?: string
          approved_at?: string | null
          completed_at?: string | null
          created_at?: string
          dismissed_at?: string | null
          document_id?: string | null
          due_by?: string | null
          due_from?: string | null
          est_cost_high_cents?: number | null
          est_cost_low_cents?: number | null
          id?: string
          inspection_date?: string | null
          needs_confirmation?: boolean
          service_category?: string | null
          source_filename?: string | null
          source_pages?: number[] | null
          status?: string
          system?: string | null
          title?: string
          updated_at?: string
          urgency?: string
          urgency_specified?: boolean | null
          user_id?: string
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "home_predicted_actions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "home_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      home_profiles: {
        Row: {
          address: string | null
          address_normalized: string | null
          behavior: NonNullable<Json>
          completeness: NonNullable<Json>
          completeness_pct: number
          created_at: string
          financial: NonNullable<Json>
          id: string
          last_refreshed_at: string
          physical: NonNullable<Json>
          property: NonNullable<Json>
          provider_refreshed_at: string | null
          stale_classes: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          address_normalized?: string | null
          behavior?: NonNullable<Json>
          completeness?: NonNullable<Json>
          completeness_pct?: number
          created_at?: string
          financial?: NonNullable<Json>
          id?: string
          last_refreshed_at?: string
          physical?: NonNullable<Json>
          property?: NonNullable<Json>
          provider_refreshed_at?: string | null
          stale_classes?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          address_normalized?: string | null
          behavior?: NonNullable<Json>
          completeness?: NonNullable<Json>
          completeness_pct?: number
          created_at?: string
          financial?: NonNullable<Json>
          id?: string
          last_refreshed_at?: string
          physical?: NonNullable<Json>
          property?: NonNullable<Json>
          provider_refreshed_at?: string | null
          stale_classes?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      home_system_access_grants: {
        Row: {
          created_at: string
          granted_at: string
          homeowner_user_id: string
          id: string
          org_id: string
          revoked_at: string | null
          scope: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_at?: string
          homeowner_user_id: string
          id?: string
          org_id: string
          revoked_at?: string | null
          scope?: string
        }
        Update: {
          created_at?: string
          granted_at?: string
          homeowner_user_id?: string
          id?: string
          org_id?: string
          revoked_at?: string | null
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_system_access_grants_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      home_system_changes: {
        Row: {
          actor_role: string
          actor_user_id: string
          change_kind: string
          component_key: string
          created_at: string
          homeowner_user_id: string
          id: string
          log_id: string | null
          new_value: Json | null
          old_value: Json | null
          org_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          actor_role: string
          actor_user_id: string
          change_kind: string
          component_key: string
          created_at?: string
          homeowner_user_id: string
          id?: string
          log_id?: string | null
          new_value?: Json | null
          old_value?: Json | null
          org_id?: string | null
          version: number
        }
        Update: {
          actor_role?: string
          actor_user_id?: string
          change_kind?: string
          component_key?: string
          created_at?: string
          homeowner_user_id?: string
          id?: string
          log_id?: string | null
          new_value?: Json | null
          old_value?: Json | null
          org_id?: string | null
          version?: number
        }
        Relationships: []
      }
      home_system_versions: {
        Row: {
          component_key: string
          homeowner_user_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          component_key: string
          homeowner_user_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          component_key?: string
          homeowner_user_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      home_team_candidates: {
        Row: {
          candidate_name: string
          candidate_name_normalized: string
          confidence: number | null
          created_at: string
          evidence: NonNullable<Json>
          id: string
          org_id: string | null
          portfolio_client_id: string
          resolved_org_id: string | null
          resolved_professional_id: string | null
          resolved_relationship_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          role: string
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          candidate_name: string
          candidate_name_normalized: string
          confidence?: number | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          org_id?: string | null
          portfolio_client_id: string
          resolved_org_id?: string | null
          resolved_professional_id?: string | null
          resolved_relationship_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role: string
          source: string
          status?: string
          updated_at?: string
        }
        Update: {
          candidate_name?: string
          candidate_name_normalized?: string
          confidence?: number | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          org_id?: string | null
          portfolio_client_id?: string
          resolved_org_id?: string | null
          resolved_professional_id?: string | null
          resolved_relationship_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role?: string
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_team_candidates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_team_candidates_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_team_candidates_resolved_org_id_fkey"
            columns: ["resolved_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_team_candidates_resolved_professional_id_fkey"
            columns: ["resolved_professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_team_candidates_resolved_relationship_id_fkey"
            columns: ["resolved_relationship_id"]
            isOneToOne: false
            referencedRelation: "relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      home_team_review_state: {
        Row: {
          agent_org_id: string
          created_at: string
          decision: string
          id: string
          note: string | null
          portfolio_client_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          created_at?: string
          decision?: string
          id?: string
          note?: string | null
          portfolio_client_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
        }
        Update: {
          agent_org_id?: string
          created_at?: string
          decision?: string
          id?: string
          note?: string | null
          portfolio_client_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_team_review_state_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_team_review_state_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      home_value_snapshots: {
        Row: {
          address_normalized: string | null
          captured_on: string
          created_at: string
          id: string
          source: string
          updated_at: string
          user_id: string
          value_cents: number
        }
        ComputedFields: never
        Insert: {
          address_normalized?: string | null
          captured_on?: string
          created_at?: string
          id?: string
          source?: string
          updated_at?: string
          user_id: string
          value_cents: number
        }
        Update: {
          address_normalized?: string | null
          captured_on?: string
          created_at?: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string
          value_cents?: number
        }
        Relationships: []
      }
      homeowner_activity_events: {
        Row: {
          context: NonNullable<Json>
          created_at: string
          event_type: string
          homeowner_id: string
          id: string
          occurred_at: string
        }
        ComputedFields: never
        Insert: {
          context?: NonNullable<Json>
          created_at?: string
          event_type: string
          homeowner_id: string
          id?: string
          occurred_at?: string
        }
        Update: {
          context?: NonNullable<Json>
          created_at?: string
          event_type?: string
          homeowner_id?: string
          id?: string
          occurred_at?: string
        }
        Relationships: []
      }
      homeowner_alerts: {
        Row: {
          created_at: string
          dismissed_at: string | null
          first_seen_at: string
          id: string
          read_at: string | null
          signal_key: string
          signal_type: string
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dismissed_at?: string | null
          first_seen_at?: string
          id?: string
          read_at?: string | null
          signal_key: string
          signal_type: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dismissed_at?: string | null
          first_seen_at?: string
          id?: string
          read_at?: string | null
          signal_key?: string
          signal_type?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      homeowner_claim_invites: {
        Row: {
          activated_at: string | null
          claimed_at: string | null
          claimed_by: string | null
          client_id: string
          connection_outcome: string | null
          corrected_address: string | null
          created_at: string
          created_by: string
          email: string
          expires_at: string
          home_confirmed_at: string | null
          home_corrected: boolean
          id: string
          link_copied_at: string | null
          nonce: string
          org_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          client_id: string
          connection_outcome?: string | null
          corrected_address?: string | null
          created_at?: string
          created_by: string
          email: string
          expires_at: string
          home_confirmed_at?: string | null
          home_corrected?: boolean
          id?: string
          link_copied_at?: string | null
          nonce: string
          org_id: string
          revoked_at?: string | null
        }
        Update: {
          activated_at?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          client_id?: string
          connection_outcome?: string | null
          corrected_address?: string | null
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          home_confirmed_at?: string | null
          home_corrected?: boolean
          id?: string
          link_copied_at?: string | null
          nonce?: string
          org_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_claim_invites_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowner_financial_facts: {
        Row: {
          confirmed_at: string
          created_at: string
          field: string
          id: string
          property_key: string
          source: string
          updated_at: string
          user_id: string
          value_bool: boolean | null
          value_numeric: number | null
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          created_at?: string
          field: string
          id?: string
          property_key: string
          source?: string
          updated_at?: string
          user_id: string
          value_bool?: boolean | null
          value_numeric?: number | null
        }
        Update: {
          confirmed_at?: string
          created_at?: string
          field?: string
          id?: string
          property_key?: string
          source?: string
          updated_at?: string
          user_id?: string
          value_bool?: boolean | null
          value_numeric?: number | null
        }
        Relationships: []
      }
      homeowner_gift_invites: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          client_id: string | null
          connection_outcome: string | null
          created_at: string
          created_by: string
          email: string | null
          expires_at: string
          id: string
          nonce: string
          org_id: string
          phone: string | null
          portfolio_id: string
          recipient_name: string
          revoked_at: string | null
          short_code: string | null
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          client_id?: string | null
          connection_outcome?: string | null
          created_at?: string
          created_by: string
          email?: string | null
          expires_at: string
          id?: string
          nonce: string
          org_id: string
          phone?: string | null
          portfolio_id: string
          recipient_name: string
          revoked_at?: string | null
          short_code?: string | null
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          client_id?: string | null
          connection_outcome?: string | null
          created_at?: string
          created_by?: string
          email?: string | null
          expires_at?: string
          id?: string
          nonce?: string
          org_id?: string
          phone?: string | null
          portfolio_id?: string
          recipient_name?: string
          revoked_at?: string | null
          short_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_gift_invites_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homeowner_gift_invites_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowner_intents: {
        Row: {
          confidence: number
          created_at: string
          detail: NonNullable<Json>
          evidence: string | null
          expires_at: string | null
          id: string
          intent_type: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          detail?: NonNullable<Json>
          evidence?: string | null
          expires_at?: string | null
          id?: string
          intent_type: string
          source?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          confidence?: number
          created_at?: string
          detail?: NonNullable<Json>
          evidence?: string | null
          expires_at?: string | null
          id?: string
          intent_type?: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      homeowner_lender_consents: {
        Row: {
          created_at: string
          granted_at: string | null
          homeowner_id: string
          id: string
          lender_org_id: string
          revoked_at: string | null
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_at?: string | null
          homeowner_id: string
          id?: string
          lender_org_id: string
          revoked_at?: string | null
          scope?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          granted_at?: string | null
          homeowner_id?: string
          id?: string
          lender_org_id?: string
          revoked_at?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_lender_consents_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowner_lending_requests: {
        Row: {
          agent_org_id: string
          capacity_pending: boolean
          consent_record_id: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          designation_id: string | null
          disclosure_version: string
          homeowner_id: string
          id: string
          lender_client_id: string | null
          lender_org_id: string
          lo_user_id: string
          notified: boolean
          opportunity_id: string | null
          preferred_channel: string
          property_address: NonNullable<Json>
          shared_fields: string[]
          shared_value_equity: Json | null
          source_path: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          capacity_pending?: boolean
          consent_record_id?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          designation_id?: string | null
          disclosure_version: string
          homeowner_id: string
          id?: string
          lender_client_id?: string | null
          lender_org_id: string
          lo_user_id: string
          notified?: boolean
          opportunity_id?: string | null
          preferred_channel?: string
          property_address?: NonNullable<Json>
          shared_fields?: string[]
          shared_value_equity?: Json | null
          source_path?: string
          status?: string
          updated_at?: string
        }
        Update: {
          agent_org_id?: string
          capacity_pending?: boolean
          consent_record_id?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          designation_id?: string | null
          disclosure_version?: string
          homeowner_id?: string
          id?: string
          lender_client_id?: string | null
          lender_org_id?: string
          lo_user_id?: string
          notified?: boolean
          opportunity_id?: string | null
          preferred_channel?: string
          property_address?: NonNullable<Json>
          shared_fields?: string[]
          shared_value_equity?: Json | null
          source_path?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_lending_requests_designation_id_fkey"
            columns: ["designation_id"]
            isOneToOne: false
            referencedRelation: "agent_lending_designations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homeowner_lending_requests_lender_client_id_fkey"
            columns: ["lender_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowner_opportunities: {
        Row: {
          category: string
          computed_at: string
          confidence: number | null
          created_at: string
          id: string
          network: string | null
          org_id: string
          portfolio_client_id: string
          reason_codes: string[]
          reasons: string[]
          score: number
          signal_key: string | null
          signals: NonNullable<Json>
          source_fields: string[]
          state: string
          strength: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          computed_at?: string
          confidence?: number | null
          created_at?: string
          id?: string
          network?: string | null
          org_id: string
          portfolio_client_id: string
          reason_codes?: string[]
          reasons?: string[]
          score?: number
          signal_key?: string | null
          signals?: NonNullable<Json>
          source_fields?: string[]
          state?: string
          strength?: string
          updated_at?: string
        }
        Update: {
          category?: string
          computed_at?: string
          confidence?: number | null
          created_at?: string
          id?: string
          network?: string | null
          org_id?: string
          portfolio_client_id?: string
          reason_codes?: string[]
          reasons?: string[]
          score?: number
          signal_key?: string | null
          signals?: NonNullable<Json>
          source_fields?: string[]
          state?: string
          strength?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_opportunities_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homeowner_opportunities_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowner_relationship_validations: {
        Row: {
          created_at: string
          homeowner_id: string
          id: string
          note: string | null
          outcome: string
          relationship_id: string
          requested_at: string | null
          responded_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          homeowner_id: string
          id?: string
          note?: string | null
          outcome: string
          relationship_id: string
          requested_at?: string | null
          responded_at?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          homeowner_id?: string
          id?: string
          note?: string | null
          outcome?: string
          relationship_id?: string
          requested_at?: string | null
          responded_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_relationship_validations_relationship_id_fkey"
            columns: ["relationship_id"]
            isOneToOne: false
            referencedRelation: "relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      homeowner_topic_requests: {
        Row: {
          created_at: string
          disclosure_version: string
          homeowner_id: string
          id: string
          org_id: string
          recipient_id: string
          source_id: string
          source_kind: string
          topic: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disclosure_version?: string
          homeowner_id: string
          id?: string
          org_id: string
          recipient_id: string
          source_id: string
          source_kind: string
          topic: string
          withdrawn_at?: string | null
        }
        Update: {
          created_at?: string
          disclosure_version?: string
          homeowner_id?: string
          id?: string
          org_id?: string
          recipient_id?: string
          source_id?: string
          source_kind?: string
          topic?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homeowner_topic_requests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_batch_files: {
        Row: {
          address_pages: number[] | null
          attach_state: string | null
          attempts: number
          batch_id: string
          candidate_client_ids: string[]
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          document_id: string | null
          duplicate_of: string | null
          error: string | null
          extracted_address: string | null
          extracted_date: string | null
          extracted_unit: string | null
          filename: string
          findings: Json | null
          id: string
          lease_until: string | null
          match_status: string | null
          older_than_records: boolean
          org_id: string
          page_count: number | null
          proposed_client_id: string | null
          sha256: string | null
          size_bytes: number
          status: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address_pages?: number[] | null
          attach_state?: string | null
          attempts?: number
          batch_id: string
          candidate_client_ids?: string[]
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          document_id?: string | null
          duplicate_of?: string | null
          error?: string | null
          extracted_address?: string | null
          extracted_date?: string | null
          extracted_unit?: string | null
          filename: string
          findings?: Json | null
          id?: string
          lease_until?: string | null
          match_status?: string | null
          older_than_records?: boolean
          org_id: string
          page_count?: number | null
          proposed_client_id?: string | null
          sha256?: string | null
          size_bytes?: number
          status?: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          address_pages?: number[] | null
          attach_state?: string | null
          attempts?: number
          batch_id?: string
          candidate_client_ids?: string[]
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          document_id?: string | null
          duplicate_of?: string | null
          error?: string | null
          extracted_address?: string | null
          extracted_date?: string | null
          extracted_unit?: string | null
          filename?: string
          findings?: Json | null
          id?: string
          lease_until?: string | null
          match_status?: string | null
          older_than_records?: boolean
          org_id?: string
          page_count?: number | null
          proposed_client_id?: string | null
          sha256?: string | null
          size_bytes?: number
          status?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_batch_files_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "inspection_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_batch_files_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "home_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_batch_files_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inspection_batch_files_proposed_client_id_fkey"
            columns: ["proposed_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      inspection_batches: {
        Row: {
          created_at: string
          created_by: string
          id: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          org_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspection_batches_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      introduction_channel_grants: {
        Row: {
          authorized_value: string | null
          channel: string
          created_at: string
          disclosure_version: string
          granted_at: string
          id: string
          introduction_id: string
          language: string
          revoked_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          authorized_value?: string | null
          channel: string
          created_at?: string
          disclosure_version: string
          granted_at?: string
          id?: string
          introduction_id: string
          language?: string
          revoked_at?: string | null
          status?: string
        }
        Update: {
          authorized_value?: string | null
          channel?: string
          created_at?: string
          disclosure_version?: string
          granted_at?: string
          id?: string
          introduction_id?: string
          language?: string
          revoked_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "introduction_channel_grants_introduction_id_fkey"
            columns: ["introduction_id"]
            isOneToOne: false
            referencedRelation: "introductions"
            referencedColumns: ["id"]
          },
        ]
      }
      introduction_consent_events: {
        Row: {
          agent_actor_id: string | null
          agent_org_id: string | null
          authorized_email: string | null
          authorized_phone: string | null
          channels: string[]
          created_at: string
          decision: string | null
          delivered_to_email: string | null
          disclosure_text: string | null
          disclosure_version: string | null
          event: string
          homeowner_id: string | null
          id: string
          introduction_id: string
          ip_address: string | null
          language: string | null
          lender_contact_name_shown: string | null
          lender_org_id: string | null
          lender_org_name_shown: string | null
          occurred_at: string
          portfolio_client_id: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          agent_actor_id?: string | null
          agent_org_id?: string | null
          authorized_email?: string | null
          authorized_phone?: string | null
          channels?: string[]
          created_at?: string
          decision?: string | null
          delivered_to_email?: string | null
          disclosure_text?: string | null
          disclosure_version?: string | null
          event: string
          homeowner_id?: string | null
          id?: string
          introduction_id: string
          ip_address?: string | null
          language?: string | null
          lender_contact_name_shown?: string | null
          lender_org_id?: string | null
          lender_org_name_shown?: string | null
          occurred_at?: string
          portfolio_client_id?: string | null
          user_agent?: string | null
        }
        Update: {
          agent_actor_id?: string | null
          agent_org_id?: string | null
          authorized_email?: string | null
          authorized_phone?: string | null
          channels?: string[]
          created_at?: string
          decision?: string | null
          delivered_to_email?: string | null
          disclosure_text?: string | null
          disclosure_version?: string | null
          event?: string
          homeowner_id?: string | null
          id?: string
          introduction_id?: string
          ip_address?: string | null
          language?: string | null
          lender_contact_name_shown?: string | null
          lender_org_id?: string | null
          lender_org_name_shown?: string | null
          occurred_at?: string
          portfolio_client_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "introduction_consent_events_introduction_id_fkey"
            columns: ["introduction_id"]
            isOneToOne: false
            referencedRelation: "introductions"
            referencedColumns: ["id"]
          },
        ]
      }
      introduction_requests: {
        Row: {
          agent_org_id: string
          category: string | null
          connection_id: string
          created_at: string
          id: string
          lender_org_id: string
          message: string | null
          opportunity_id: string | null
          outcome: string | null
          outcome_at: string | null
          outcome_note: string | null
          portfolio_client_id: string
          requested_by: string | null
          responded_at: string | null
          responded_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          category?: string | null
          connection_id: string
          created_at?: string
          id?: string
          lender_org_id: string
          message?: string | null
          opportunity_id?: string | null
          outcome?: string | null
          outcome_at?: string | null
          outcome_note?: string | null
          portfolio_client_id: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          agent_org_id?: string
          category?: string | null
          connection_id?: string
          created_at?: string
          id?: string
          lender_org_id?: string
          message?: string | null
          opportunity_id?: string | null
          outcome?: string | null
          outcome_at?: string | null
          outcome_note?: string | null
          portfolio_client_id?: string
          requested_by?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "introduction_requests_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_requests_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "agent_lender_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_requests_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_requests_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_requests_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      introduction_reveals: {
        Row: {
          agent_org_id: string
          created_at: string
          id: string
          introduction_request_id: string
          lender_org_id: string
          portfolio_client_id: string
          viewed_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          created_at?: string
          id?: string
          introduction_request_id: string
          lender_org_id: string
          portfolio_client_id: string
          viewed_by?: string | null
        }
        Update: {
          agent_org_id?: string
          created_at?: string
          id?: string
          introduction_request_id?: string
          lender_org_id?: string
          portfolio_client_id?: string
          viewed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "introduction_reveals_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_reveals_introduction_request_id_fkey"
            columns: ["introduction_request_id"]
            isOneToOne: false
            referencedRelation: "introduction_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_reveals_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introduction_reveals_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      introductions: {
        Row: {
          agent_note: string | null
          agent_org_id: string
          agent_responded_at: string | null
          agent_responded_by: string | null
          category: string
          connection_id: string
          created_at: string
          homeowner_decision: string | null
          homeowner_invited_at: string | null
          homeowner_responded_at: string | null
          id: string
          invite_expires_at: string | null
          invite_nonce: string | null
          invite_used_at: string | null
          invite_viewed_at: string | null
          invited_email: string | null
          legacy_migration_reason: string | null
          legacy_request_id: string | null
          lender_org_id: string
          lender_requested_at: string
          message: string | null
          portfolio_client_id: string | null
          requested_by: string | null
          revoked_at: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_note?: string | null
          agent_org_id: string
          agent_responded_at?: string | null
          agent_responded_by?: string | null
          category: string
          connection_id: string
          created_at?: string
          homeowner_decision?: string | null
          homeowner_invited_at?: string | null
          homeowner_responded_at?: string | null
          id?: string
          invite_expires_at?: string | null
          invite_nonce?: string | null
          invite_used_at?: string | null
          invite_viewed_at?: string | null
          invited_email?: string | null
          legacy_migration_reason?: string | null
          legacy_request_id?: string | null
          lender_org_id: string
          lender_requested_at?: string
          message?: string | null
          portfolio_client_id?: string | null
          requested_by?: string | null
          revoked_at?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          agent_note?: string | null
          agent_org_id?: string
          agent_responded_at?: string | null
          agent_responded_by?: string | null
          category?: string
          connection_id?: string
          created_at?: string
          homeowner_decision?: string | null
          homeowner_invited_at?: string | null
          homeowner_responded_at?: string | null
          id?: string
          invite_expires_at?: string | null
          invite_nonce?: string | null
          invite_used_at?: string | null
          invite_viewed_at?: string | null
          invited_email?: string | null
          legacy_migration_reason?: string | null
          legacy_request_id?: string | null
          lender_org_id?: string
          lender_requested_at?: string
          message?: string | null
          portfolio_client_id?: string | null
          requested_by?: string | null
          revoked_at?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "introductions_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introductions_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "agent_lender_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introductions_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "introductions_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_campaigns: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          copy_version: string | null
          created_at: string
          created_by: string | null
          current_wave: number
          expires_on: string | null
          firm_id: string
          household_capacity: number
          id: string
          language: string
          launch_date: string | null
          name: string
          package_key: string | null
          reply_to_email: string | null
          review_records_allowed: number
          review_records_used: number
          sender_name: string | null
          state: string
          term_starts_on: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          copy_version?: string | null
          created_at?: string
          created_by?: string | null
          current_wave?: number
          expires_on?: string | null
          firm_id: string
          household_capacity: number
          id?: string
          language?: string
          launch_date?: string | null
          name: string
          package_key?: string | null
          reply_to_email?: string | null
          review_records_allowed?: number
          review_records_used?: number
          sender_name?: string | null
          state?: string
          term_starts_on?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          copy_version?: string | null
          created_at?: string
          created_by?: string | null
          current_wave?: number
          expires_on?: string | null
          firm_id?: string
          household_capacity?: number
          id?: string
          language?: string
          launch_date?: string | null
          name?: string
          package_key?: string | null
          reply_to_email?: string | null
          review_records_allowed?: number
          review_records_used?: number
          sender_name?: string | null
          state?: string
          term_starts_on?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitation_campaigns_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "invitation_firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_campaigns_package_key_fkey"
            columns: ["package_key"]
            isOneToOne: false
            referencedRelation: "invitation_packages"
            referencedColumns: ["key"]
          },
        ]
      }
      invitation_claim_invites: {
        Row: {
          activated_at: string | null
          campaign_id: string
          claimed_at: string | null
          claimed_by: string | null
          client_id: string | null
          connection_outcome: string | null
          corrected_address: string | null
          created_at: string
          created_by: string
          email: string
          expires_at: string
          home_confirmed_at: string | null
          home_corrected: boolean
          household_id: string
          id: string
          nonce: string
          org_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          campaign_id: string
          claimed_at?: string | null
          claimed_by?: string | null
          client_id?: string | null
          connection_outcome?: string | null
          corrected_address?: string | null
          created_at?: string
          created_by: string
          email: string
          expires_at: string
          home_confirmed_at?: string | null
          home_corrected?: boolean
          household_id: string
          id?: string
          nonce: string
          org_id: string
          revoked_at?: string | null
        }
        Update: {
          activated_at?: string | null
          campaign_id?: string
          claimed_at?: string | null
          claimed_by?: string | null
          client_id?: string | null
          connection_outcome?: string | null
          corrected_address?: string | null
          created_at?: string
          created_by?: string
          email?: string
          expires_at?: string
          home_confirmed_at?: string | null
          home_corrected?: boolean
          household_id?: string
          id?: string
          nonce?: string
          org_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitation_claim_invites_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "invitation_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_claim_invites_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "invitation_households"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_firm_members: {
        Row: {
          added_by: string | null
          created_at: string
          firm_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          firm_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          firm_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitation_firm_members_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "invitation_firms"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_firms: {
        Row: {
          created_at: string
          id: string
          lender_org_id: string | null
          name: string
          office_type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lender_org_id?: string | null
          name: string
          office_type?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          lender_org_id?: string | null
          name?: string
          office_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitation_firms_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_households: {
        Row: {
          activated_at: string | null
          activation_blocked: string | null
          activation_blocked_at: string | null
          address_key: string
          campaign_id: string
          claimed_at: string | null
          created_at: string
          email_key: string
          id: string
          wave: number
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          activation_blocked?: string | null
          activation_blocked_at?: string | null
          address_key: string
          campaign_id: string
          claimed_at?: string | null
          created_at?: string
          email_key: string
          id?: string
          wave?: number
        }
        Update: {
          activated_at?: string | null
          activation_blocked?: string | null
          activation_blocked_at?: string | null
          address_key?: string
          campaign_id?: string
          claimed_at?: string | null
          created_at?: string
          email_key?: string
          id?: string
          wave?: number
        }
        Relationships: [
          {
            foreignKeyName: "invitation_households_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "invitation_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_package_orders: {
        Row: {
          amount_paid_cents: number | null
          buyer_email: string
          buyer_name: string
          campaign_id: string | null
          created_at: string
          currency: string | null
          firm_id: string | null
          id: string
          language: string
          livemode: boolean
          office_name: string
          office_type: string
          onboarding_email_attempted_at: string | null
          onboarding_email_error: string | null
          onboarding_email_sent_at: string | null
          onboarding_email_status: string
          package_key: string
          paid_at: string | null
          price_cents: number
          status: string
          stripe_payment_intent_id: string | null
          stripe_session_id: string | null
          term_ends_on: string | null
          term_starts_on: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid_cents?: number | null
          buyer_email: string
          buyer_name: string
          campaign_id?: string | null
          created_at?: string
          currency?: string | null
          firm_id?: string | null
          id?: string
          language?: string
          livemode: boolean
          office_name: string
          office_type: string
          onboarding_email_attempted_at?: string | null
          onboarding_email_error?: string | null
          onboarding_email_sent_at?: string | null
          onboarding_email_status?: string
          package_key: string
          paid_at?: string | null
          price_cents: number
          status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          term_ends_on?: string | null
          term_starts_on?: string | null
          updated_at?: string
        }
        Update: {
          amount_paid_cents?: number | null
          buyer_email?: string
          buyer_name?: string
          campaign_id?: string | null
          created_at?: string
          currency?: string | null
          firm_id?: string | null
          id?: string
          language?: string
          livemode?: boolean
          office_name?: string
          office_type?: string
          onboarding_email_attempted_at?: string | null
          onboarding_email_error?: string | null
          onboarding_email_sent_at?: string | null
          onboarding_email_status?: string
          package_key?: string
          paid_at?: string | null
          price_cents?: number
          status?: string
          stripe_payment_intent_id?: string | null
          stripe_session_id?: string | null
          term_ends_on?: string | null
          term_starts_on?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitation_package_orders_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "invitation_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_package_orders_firm_id_fkey"
            columns: ["firm_id"]
            isOneToOne: false
            referencedRelation: "invitation_firms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_package_orders_package_key_fkey"
            columns: ["package_key"]
            isOneToOne: false
            referencedRelation: "invitation_packages"
            referencedColumns: ["key"]
          },
        ]
      }
      invitation_packages: {
        Row: {
          activation_allowance: number
          key: string
          lender_review_records: number
          lender_staff_users: number
          name: string
          price_cents: number
          sort_order: number
          stripe_price_id: string | null
          stripe_test_price_id: string | null
          term_months: number
          waves: number
        }
        ComputedFields: never
        Insert: {
          activation_allowance: number
          key: string
          lender_review_records?: number
          lender_staff_users?: number
          name: string
          price_cents: number
          sort_order?: number
          stripe_price_id?: string | null
          stripe_test_price_id?: string | null
          term_months?: number
          waves: number
        }
        Update: {
          activation_allowance?: number
          key?: string
          lender_review_records?: number
          lender_staff_users?: number
          name?: string
          price_cents?: number
          sort_order?: number
          stripe_price_id?: string | null
          stripe_test_price_id?: string | null
          term_months?: number
          waves?: number
        }
        Relationships: []
      }
      invitation_recipients: {
        Row: {
          address_key: string | null
          address_line1: string | null
          campaign_id: string
          city: string | null
          created_at: string
          email: string | null
          email_key: string | null
          household_id: string | null
          id: string
          import_key: string
          language: string
          matched_household_id: string | null
          reason: string | null
          recipient_name: string | null
          source_client_id: string | null
          source_org_id: string | null
          source_type: string
          state: string | null
          status: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address_key?: string | null
          address_line1?: string | null
          campaign_id: string
          city?: string | null
          created_at?: string
          email?: string | null
          email_key?: string | null
          household_id?: string | null
          id?: string
          import_key: string
          language?: string
          matched_household_id?: string | null
          reason?: string | null
          recipient_name?: string | null
          source_client_id?: string | null
          source_org_id?: string | null
          source_type: string
          state?: string | null
          status: string
          zip?: string | null
        }
        Update: {
          address_key?: string | null
          address_line1?: string | null
          campaign_id?: string
          city?: string | null
          created_at?: string
          email?: string | null
          email_key?: string | null
          household_id?: string | null
          id?: string
          import_key?: string
          language?: string
          matched_household_id?: string | null
          reason?: string | null
          recipient_name?: string | null
          source_client_id?: string | null
          source_org_id?: string | null
          source_type?: string
          state?: string | null
          status?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitation_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "invitation_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_recipients_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "invitation_households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_recipients_matched_household_id_fkey"
            columns: ["matched_household_id"]
            isOneToOne: false
            referencedRelation: "invitation_households"
            referencedColumns: ["id"]
          },
        ]
      }
      invitation_sends: {
        Row: {
          campaign_id: string
          created_at: string
          error: string | null
          household_id: string
          id: string
          kind: string
          provider_accepted_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          error?: string | null
          household_id: string
          id?: string
          kind: string
          provider_accepted_at?: string | null
          status?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          error?: string | null
          household_id?: string
          id?: string
          kind?: string
          provider_accepted_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitation_sends_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "invitation_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitation_sends_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "invitation_households"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_assignments: {
        Row: {
          claimed_at: string
          created_at: string
          ghl_opportunity_id: string | null
          id: string
          pro_id: string
          service_request_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          created_at?: string
          ghl_opportunity_id?: string | null
          id?: string
          pro_id: string
          service_request_id: string
          updated_at?: string
        }
        Update: {
          claimed_at?: string
          created_at?: string
          ghl_opportunity_id?: string | null
          id?: string
          pro_id?: string
          service_request_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_assignments_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_assignments_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_assignments_service_request_id_fkey"
            columns: ["service_request_id"]
            isOneToOne: true
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_handoffs: {
        Row: {
          attempts: number
          created_at: string
          error_message: string | null
          http_status: number | null
          id: string
          partner_id: string | null
          partner_lead_id: string | null
          payload: Json | null
          response: Json | null
          sent_at: string | null
          service_request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error_message?: string | null
          http_status?: number | null
          id?: string
          partner_id?: string | null
          partner_lead_id?: string | null
          payload?: Json | null
          response?: Json | null
          sent_at?: string | null
          service_request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error_message?: string | null
          http_status?: number | null
          id?: string
          partner_id?: string | null
          partner_lead_id?: string | null
          payload?: Json | null
          response?: Json | null
          sent_at?: string | null
          service_request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_handoffs_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "lead_partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_handoffs_service_request_id_fkey"
            columns: ["service_request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_offers: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          offered_at: string
          position: number
          pro_id: string
          responded_at: string | null
          service_request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          offered_at?: string
          position?: number
          pro_id: string
          responded_at?: string | null
          service_request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          offered_at?: string
          position?: number
          pro_id?: string
          responded_at?: string | null
          service_request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_offers_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_offers_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_offers_service_request_id_fkey"
            columns: ["service_request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_partners: {
        Row: {
          active: boolean
          auth_type: string
          categories: string[]
          created_at: string
          endpoint_url: string
          field_map: NonNullable<Json>
          id: string
          metros: string[]
          name: string
          payout_notes: string | null
          priority: number
          secret_name: string | null
          states: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          auth_type?: string
          categories?: string[]
          created_at?: string
          endpoint_url: string
          field_map?: NonNullable<Json>
          id?: string
          metros?: string[]
          name: string
          payout_notes?: string | null
          priority?: number
          secret_name?: string | null
          states?: string[]
          updated_at?: string
        }
        Update: {
          active?: boolean
          auth_type?: string
          categories?: string[]
          created_at?: string
          endpoint_url?: string
          field_map?: NonNullable<Json>
          id?: string
          metros?: string[]
          name?: string
          payout_notes?: string | null
          priority?: number
          secret_name?: string | null
          states?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      lender_activity: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          detail: string | null
          id: string
          lender_org_id: string
          portfolio_client_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          lender_org_id: string
          portfolio_client_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          lender_org_id?: string
          portfolio_client_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_activity_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lender_activity_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_discoveries: {
        Row: {
          allowance: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          duplicate_rows: number
          id: string
          invalid_rows: number
          opportunity_clients: number
          org_id: string
          over_allowance_rows: number
          portfolio_id: string | null
          properties_matched: number
          properties_unresolved: number
          property_set_hash: string | null
          provider_calls: number
          provider_cost_ten_thousandths: number
          revealed_count: number
          risk_flags: NonNullable<Json>
          started_at: string | null
          status: string
          submitted_rows: number
          unique_properties: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowance?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          id?: string
          invalid_rows?: number
          opportunity_clients?: number
          org_id: string
          over_allowance_rows?: number
          portfolio_id?: string | null
          properties_matched?: number
          properties_unresolved?: number
          property_set_hash?: string | null
          provider_calls?: number
          provider_cost_ten_thousandths?: number
          revealed_count?: number
          risk_flags?: NonNullable<Json>
          started_at?: string | null
          status?: string
          submitted_rows?: number
          unique_properties?: number
          updated_at?: string
        }
        Update: {
          allowance?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          id?: string
          invalid_rows?: number
          opportunity_clients?: number
          org_id?: string
          over_allowance_rows?: number
          portfolio_id?: string | null
          properties_matched?: number
          properties_unresolved?: number
          property_set_hash?: string | null
          provider_calls?: number
          provider_cost_ten_thousandths?: number
          revealed_count?: number
          risk_flags?: NonNullable<Json>
          started_at?: string | null
          status?: string
          submitted_rows?: number
          unique_properties?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_discoveries_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lender_discoveries_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_discovery_results: {
        Row: {
          created_at: string
          discovery_id: string
          id: string
          opportunity_id: string | null
          portfolio_client_id: string
          primary_category: string
          primary_group: string
          rank: number
          revealed: boolean
          score: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discovery_id: string
          id?: string
          opportunity_id?: string | null
          portfolio_client_id: string
          primary_category: string
          primary_group: string
          rank?: number
          revealed?: boolean
          score?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          discovery_id?: string
          id?: string
          opportunity_id?: string | null
          portfolio_client_id?: string
          primary_category?: string
          primary_group?: string
          rank?: number
          revealed?: boolean
          score?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_discovery_results_discovery_id_fkey"
            columns: ["discovery_id"]
            isOneToOne: false
            referencedRelation: "lender_discoveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lender_discovery_results_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lender_discovery_results_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_member_profiles: {
        Row: {
          contact_name: string | null
          contact_phone: string | null
          contact_title: string | null
          created_at: string
          id: string
          lender_org_id: string
          license_number: string | null
          logo_url: string | null
          reply_to_email: string | null
          sender_name: string | null
          signoff: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_name?: string | null
          contact_phone?: string | null
          contact_title?: string | null
          created_at?: string
          id?: string
          lender_org_id: string
          license_number?: string | null
          logo_url?: string | null
          reply_to_email?: string | null
          sender_name?: string | null
          signoff?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          contact_name?: string | null
          contact_phone?: string | null
          contact_title?: string | null
          created_at?: string
          id?: string
          lender_org_id?: string
          license_number?: string | null
          logo_url?: string | null
          reply_to_email?: string | null
          sender_name?: string | null
          signoff?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_member_profiles_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_members: {
        Row: {
          created_at: string
          id: string
          lender_org_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lender_org_id: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lender_org_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_members_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_orgs: {
        Row: {
          activated_at: string | null
          active: boolean
          commitment_ends_at: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_title: string | null
          created_at: string
          current_period_end: string | null
          discovery_state: string
          id: string
          is_test_account: boolean
          license_number: string | null
          logo_url: string | null
          name: string
          org_type: string
          pending_plan_effective_at: string | null
          pending_plan_key: string | null
          plan: string
          plan_key: string | null
          primary_contact_email: string | null
          profile_allowance: number
          reply_to_email: string | null
          reserved_profiles: number
          retained_member_ids: string[] | null
          scenario_rate_label: string | null
          scenario_rate_pct: number | null
          scenario_rate_set_at: string | null
          scenario_rate_set_by: string | null
          seat_limit: number | null
          sender_name: string | null
          signoff: string | null
          sponsored_allocation: number
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          stripe_test_customer_id: string | null
          subscription_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          active?: boolean
          commitment_ends_at?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_title?: string | null
          created_at?: string
          current_period_end?: string | null
          discovery_state?: string
          id?: string
          is_test_account?: boolean
          license_number?: string | null
          logo_url?: string | null
          name: string
          org_type?: string
          pending_plan_effective_at?: string | null
          pending_plan_key?: string | null
          plan?: string
          plan_key?: string | null
          primary_contact_email?: string | null
          profile_allowance?: number
          reply_to_email?: string | null
          reserved_profiles?: number
          retained_member_ids?: string[] | null
          scenario_rate_label?: string | null
          scenario_rate_pct?: number | null
          scenario_rate_set_at?: string | null
          scenario_rate_set_by?: string | null
          seat_limit?: number | null
          sender_name?: string | null
          signoff?: string | null
          sponsored_allocation?: number
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          stripe_test_customer_id?: string | null
          subscription_status?: string
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          active?: boolean
          commitment_ends_at?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_title?: string | null
          created_at?: string
          current_period_end?: string | null
          discovery_state?: string
          id?: string
          is_test_account?: boolean
          license_number?: string | null
          logo_url?: string | null
          name?: string
          org_type?: string
          pending_plan_effective_at?: string | null
          pending_plan_key?: string | null
          plan?: string
          plan_key?: string | null
          primary_contact_email?: string | null
          profile_allowance?: number
          reply_to_email?: string | null
          reserved_profiles?: number
          retained_member_ids?: string[] | null
          scenario_rate_label?: string | null
          scenario_rate_pct?: number | null
          scenario_rate_set_at?: string | null
          scenario_rate_set_by?: string | null
          seat_limit?: number | null
          sender_name?: string | null
          signoff?: string | null
          sponsored_allocation?: number
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          stripe_test_customer_id?: string | null
          subscription_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_orgs_pending_plan_key_fkey"
            columns: ["pending_plan_key"]
            isOneToOne: false
            referencedRelation: "plan_tiers"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "lender_orgs_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plan_tiers"
            referencedColumns: ["key"]
          },
        ]
      }
      lender_portfolio_clients: {
        Row: {
          address_key: string | null
          address_line1: string
          archived_at: string | null
          archived_reason: string | null
          city: string | null
          client_email: string | null
          client_name: string | null
          client_phone: string | null
          close_date: string | null
          contact_marketing_permission: string
          created_at: string
          homeowner_id: string | null
          id: string
          intelligence_access_scope: string[]
          last_intel_refreshed_at: string | null
          loan_amount_at_close_cents: number | null
          notes: string | null
          portfolio_id: string
          rate_at_close: number | null
          relationship_basis: string
          state: string | null
          term_months: number | null
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address_key?: string | null
          address_line1: string
          archived_at?: string | null
          archived_reason?: string | null
          city?: string | null
          client_email?: string | null
          client_name?: string | null
          client_phone?: string | null
          close_date?: string | null
          contact_marketing_permission?: string
          created_at?: string
          homeowner_id?: string | null
          id?: string
          intelligence_access_scope?: string[]
          last_intel_refreshed_at?: string | null
          loan_amount_at_close_cents?: number | null
          notes?: string | null
          portfolio_id: string
          rate_at_close?: number | null
          relationship_basis?: string
          state?: string | null
          term_months?: number | null
          updated_at?: string
          zip?: string | null
        }
        Update: {
          address_key?: string | null
          address_line1?: string
          archived_at?: string | null
          archived_reason?: string | null
          city?: string | null
          client_email?: string | null
          client_name?: string | null
          client_phone?: string | null
          close_date?: string | null
          contact_marketing_permission?: string
          created_at?: string
          homeowner_id?: string | null
          id?: string
          intelligence_access_scope?: string[]
          last_intel_refreshed_at?: string | null
          loan_amount_at_close_cents?: number | null
          notes?: string | null
          portfolio_id?: string
          rate_at_close?: number | null
          relationship_basis?: string
          state?: string | null
          term_months?: number | null
          updated_at?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lender_portfolio_clients_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_portfolios: {
        Row: {
          assigned_user_id: string | null
          created_at: string
          id: string
          lender_org_id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_user_id?: string | null
          created_at?: string
          id?: string
          lender_org_id: string
          name: string
          updated_at?: string
        }
        Update: {
          assigned_user_id?: string | null
          created_at?: string
          id?: string
          lender_org_id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_portfolios_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_suspended_members: {
        Row: {
          id: string
          lender_org_id: string
          member_since: string | null
          reason: string
          role: string
          suspended_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          lender_org_id: string
          member_since?: string | null
          reason?: string
          role?: string
          suspended_at?: string
          user_id: string
        }
        Update: {
          id?: string
          lender_org_id?: string
          member_since?: string | null
          reason?: string
          role?: string
          suspended_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_suspended_members_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      lender_team_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          canceled_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          lender_org_id: string
          role: string
          status: string
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          canceled_at?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          lender_org_id: string
          role?: string
          status?: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          canceled_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          lender_org_id?: string
          role?: string
          status?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lender_team_invitations_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      market_rates: {
        Row: {
          as_of_date: string
          created_at: string
          fetched_at: string
          id: string
          rate_pct: number
          series_key: string
          source: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          as_of_date: string
          created_at?: string
          fetched_at?: string
          id?: string
          rate_pct: number
          series_key: string
          source: string
          source_url?: string | null
        }
        Update: {
          as_of_date?: string
          created_at?: string
          fetched_at?: string
          id?: string
          rate_pct?: number
          series_key?: string
          source?: string
          source_url?: string | null
        }
        Relationships: []
      }
      opportunity_actions: {
        Row: {
          action_key: string
          audience: string
          benchmark_as_of: string | null
          benchmark_rate_pct: number | null
          benchmark_source: string | null
          channel: string
          created_at: string
          draft_body: string | null
          draft_model: string | null
          draft_subject: string | null
          drafted_at: string | null
          headline: string
          id: string
          opportunity_id: string
          org_id: string
          portfolio_client_id: string
          rank_score: number
          temperature: string
          updated_at: string
          why: string
        }
        ComputedFields: never
        Insert: {
          action_key: string
          audience: string
          benchmark_as_of?: string | null
          benchmark_rate_pct?: number | null
          benchmark_source?: string | null
          channel: string
          created_at?: string
          draft_body?: string | null
          draft_model?: string | null
          draft_subject?: string | null
          drafted_at?: string | null
          headline: string
          id?: string
          opportunity_id: string
          org_id: string
          portfolio_client_id: string
          rank_score?: number
          temperature: string
          updated_at?: string
          why: string
        }
        Update: {
          action_key?: string
          audience?: string
          benchmark_as_of?: string | null
          benchmark_rate_pct?: number | null
          benchmark_source?: string | null
          channel?: string
          created_at?: string
          draft_body?: string | null
          draft_model?: string | null
          draft_subject?: string | null
          drafted_at?: string | null
          headline?: string
          id?: string
          opportunity_id?: string
          org_id?: string
          portfolio_client_id?: string
          rank_score?: number
          temperature?: string
          updated_at?: string
          why?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_actions_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_actions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_actions_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_outcomes: {
        Row: {
          actor_user_id: string | null
          created_at: string
          id: string
          next_step: string | null
          next_step_due_at: string | null
          note: string | null
          occurred_at: string
          opportunity_id: string | null
          org_id: string
          portfolio_client_id: string
          stage: string
          value_cents: number | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          id?: string
          next_step?: string | null
          next_step_due_at?: string | null
          note?: string | null
          occurred_at?: string
          opportunity_id?: string | null
          org_id: string
          portfolio_client_id: string
          stage: string
          value_cents?: number | null
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          id?: string
          next_step?: string | null
          next_step_due_at?: string | null
          note?: string | null
          occurred_at?: string
          opportunity_id?: string | null
          org_id?: string
          portfolio_client_id?: string
          stage?: string
          value_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_outcomes_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_outcomes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_outcomes_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      org_addons: {
        Row: {
          addon_key: string
          created_at: string
          ended_at: string | null
          id: string
          org_id: string
          quantity: number
          started_at: string
          status: string
          stripe_subscription_item_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addon_key: string
          created_at?: string
          ended_at?: string | null
          id?: string
          org_id: string
          quantity?: number
          started_at?: string
          status?: string
          stripe_subscription_item_id?: string | null
          updated_at?: string
        }
        Update: {
          addon_key?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          org_id?: string
          quantity?: number
          started_at?: string
          status?: string
          stripe_subscription_item_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_addons_addon_key_fkey"
            columns: ["addon_key"]
            isOneToOne: false
            referencedRelation: "addon_products"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "org_addons_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_aliases: {
        Row: {
          alias: string
          alias_normalized: string
          created_at: string
          created_by: string | null
          id: string
          org_id: string
          trusted: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          alias_normalized: string
          created_at?: string
          created_by?: string | null
          id?: string
          org_id: string
          trusted?: boolean
          updated_at?: string
        }
        Update: {
          alias?: string
          alias_normalized?: string
          created_at?: string
          created_by?: string | null
          id?: string
          org_id?: string
          trusted?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_aliases_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_channel_permissions: {
        Row: {
          automated_contact_allowed: boolean
          consent_at: string | null
          consent_basis: string
          consent_source: string
          created_at: string
          do_not_call: boolean
          do_not_email: boolean
          do_not_text: boolean
          email_allowed: boolean
          homeowner_id: string | null
          id: string
          notes: string | null
          org_id: string | null
          phone_allowed: boolean
          portfolio_client_id: string
          sms_allowed: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automated_contact_allowed?: boolean
          consent_at?: string | null
          consent_basis?: string
          consent_source?: string
          created_at?: string
          do_not_call?: boolean
          do_not_email?: boolean
          do_not_text?: boolean
          email_allowed?: boolean
          homeowner_id?: string | null
          id?: string
          notes?: string | null
          org_id?: string | null
          phone_allowed?: boolean
          portfolio_client_id: string
          sms_allowed?: boolean
          updated_at?: string
        }
        Update: {
          automated_contact_allowed?: boolean
          consent_at?: string | null
          consent_basis?: string
          consent_source?: string
          created_at?: string
          do_not_call?: boolean
          do_not_email?: boolean
          do_not_text?: boolean
          email_allowed?: boolean
          homeowner_id?: string | null
          id?: string
          notes?: string | null
          org_id?: string | null
          phone_allowed?: boolean
          portfolio_client_id?: string
          sms_allowed?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_channel_permissions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_channel_permissions_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: true
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_events: {
        Row: {
          campaign_send_id: string | null
          created_at: string
          detail: string | null
          event: string
          id: string
          message_id: string | null
          occurred_at: string
          opportunity_id: string | null
          org_id: string
          portfolio_client_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_send_id?: string | null
          created_at?: string
          detail?: string | null
          event: string
          id?: string
          message_id?: string | null
          occurred_at?: string
          opportunity_id?: string | null
          org_id: string
          portfolio_client_id: string
        }
        Update: {
          campaign_send_id?: string | null
          created_at?: string
          detail?: string | null
          event?: string
          id?: string
          message_id?: string | null
          occurred_at?: string
          opportunity_id?: string | null
          org_id?: string
          portfolio_client_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_events_campaign_send_id_fkey"
            columns: ["campaign_send_id"]
            isOneToOne: false
            referencedRelation: "campaign_sends"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "outreach_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_events_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_events_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_messages: {
        Row: {
          actor_user_id: string | null
          body: string | null
          channel: string
          created_at: string
          error_message: string | null
          id: string
          opportunity_id: string | null
          org_id: string
          portfolio_client_id: string
          recipient_email: string | null
          sent_at: string | null
          status: string
          subject: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          body?: string | null
          channel: string
          created_at?: string
          error_message?: string | null
          id?: string
          opportunity_id?: string | null
          org_id: string
          portfolio_client_id: string
          recipient_email?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
        }
        Update: {
          actor_user_id?: string | null
          body?: string | null
          channel?: string
          created_at?: string
          error_message?: string | null
          id?: string
          opportunity_id?: string | null
          org_id?: string
          portfolio_client_id?: string
          recipient_email?: string | null
          sent_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_messages_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_messages_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_messages_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_tiers: {
        Row: {
          active: boolean
          audience: string
          created_at: string
          credits_included: number | null
          key: string
          name: string
          positioning: string | null
          price_cents: number | null
          profile_allowance: number | null
          seat_limit: number | null
          selectable: boolean
          sort_order: number
          sponsored_allocation: number | null
          sponsored_seats: number | null
          stripe_price_id: string | null
          stripe_test_price_id: string | null
          team_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          audience: string
          created_at?: string
          credits_included?: number | null
          key: string
          name: string
          positioning?: string | null
          price_cents?: number | null
          profile_allowance?: number | null
          seat_limit?: number | null
          selectable?: boolean
          sort_order?: number
          sponsored_allocation?: number | null
          sponsored_seats?: number | null
          stripe_price_id?: string | null
          stripe_test_price_id?: string | null
          team_enabled?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          audience?: string
          created_at?: string
          credits_included?: number | null
          key?: string
          name?: string
          positioning?: string | null
          price_cents?: number | null
          profile_allowance?: number | null
          seat_limit?: number | null
          selectable?: boolean
          sort_order?: number
          sponsored_allocation?: number | null
          sponsored_seats?: number | null
          stripe_price_id?: string | null
          stripe_test_price_id?: string | null
          team_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      platform_config: {
        Row: {
          created_at: string
          description: string
          key: string
          updated_at: string
          value_int: number | null
          value_text: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          key: string
          updated_at?: string
          value_int?: number | null
          value_text?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          key?: string
          updated_at?: string
          value_int?: number | null
          value_text?: string | null
        }
        Relationships: []
      }
      premium_memberships: {
        Row: {
          canceled_at: string | null
          created_at: string
          disclosure_version: string
          ends_at: string | null
          funding_source: string
          homeowner_id: string
          id: string
          price_cents: number | null
          sponsorship_id: string | null
          started_at: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canceled_at?: string | null
          created_at?: string
          disclosure_version?: string
          ends_at?: string | null
          funding_source: string
          homeowner_id: string
          id?: string
          price_cents?: number | null
          sponsorship_id?: string | null
          started_at?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: string
          updated_at?: string
        }
        Update: {
          canceled_at?: string | null
          created_at?: string
          disclosure_version?: string
          ends_at?: string | null
          funding_source?: string
          homeowner_id?: string
          id?: string
          price_cents?: number | null
          sponsorship_id?: string | null
          started_at?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "premium_memberships_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "premium_memberships_sponsorship_id_fkey"
            columns: ["sponsorship_id"]
            isOneToOne: false
            referencedRelation: "premium_sponsorships"
            referencedColumns: ["id"]
          },
        ]
      }
      premium_sponsorships: {
        Row: {
          created_at: string
          created_by: string | null
          disclosure_version: string
          ended_at: string | null
          homeowner_id: string | null
          id: string
          lender_org_id: string
          notes: string | null
          portfolio_client_id: string | null
          started_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          disclosure_version?: string
          ended_at?: string | null
          homeowner_id?: string | null
          id?: string
          lender_org_id: string
          notes?: string | null
          portfolio_client_id?: string | null
          started_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          disclosure_version?: string
          ended_at?: string | null
          homeowner_id?: string | null
          id?: string
          lender_org_id?: string
          notes?: string | null
          portfolio_client_id?: string | null
          started_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "premium_sponsorships_homeowner_id_fkey"
            columns: ["homeowner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "premium_sponsorships_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "premium_sponsorships_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pro_coverage: {
        Row: {
          category: string
          created_at: string
          id: string
          metro: string | null
          pro_id: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          metro?: string | null
          pro_id: string
          zip?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          metro?: string | null
          pro_id?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pro_coverage_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pro_coverage_pro_id_fkey"
            columns: ["pro_id"]
            isOneToOne: false
            referencedRelation: "pros_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      pro_email_verifications: {
        Row: {
          method: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          method: string
          user_id: string
          verified_at?: string
        }
        Update: {
          method?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      professional_conversations: {
        Row: {
          created_at: string
          created_by: string
          edited_fields: NonNullable<Json>
          follow_up_date: string | null
          follow_up_reason: string | null
          follow_up_timeframe_text: string | null
          id: string
          key_facts: NonNullable<Json>
          next_step: string | null
          opportunity_id: string | null
          org_id: string
          original_language: string
          outcome_id: string | null
          outcome_stage: string | null
          portfolio_client_id: string
          source: string
          suggested_opener: string | null
          summary: string
          transcript: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          edited_fields?: NonNullable<Json>
          follow_up_date?: string | null
          follow_up_reason?: string | null
          follow_up_timeframe_text?: string | null
          id?: string
          key_facts?: NonNullable<Json>
          next_step?: string | null
          opportunity_id?: string | null
          org_id: string
          original_language?: string
          outcome_id?: string | null
          outcome_stage?: string | null
          portfolio_client_id: string
          source?: string
          suggested_opener?: string | null
          summary: string
          transcript: string
        }
        Update: {
          created_at?: string
          created_by?: string
          edited_fields?: NonNullable<Json>
          follow_up_date?: string | null
          follow_up_reason?: string | null
          follow_up_timeframe_text?: string | null
          id?: string
          key_facts?: NonNullable<Json>
          next_step?: string | null
          opportunity_id?: string | null
          org_id?: string
          original_language?: string
          outcome_id?: string | null
          outcome_stage?: string | null
          portfolio_client_id?: string
          source?: string
          suggested_opener?: string | null
          summary?: string
          transcript?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_conversations_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_conversations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_conversations_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "opportunity_outcomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_conversations_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by_user_id: string | null
          created_at: string
          created_by: string | null
          declined_at: string | null
          expires_at: string
          id: string
          invitation_context: string
          invited_email_normalized: string
          invited_professional_id: string
          inviter_org_id: string
          last_sent_at: string | null
          related_resource_relationship_id: string | null
          revoked_at: string | null
          send_count: number
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          created_at?: string
          created_by?: string | null
          declined_at?: string | null
          expires_at?: string
          id?: string
          invitation_context?: string
          invited_email_normalized: string
          invited_professional_id: string
          inviter_org_id: string
          last_sent_at?: string | null
          related_resource_relationship_id?: string | null
          revoked_at?: string | null
          send_count?: number
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          created_at?: string
          created_by?: string | null
          declined_at?: string | null
          expires_at?: string
          id?: string
          invitation_context?: string
          invited_email_normalized?: string
          invited_professional_id?: string
          inviter_org_id?: string
          last_sent_at?: string | null
          related_resource_relationship_id?: string | null
          revoked_at?: string | null
          send_count?: number
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "professional_invitations_invited_professional_id_fkey"
            columns: ["invited_professional_id"]
            isOneToOne: false
            referencedRelation: "professionals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_invitations_inviter_org_id_fkey"
            columns: ["inviter_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_invitations_related_resource_relationship_id_fkey"
            columns: ["related_resource_relationship_id"]
            isOneToOne: false
            referencedRelation: "relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      professional_notification_prefs: {
        Row: {
          audience: string
          created_at: string
          daily_read_email_enabled: boolean
          id: string
          org_id: string
          timezone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          created_at?: string
          daily_read_email_enabled?: boolean
          id?: string
          org_id: string
          timezone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          audience?: string
          created_at?: string
          daily_read_email_enabled?: boolean
          id?: string
          org_id?: string
          timezone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      professionals: {
        Row: {
          claim_status: string
          created_at: string
          created_by: string | null
          email_normalized: string | null
          email_verified: boolean
          full_name: string
          id: string
          license_number: string | null
          license_state: string | null
          nmls_id: string | null
          org_id: string | null
          org_name_raw: string | null
          phone_normalized: string | null
          phone_verified: boolean
          roles: string[]
          updated_at: string
          user_id: string | null
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          claim_status?: string
          created_at?: string
          created_by?: string | null
          email_normalized?: string | null
          email_verified?: boolean
          full_name: string
          id?: string
          license_number?: string | null
          license_state?: string | null
          nmls_id?: string | null
          org_id?: string | null
          org_name_raw?: string | null
          phone_normalized?: string | null
          phone_verified?: boolean
          roles?: string[]
          updated_at?: string
          user_id?: string | null
          verification_status?: string
        }
        Update: {
          claim_status?: string
          created_at?: string
          created_by?: string | null
          email_normalized?: string | null
          email_verified?: boolean
          full_name?: string
          id?: string
          license_number?: string | null
          license_state?: string | null
          nmls_id?: string | null
          org_id?: string | null
          org_name_raw?: string | null
          phone_normalized?: string | null
          phone_verified?: boolean
          roles?: string[]
          updated_at?: string
          user_id?: string | null
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "professionals_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string | null
          campaign_opt_out: boolean
          city: string | null
          created_at: string
          email: string | null
          full_name: string | null
          ghl_last_synced_at: string | null
          id: string
          is_test_account: boolean
          language: string
          last_activity_at: string
          lifecycle_stage: Database["public"]["Enums"]["lifecycle_stage"]
          phone: string | null
          state: string | null
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          campaign_opt_out?: boolean
          city?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          ghl_last_synced_at?: string | null
          id: string
          is_test_account?: boolean
          language?: string
          last_activity_at?: string
          lifecycle_stage?: Database["public"]["Enums"]["lifecycle_stage"]
          phone?: string | null
          state?: string | null
          updated_at?: string
          zip?: string | null
        }
        Update: {
          address?: string | null
          campaign_opt_out?: boolean
          city?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          ghl_last_synced_at?: string | null
          id?: string
          is_test_account?: boolean
          language?: string
          last_activity_at?: string
          lifecycle_stage?: Database["public"]["Enums"]["lifecycle_stage"]
          phone?: string | null
          state?: string | null
          updated_at?: string
          zip?: string | null
        }
        Relationships: []
      }
      property_enrichment_queue: {
        Row: {
          address_normalized: string | null
          address_verified_at: string | null
          attempts: number
          claim_token: string | null
          completed_at: string | null
          created_at: string
          id: string
          last_error: string | null
          last_result: string | null
          lease_expires_at: string | null
          next_attempt_at: string
          portfolio_client_id: string
          portfolio_id: string
          priority: number
          requested_classes: string[]
          started_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address_normalized?: string | null
          address_verified_at?: string | null
          attempts?: number
          claim_token?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_result?: string | null
          lease_expires_at?: string | null
          next_attempt_at?: string
          portfolio_client_id: string
          portfolio_id: string
          priority?: number
          requested_classes?: string[]
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address_normalized?: string | null
          address_verified_at?: string | null
          attempts?: number
          claim_token?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          last_result?: string | null
          lease_expires_at?: string | null
          next_attempt_at?: string
          portfolio_client_id?: string
          portfolio_id?: string
          priority?: number
          requested_classes?: string[]
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_enrichment_queue_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: true
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_enrichment_queue_portfolio_id_fkey"
            columns: ["portfolio_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
        ]
      }
      property_intel: {
        Row: {
          address_line1: string
          address_normalized: string
          attom_id: string | null
          avm: Json | null
          avm_fetched_at: string | null
          batchdata_enriched_at: string | null
          city: string | null
          created_at: string
          detail: Json | null
          detail_fetched_at: string | null
          id: string
          mortgage: Json | null
          mortgage_fetched_at: string | null
          neighborhood: Json | null
          neighborhood_fetched_at: string | null
          owner: Json | null
          owner_fetched_at: string | null
          permits: Json | null
          permits_fetched_at: string | null
          risk: Json | null
          risk_fetched_at: string | null
          sales: Json | null
          sales_fetched_at: string | null
          source: string | null
          state: string | null
          tax: Json | null
          tax_fetched_at: string | null
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1: string
          address_normalized: string
          attom_id?: string | null
          avm?: Json | null
          avm_fetched_at?: string | null
          batchdata_enriched_at?: string | null
          city?: string | null
          created_at?: string
          detail?: Json | null
          detail_fetched_at?: string | null
          id?: string
          mortgage?: Json | null
          mortgage_fetched_at?: string | null
          neighborhood?: Json | null
          neighborhood_fetched_at?: string | null
          owner?: Json | null
          owner_fetched_at?: string | null
          permits?: Json | null
          permits_fetched_at?: string | null
          risk?: Json | null
          risk_fetched_at?: string | null
          sales?: Json | null
          sales_fetched_at?: string | null
          source?: string | null
          state?: string | null
          tax?: Json | null
          tax_fetched_at?: string | null
          updated_at?: string
          zip?: string | null
        }
        Update: {
          address_line1?: string
          address_normalized?: string
          attom_id?: string | null
          avm?: Json | null
          avm_fetched_at?: string | null
          batchdata_enriched_at?: string | null
          city?: string | null
          created_at?: string
          detail?: Json | null
          detail_fetched_at?: string | null
          id?: string
          mortgage?: Json | null
          mortgage_fetched_at?: string | null
          neighborhood?: Json | null
          neighborhood_fetched_at?: string | null
          owner?: Json | null
          owner_fetched_at?: string | null
          permits?: Json | null
          permits_fetched_at?: string | null
          risk?: Json | null
          risk_fetched_at?: string | null
          sales?: Json | null
          sales_fetched_at?: string | null
          source?: string | null
          state?: string | null
          tax?: Json | null
          tax_fetched_at?: string | null
          updated_at?: string
          zip?: string | null
        }
        Relationships: []
      }
      property_intel_misses: {
        Row: {
          address_normalized: string
          created_at: string
          endpoint: string
          id: string
          last_seen_at: string
          occurrences: number
          reason: string
          status: number | null
          suppressed_until: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address_normalized: string
          created_at?: string
          endpoint: string
          id?: string
          last_seen_at?: string
          occurrences?: number
          reason: string
          status?: number | null
          suppressed_until?: string
          updated_at?: string
        }
        Update: {
          address_normalized?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_seen_at?: string
          occurrences?: number
          reason?: string
          status?: number | null
          suppressed_until?: string
          updated_at?: string
        }
        Relationships: []
      }
      property_listing_status: {
        Row: {
          created_at: string
          expiry_date: string | null
          id: string
          list_date: string | null
          list_price_cents: number | null
          listed_with_other_agent: boolean
          listing_agent_name: string | null
          portfolio_client_id: string
          raw: Json | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expiry_date?: string | null
          id?: string
          list_date?: string | null
          list_price_cents?: number | null
          listed_with_other_agent?: boolean
          listing_agent_name?: string | null
          portfolio_client_id: string
          raw?: Json | null
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expiry_date?: string | null
          id?: string
          list_date?: string | null
          list_price_cents?: number | null
          listed_with_other_agent?: boolean
          listing_agent_name?: string | null
          portfolio_client_id?: string
          raw?: Json | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_listing_status_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: true
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pros: {
        Row: {
          accepting_leads: boolean
          active: boolean
          business_name: string
          category: string
          claimed_count: number
          created_at: string
          email: string | null
          ghl_contact_id: string | null
          id: string
          is_founding_partner: boolean
          language: string
          monthly_price_cents: number
          phone: string | null
          plan: string
          rating: number | null
          reviews_count: number
          service_area: string | null
          subscription_activated_at: string | null
          subscription_status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepting_leads?: boolean
          active?: boolean
          business_name: string
          category: string
          claimed_count?: number
          created_at?: string
          email?: string | null
          ghl_contact_id?: string | null
          id?: string
          is_founding_partner?: boolean
          language?: string
          monthly_price_cents?: number
          phone?: string | null
          plan?: string
          rating?: number | null
          reviews_count?: number
          service_area?: string | null
          subscription_activated_at?: string | null
          subscription_status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          accepting_leads?: boolean
          active?: boolean
          business_name?: string
          category?: string
          claimed_count?: number
          created_at?: string
          email?: string | null
          ghl_contact_id?: string | null
          id?: string
          is_founding_partner?: boolean
          language?: string
          monthly_price_cents?: number
          phone?: string | null
          plan?: string
          rating?: number | null
          reviews_count?: number
          service_area?: string | null
          subscription_activated_at?: string | null
          subscription_status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      relationships: {
        Row: {
          asserted_at: string | null
          asserted_by: string | null
          confidence: number | null
          confirmed_at: string | null
          confirmed_by: string | null
          consent_record_id: string | null
          created_at: string
          evidence: NonNullable<Json>
          id: string
          object_id: string
          object_type: string
          org_id: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          relationship_type: string
          revoked_at: string | null
          source: string
          source_record: Json | null
          source_relationship_id: string | null
          status: string
          subject_id: string
          subject_type: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          asserted_at?: string | null
          asserted_by?: string | null
          confidence?: number | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          consent_record_id?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          object_id: string
          object_type: string
          org_id?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          relationship_type: string
          revoked_at?: string | null
          source: string
          source_record?: Json | null
          source_relationship_id?: string | null
          status?: string
          subject_id: string
          subject_type: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          asserted_at?: string | null
          asserted_by?: string | null
          confidence?: number | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          consent_record_id?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          object_id?: string
          object_type?: string
          org_id?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          relationship_type?: string
          revoked_at?: string | null
          source?: string
          source_record?: Json | null
          source_relationship_id?: string | null
          status?: string
          subject_id?: string
          subject_type?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "relationships_consent_record_id_fkey"
            columns: ["consent_record_id"]
            isOneToOne: false
            referencedRelation: "consent_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "relationships_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "relationships_source_relationship_id_fkey"
            columns: ["source_relationship_id"]
            isOneToOne: false
            referencedRelation: "relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      rr_cursor: {
        Row: {
          category: string
          last_pro_id: string | null
          metro: string | null
          updated_at: string
          zip: string
        }
        ComputedFields: never
        Insert: {
          category: string
          last_pro_id?: string | null
          metro?: string | null
          updated_at?: string
          zip: string
        }
        Update: {
          category?: string
          last_pro_id?: string | null
          metro?: string | null
          updated_at?: string
          zip?: string
        }
        Relationships: [
          {
            foreignKeyName: "rr_cursor_last_pro_id_fkey"
            columns: ["last_pro_id"]
            isOneToOne: false
            referencedRelation: "pros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rr_cursor_last_pro_id_fkey"
            columns: ["last_pro_id"]
            isOneToOne: false
            referencedRelation: "pros_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      seller_intent_submissions: {
        Row: {
          created_at: string
          homeowner_id: string
          id: string
          kind: string
          note: string | null
          timeframe: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          homeowner_id: string
          id?: string
          kind: string
          note?: string | null
          timeframe?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          homeowner_id?: string
          id?: string
          kind?: string
          note?: string | null
          timeframe?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      service_delivery_events: {
        Row: {
          event_type: string
          homeowner_id: string | null
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
          org_id: string
          portfolio_client_id: string | null
          quantity: number
        }
        ComputedFields: never
        Insert: {
          event_type: string
          homeowner_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          org_id: string
          portfolio_client_id?: string | null
          quantity?: number
        }
        Update: {
          event_type?: string
          homeowner_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          org_id?: string
          portfolio_client_id?: string | null
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_delivery_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      service_requests: {
        Row: {
          address: string | null
          amount_cents: number | null
          budget_max: number | null
          budget_min: number | null
          cancellation_reason: string | null
          cancelled_at: string | null
          category: string
          city: string | null
          completed_at: string | null
          created_at: string
          description: string | null
          homeowner_id: string | null
          id: string
          invoice_cents: number | null
          invoice_path: string | null
          metro: string | null
          notes: string | null
          pro_notes: string | null
          receipt_path: string | null
          routing_status: string
          scheduled_at: string | null
          source: string
          state: string | null
          status: string
          timeline: string | null
          updated_at: string
          vendor_name: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          amount_cents?: number | null
          budget_max?: number | null
          budget_min?: number | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          category: string
          city?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          homeowner_id?: string | null
          id?: string
          invoice_cents?: number | null
          invoice_path?: string | null
          metro?: string | null
          notes?: string | null
          pro_notes?: string | null
          receipt_path?: string | null
          routing_status?: string
          scheduled_at?: string | null
          source?: string
          state?: string | null
          status?: string
          timeline?: string | null
          updated_at?: string
          vendor_name?: string | null
          zip?: string | null
        }
        Update: {
          address?: string | null
          amount_cents?: number | null
          budget_max?: number | null
          budget_min?: number | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          category?: string
          city?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          homeowner_id?: string | null
          id?: string
          invoice_cents?: number | null
          invoice_path?: string | null
          metro?: string | null
          notes?: string | null
          pro_notes?: string | null
          receipt_path?: string | null
          routing_status?: string
          scheduled_at?: string | null
          source?: string
          state?: string | null
          status?: string
          timeline?: string | null
          updated_at?: string
          vendor_name?: string | null
          zip?: string | null
        }
        Relationships: []
      }
      shared_opportunities: {
        Row: {
          agent_opportunity_id: string | null
          agent_org_id: string
          connection_id: string | null
          created_at: string
          id: string
          lender_opportunity_id: string | null
          lender_org_id: string
          portfolio_client_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_opportunity_id?: string | null
          agent_org_id: string
          connection_id?: string | null
          created_at?: string
          id?: string
          lender_opportunity_id?: string | null
          lender_org_id: string
          portfolio_client_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          agent_opportunity_id?: string | null
          agent_org_id?: string
          connection_id?: string | null
          created_at?: string
          id?: string
          lender_opportunity_id?: string | null
          lender_org_id?: string
          portfolio_client_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_opportunities_agent_opportunity_id_fkey"
            columns: ["agent_opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_opportunities_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_opportunities_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "agent_lender_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_opportunities_lender_opportunity_id_fkey"
            columns: ["lender_opportunity_id"]
            isOneToOne: false
            referencedRelation: "homeowner_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_opportunities_lender_org_id_fkey"
            columns: ["lender_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_opportunities_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      signal_feedback: {
        Row: {
          action: string
          created_at: string
          created_by: string
          disputed_facts: NonNullable<Json>
          evidence_version: string
          id: string
          note: string | null
          org_id: string
          portfolio_client_id: string
          signal_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          created_by: string
          disputed_facts?: NonNullable<Json>
          evidence_version: string
          id?: string
          note?: string | null
          org_id: string
          portfolio_client_id: string
          signal_type: string
        }
        Update: {
          action?: string
          created_at?: string
          created_by?: string
          disputed_facts?: NonNullable<Json>
          evidence_version?: string
          id?: string
          note?: string | null
          org_id?: string
          portfolio_client_id?: string
          signal_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "signal_feedback_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signal_feedback_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsored_agent_seats: {
        Row: {
          agent_org_id: string
          created_at: string
          created_by: string | null
          credits_granted: number
          ended_at: string | null
          grace_until: string | null
          id: string
          sponsor_org_id: string
          started_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          created_at?: string
          created_by?: string | null
          credits_granted?: number
          ended_at?: string | null
          grace_until?: string | null
          id?: string
          sponsor_org_id: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          agent_org_id?: string
          created_at?: string
          created_by?: string | null
          credits_granted?: number
          ended_at?: string | null
          grace_until?: string | null
          id?: string
          sponsor_org_id?: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsored_agent_seats_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsored_agent_seats_sponsor_org_id_fkey"
            columns: ["sponsor_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsored_profiles: {
        Row: {
          agent_org_id: string
          allocated_by: string | null
          created_at: string
          ended_at: string | null
          grace_until: string | null
          homeowner_id: string | null
          id: string
          portfolio_client_id: string
          sponsor_org_id: string
          started_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_org_id: string
          allocated_by?: string | null
          created_at?: string
          ended_at?: string | null
          grace_until?: string | null
          homeowner_id?: string | null
          id?: string
          portfolio_client_id: string
          sponsor_org_id: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          agent_org_id?: string
          allocated_by?: string | null
          created_at?: string
          ended_at?: string | null
          grace_until?: string | null
          homeowner_id?: string | null
          id?: string
          portfolio_client_id?: string
          sponsor_org_id?: string
          started_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsored_profiles_agent_org_id_fkey"
            columns: ["agent_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsored_profiles_portfolio_client_id_fkey"
            columns: ["portfolio_client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sponsored_profiles_sponsor_org_id_fkey"
            columns: ["sponsor_org_id"]
            isOneToOne: false
            referencedRelation: "lender_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_webhook_events: {
        Row: {
          event_created: string | null
          event_id: string
          event_type: string
          livemode: boolean
          object_id: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_created?: string | null
          event_id: string
          event_type: string
          livemode: boolean
          object_id?: string | null
          received_at?: string
        }
        Update: {
          event_created?: string | null
          event_id?: string
          event_type?: string
          livemode?: boolean
          object_id?: string | null
          received_at?: string
        }
        Relationships: []
      }
      upload_reverse_properties: {
        Row: {
          client_id: string | null
          confirmed_at: string | null
          id: string
          payload: NonNullable<Json>
          person_index: number
          property_key: string
          search_id: string
          staged_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          confirmed_at?: string | null
          id?: string
          payload: NonNullable<Json>
          person_index: number
          property_key: string
          search_id: string
          staged_id?: string | null
          status?: string
        }
        Update: {
          client_id?: string | null
          confirmed_at?: string | null
          id?: string
          payload?: NonNullable<Json>
          person_index?: number
          property_key?: string
          search_id?: string
          staged_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "upload_reverse_properties_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_reverse_properties_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "upload_reverse_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_reverse_properties_staged_id_fkey"
            columns: ["staged_id"]
            isOneToOne: false
            referencedRelation: "upload_staged_rows"
            referencedColumns: ["id"]
          },
        ]
      }
      upload_reverse_searches: {
        Row: {
          batch_id: string
          billing_basis: string
          book_id: string
          created_at: string
          dispatched_at: string | null
          error_message: string | null
          estimated_cost_cents: number | null
          id: string
          input_email: string | null
          input_name: string | null
          input_phone: string | null
          owner_filter: string
          persons: NonNullable<Json>
          provider_request_id: string | null
          requested_by: string
          rerun_of: string | null
          reserved_cents: number
          staged_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          billing_basis?: string
          book_id: string
          created_at?: string
          dispatched_at?: string | null
          error_message?: string | null
          estimated_cost_cents?: number | null
          id?: string
          input_email?: string | null
          input_name?: string | null
          input_phone?: string | null
          owner_filter?: string
          persons?: NonNullable<Json>
          provider_request_id?: string | null
          requested_by: string
          rerun_of?: string | null
          reserved_cents?: number
          staged_id: string
          status?: string
        }
        Update: {
          batch_id?: string
          billing_basis?: string
          book_id?: string
          created_at?: string
          dispatched_at?: string | null
          error_message?: string | null
          estimated_cost_cents?: number | null
          id?: string
          input_email?: string | null
          input_name?: string | null
          input_phone?: string | null
          owner_filter?: string
          persons?: NonNullable<Json>
          provider_request_id?: string | null
          requested_by?: string
          rerun_of?: string | null
          reserved_cents?: number
          staged_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "upload_reverse_searches_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "contact_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_reverse_searches_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_reverse_searches_rerun_of_fkey"
            columns: ["rerun_of"]
            isOneToOne: true
            referencedRelation: "upload_reverse_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_reverse_searches_staged_id_fkey"
            columns: ["staged_id"]
            isOneToOne: false
            referencedRelation: "upload_staged_rows"
            referencedColumns: ["id"]
          },
        ]
      }
      upload_staged_rows: {
        Row: {
          batch_id: string
          book_id: string
          cached: boolean
          client_id: string | null
          created_at: string
          id: string
          identity_key: string | null
          outcome: string
          payload: NonNullable<Json>
          promoted_at: string | null
          row_number: number
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          book_id: string
          cached?: boolean
          client_id?: string | null
          created_at?: string
          id?: string
          identity_key?: string | null
          outcome: string
          payload?: NonNullable<Json>
          promoted_at?: string | null
          row_number: number
        }
        Update: {
          batch_id?: string
          book_id?: string
          cached?: boolean
          client_id?: string | null
          created_at?: string
          id?: string
          identity_key?: string | null
          outcome?: string
          payload?: NonNullable<Json>
          promoted_at?: string | null
          row_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "upload_staged_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "contact_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_staged_rows_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "upload_staged_rows_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "lender_portfolio_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      homeowner_request_routes: {
        Row: {
          company: string | null
          contact_name: string | null
          homeowner_id: string | null
          org_id: string | null
          org_type: string | null
          professional: string | null
          recipient_id: string | null
          source_id: string | null
          source_kind: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      pros_directory: {
        Row: {
          accepting_leads: boolean | null
          active: boolean | null
          business_name: string | null
          category: string | null
          created_at: string | null
          id: string | null
          is_founding_partner: boolean | null
          plan: string | null
          rating: number | null
          reviews_count: number | null
          service_area: string | null
        }
        ComputedFields: never
        Insert: {
          accepting_leads?: boolean | null
          active?: boolean | null
          business_name?: string | null
          category?: string | null
          created_at?: string | null
          id?: string | null
          is_founding_partner?: boolean | null
          plan?: string | null
          rating?: number | null
          reviews_count?: number | null
          service_area?: string | null
        }
        Update: {
          accepting_leads?: boolean | null
          active?: boolean | null
          business_name?: string | null
          category?: string | null
          created_at?: string | null
          id?: string | null
          is_founding_partner?: boolean | null
          plan?: string | null
          rating?: number | null
          reviews_count?: number | null
          service_area?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_lender_team_invite: {
        Args: { _token_hash: string }
        Returns: string
      }
      agent_credit_summary: {
        Args: { _org_id: string }
        Returns: {
          earned: number
          granted: number
          purchased: number
          remaining: number
          spent: number
        }[]
      }
      agent_documents_allowed: {
        Args: { _actor: string; _homeowner: string; _org_id: string }
        Returns: boolean
      }
      agent_home_system_allowed: {
        Args: { _actor: string; _homeowner: string; _org_id: string }
        Returns: boolean
      }
      apply_lender_seat_allowance: {
        Args: { _org_id: string }
        Returns: number
      }
      approve_upload_spend: {
        Args: {
          p_actor: string
          p_batch: string
          p_max_cost_cents: number
          p_max_lookups: number
          p_note?: string
        }
        Returns: Json
      }
      assign_homeowners_to_member: {
        Args: {
          p_client_ids: string[]
          p_source: string
          p_target_user: string
        }
        Returns: Json
      }
      assign_invitation_package_order_office: {
        Args: { _firm_id: string; _order_id: string }
        Returns: undefined
      }
      award_agent_credit: {
        Args: {
          _client_id: string
          _delta: number
          _event_key: string
          _org_id: string
          _reason: string
        }
        Returns: undefined
      }
      begin_enrichment_dispatch: {
        Args: { p_id: string; p_token: string }
        Returns: Json
      }
      book_contact_only_rows: {
        Args: { p_book: string }
        Returns: {
          batch_id: string
          can_edit: boolean
          contact_email: string
          contact_name: string
          contact_phone: string
          created_at: string
          edited: boolean
          search_count: number
          staged_id: string
        }[]
      }
      business_funnel: {
        Args: { _org_id: string; _since?: string }
        Returns: {
          applications: number
          appointments: number
          closed: number
          closed_value_cents: number
          contacted: number
          conversations: number
          engaged: number
          homeowners: number
          opportunities: number
        }[]
      }
      cancel_lender_team_invite: {
        Args: { _invite_id: string }
        Returns: undefined
      }
      claim_enrichment_jobs: {
        Args: { p_limit?: number }
        Returns: {
          address_normalized: string | null
          address_verified_at: string | null
          attempts: number
          claim_token: string | null
          completed_at: string | null
          created_at: string
          id: string
          last_error: string | null
          last_result: string | null
          lease_expires_at: string | null
          next_attempt_at: string
          portfolio_client_id: string
          portfolio_id: string
          priority: number
          requested_classes: string[]
          started_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "property_enrichment_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      compute_lifecycle_stage: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["lifecycle_stage"]
      }
      confirm_upload_reverse_property: {
        Args: { p_actor: string; p_property: string }
        Returns: Json
      }
      create_lender_team_invite: {
        Args: {
          _email: string
          _org_id: string
          _role: string
          _token_hash: string
        }
        Returns: string
      }
      delete_home_system_entry: {
        Args: { p_expected_version: number; p_log_id: string }
        Returns: Json
      }
      dismiss_upload_reverse_property: {
        Args: { p_actor: string; p_property: string }
        Returns: Json
      }
      enqueue_ghl_sync: {
        Args: { _entity_id: string; _entity_type: string; _op?: string }
        Returns: undefined
      }
      enrichment_job_grant: { Args: { p_job: string }; Returns: string }
      finalize_invitation_package_order: {
        Args: {
          _amount_cents: number
          _currency: string
          _paid_at: string
          _payment_intent: string
          _session_id: string
        }
        Returns: string
      }
      get_home_systems_for_agent: {
        Args: { p_client_id: string; p_org_id: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_household_batch: {
        Args: {
          p_actor: string
          p_book: string
          p_existing_keys: Json
          p_file_sha256: string
          p_new_capacity: number
          p_rows: Json
        }
        Returns: Json
      }
      inquiry_profile_slot_available: {
        Args: { p_org: string }
        Returns: boolean
      }
      invitation_campaign_summary: {
        Args: { _campaign_id: string; _firm_id?: string }
        Returns: Json
      }
      invitation_office_totals: { Args: { _user_id: string }; Returns: Json }
      is_lender_manager: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      is_lender_member: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      is_request_assigned_pro: {
        Args: { _request_id: string; _user_id: string }
        Returns: boolean
      }
      lender_book_visible: {
        Args: { _assigned: string; _org_id: string; _user_id: string }
        Returns: boolean
      }
      lender_is_team_manager: {
        Args: { _org_id: string; _user_id: string }
        Returns: boolean
      }
      lender_seat_limit: { Args: { _org_id: string }; Returns: number }
      lender_seat_usage: {
        Args: { _org_id: string }
        Returns: {
          active_members: number
          pending_invites: number
          seat_limit: number
          team_enabled: boolean
        }[]
      }
      lender_team_enabled: { Args: { _org_id: string }; Returns: boolean }
      list_home_system_access_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          connected: boolean
          documents: boolean
          enabled: boolean
          granted_at: string
          member_count: number
          org_id: string
          org_name: string
        }[]
      }
      org_active_profile_count: { Args: { _org_id: string }; Returns: number }
      org_profile_capacity: { Args: { _org_id: string }; Returns: number }
      persist_enrichment_cache: {
        Args: { p_id: string; p_patch: Json; p_table: string; p_token: string }
        Returns: boolean
      }
      portfolio_engagement: {
        Args: { _portfolio_id: string }
        Returns: {
          distinct_types_14d: number
          equity_checks_30d: number
          last_activity_at: string
          portfolio_client_id: string
          selling_form_at: string
          selling_form_timeframe: string
          sessions_7d: number
          value_checks_14d: number
          value_checks_30d: number
          value_request_at: string
        }[]
      }
      reactivate_lender_member: {
        Args: { _org_id: string; _user_id: string }
        Returns: undefined
      }
      reconcile_enrichment_dispatch: {
        Args: {
          p_action: string
          p_actor: string
          p_dispatch: string
          p_evidence: string
        }
        Returns: boolean
      }
      record_enrichment_response: {
        Args: { p_dispatch: string; p_response: Json; p_token: string }
        Returns: boolean
      }
      record_homeowner_lending_inquiry: {
        Args: {
          p_channel: string
          p_designation: string
          p_email: string
          p_financial: Json
          p_homeowner: string
          p_include_financial: boolean
          p_language: string
          p_phone: string
          p_version: string
        }
        Returns: Json
      }
      record_post_call_save: {
        Args: {
          p_client_id: string
          p_edited_fields: Json
          p_follow_up_date: string
          p_follow_up_reason: string
          p_key_facts: Json
          p_language: string
          p_next_step: string
          p_next_step_due_at: string
          p_note: string
          p_opportunity_id: string
          p_org_id: string
          p_source: string
          p_stage: string
          p_suggested_opener: string
          p_summary: string
          p_timeframe_text: string
          p_transcript: string
        }
        Returns: string
      }
      redeem_agent_promotion: {
        Args: { _org_id: string; _phone_hash: string; _user_id: string }
        Returns: string
      }
      release_intake_hold: {
        Args: { p_actor: string; p_batch: string }
        Returns: number
      }
      remove_lender_member: {
        Args: { _org_id: string; _user_id: string }
        Returns: undefined
      }
      renew_enrichment_claim: {
        Args: { p_id: string; p_token: string }
        Returns: boolean
      }
      resend_lender_team_invite: {
        Args: { _invite_id: string; _token_hash: string }
        Returns: undefined
      }
      reserve_invitation_households: {
        Args: {
          _campaign_id: string
          _rows: Json
          _source_org_id: string
          _source_type: string
        }
        Returns: Json
      }
      reserve_upload_reverse: {
        Args: {
          p_actor: string
          p_batch: string
          p_items: Json
          p_max_cost_cents: number
          p_max_lookups: number
          p_month_cap: number
        }
        Returns: Json
      }
      reserve_upload_reverse_rerun: {
        Args: {
          p_actor: string
          p_max_cost_cents: number
          p_month_cap: number
          p_search: string
        }
        Returns: string
      }
      reverse_name_evidence: {
        Args: { p_contact: string; p_person: string }
        Returns: string
      }
      save_home_system: {
        Args: {
          p_action: string
          p_brand: string
          p_component_key: string
          p_expected_version: number
          p_homeowner: string
          p_installed_year: number
          p_model: string
          p_notes: string
          p_org_id: string
          p_provider: string
          p_serviced_on: string
          p_warranty_years: number
        }
        Returns: Json
      }
      save_homeowner_financial_fact: {
        Args: {
          _boolean?: boolean
          _field: string
          _numeric?: number
          _remove?: boolean
        }
        Returns: undefined
      }
      set_agent_plan_capacity: {
        Args: { _org_id: string; _ref: string; _target: number }
        Returns: number
      }
      set_help_manage_home: {
        Args: { p_enabled: boolean; p_org_id: string }
        Returns: Json
      }
      set_home_system_access: {
        Args: { p_enabled: boolean; p_org_id: string }
        Returns: Json
      }
      set_lender_retained_members: {
        Args: { _org_id: string; _user_ids: string[] }
        Returns: undefined
      }
      stage_mixed_upload: {
        Args: {
          p_actor: string
          p_book: string
          p_file_sha256: string
          p_flow: string
          p_rows: Json
        }
        Returns: Json
      }
      update_staged_contact: {
        Args: {
          p_actor: string
          p_email: string
          p_name: string
          p_phone: string
          p_staged: string
        }
        Returns: Json
      }
      write_enrichment_claim: {
        Args: {
          p_client_patch?: Json
          p_id: string
          p_patch: Json
          p_token: string
        }
        Returns: {
          id: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "homeowner" | "pro" | "lender"
      lifecycle_stage:
        | "new_signup"
        | "onboarding"
        | "active_homeowner"
        | "needs_reengagement"
        | "premium_member"
        | "inactive"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "homeowner", "pro", "lender"],
      lifecycle_stage: [
        "new_signup",
        "onboarding",
        "active_homeowner",
        "needs_reengagement",
        "premium_member",
        "inactive",
      ],
    },
  },
} as const

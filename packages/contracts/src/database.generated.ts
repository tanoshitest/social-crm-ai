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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activities: {
        Row: {
          assigned_to: string | null
          case_id: string
          completed_at: string | null
          created_at: string
          due_at: string
          id: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          assigned_to?: string | null
          case_id: string
          completed_at?: string | null
          created_at?: string
          due_at: string
          id?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          assigned_to?: string | null
          case_id?: string
          completed_at?: string | null
          created_at?: string
          due_at?: string
          id?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_workspace_id_assigned_to_fkey"
            columns: ["workspace_id", "assigned_to"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["workspace_id", "user_id"]
          },
          {
            foreignKeyName: "activities_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: false
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "activities_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_invitations: {
        Row: {
          created_at: string
          created_by: string
          delivery: string
          email: string
          error_code: string | null
          id: string
          request_key: string
          role: string
          status: string
          target_user_id: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          delivery: string
          email: string
          error_code?: string | null
          id?: string
          request_key: string
          role: string
          status?: string
          target_user_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          delivery?: string
          email?: string
          error_code?: string | null
          id?: string
          request_key?: string
          role?: string
          status?: string
          target_user_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_invitations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          bot_account_id: string
          created_at: string
          created_by: string
          digest: string
          expires_at: string
          id: string
          last_used_at: string | null
          prefix: string
          revoked_at: string | null
          scopes: string[]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          bot_account_id: string
          created_at?: string
          created_by: string
          digest: string
          expires_at: string
          id?: string
          last_used_at?: string | null
          prefix: string
          revoked_at?: string | null
          scopes: string[]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          bot_account_id?: string
          created_at?: string
          created_by?: string
          digest?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          prefix?: string
          revoked_at?: string | null
          scopes?: string[]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_workspace_id_bot_account_id_fkey"
            columns: ["workspace_id", "bot_account_id"]
            isOneToOne: false
            referencedRelation: "bot_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "api_keys_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          case_id: string
          contact_id: string
          created_at: string
          id: string
          updated_at: string
          vacancy_id: string
          workspace_id: string
        }
        Insert: {
          case_id: string
          contact_id: string
          created_at?: string
          id?: string
          updated_at?: string
          vacancy_id: string
          workspace_id: string
        }
        Update: {
          case_id?: string
          contact_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          vacancy_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_workspace_id_case_id_contact_id_fkey"
            columns: ["workspace_id", "case_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id", "contact_id"]
          },
          {
            foreignKeyName: "applications_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_workspace_id_vacancy_id_fkey"
            columns: ["workspace_id", "vacancy_id"]
            isOneToOne: false
            referencedRelation: "vacancies"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      approvals: {
        Row: {
          action: string
          checksum: string
          content_item_id: string
          content_version: number
          created_at: string
          expires_at: string
          id: string
          reviewer_id: string
          status: string
          target: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          action: string
          checksum: string
          content_item_id: string
          content_version: number
          created_at?: string
          expires_at: string
          id?: string
          reviewer_id: string
          status: string
          target: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          action?: string
          checksum?: string
          content_item_id?: string
          content_version?: number
          created_at?: string
          expires_at?: string
          id?: string
          reviewer_id?: string
          status?: string
          target?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_workspace_id_content_item_id_content_version_fkey"
            columns: ["workspace_id", "content_item_id", "content_version"]
            isOneToOne: false
            referencedRelation: "content_versions"
            referencedColumns: ["workspace_id", "content_item_id", "version"]
          },
          {
            foreignKeyName: "approvals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          actor_id: string
          actor_type: string
          created_at: string
          id: string
          object_id: string | null
          outcome: string
          request_id: string | null
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          action: string
          actor_id: string
          actor_type: string
          created_at?: string
          id?: string
          object_id?: string | null
          outcome?: string
          request_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          actor_type?: string
          created_at?: string
          id?: string
          object_id?: string | null
          outcome?: string
          request_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      bot_accounts: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_profiles: {
        Row: {
          approved_facts: Json
          audience: string
          avoid: Json
          created_at: string
          id: string
          name: string
          updated_at: string
          version: number
          voice: string
          workspace_id: string
        }
        Insert: {
          approved_facts?: Json
          audience?: string
          avoid?: Json
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          version?: number
          voice?: string
          workspace_id: string
        }
        Update: {
          approved_facts?: Json
          audience?: string
          avoid?: Json
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          version?: number
          voice?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_profiles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      briefs: {
        Row: {
          brand_profile_id: string
          created_at: string
          goal: string
          id: string
          source_ids: string[]
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          brand_profile_id: string
          created_at?: string
          goal: string
          id?: string
          source_ids: string[]
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          brand_profile_id?: string
          created_at?: string
          goal?: string
          id?: string
          source_ids?: string[]
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "briefs_workspace_id_brand_profile_id_fkey"
            columns: ["workspace_id", "brand_profile_id"]
            isOneToOne: false
            referencedRelation: "brand_profiles"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "briefs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_reservations: {
        Row: {
          actor_id: string
          actual_units: number | null
          created_at: string
          id: string
          job_id: string | null
          state: string
          units: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          actual_units?: number | null
          created_at?: string
          id?: string
          job_id?: string | null
          state?: string
          units: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          actual_units?: number | null
          created_at?: string
          id?: string
          job_id?: string | null
          state?: string
          units?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_reservations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_reservations_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      channel_connections: {
        Row: {
          config: Json
          created_at: string
          error_code: string | null
          id: string
          kind: string
          label: string
          masked_key: string
          next_sheet_row: number
          owner_user_id: string
          status: string
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          config: Json
          created_at?: string
          error_code?: string | null
          id: string
          kind: string
          label: string
          masked_key: string
          next_sheet_row?: number
          owner_user_id: string
          status?: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          config?: Json
          created_at?: string
          error_code?: string | null
          id?: string
          kind?: string
          label?: string
          masked_key?: string
          next_sheet_row?: number
          owner_user_id?: string
          status?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "channel_connections_workspace_id_owner_user_id_fkey"
            columns: ["workspace_id", "owner_user_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      cohorts: {
        Row: {
          course_id: string
          created_at: string
          id: string
          name: string
          starts_at: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          name: string
          starts_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          name?: string
          starts_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cohorts_workspace_id_course_id_fkey"
            columns: ["workspace_id", "course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "cohorts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      connection_grants: {
        Row: {
          capabilities: string[]
          connection_id: string
          created_at: string
          expires_at: string | null
          grantee_id: string
          grantee_type: string
          id: string
          revoked_at: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          capabilities?: string[]
          connection_id: string
          created_at?: string
          expires_at?: string | null
          grantee_id: string
          grantee_type: string
          id?: string
          revoked_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          capabilities?: string[]
          connection_id?: string
          created_at?: string
          expires_at?: string | null
          grantee_id?: string
          grantee_type?: string
          id?: string
          revoked_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connection_grants_workspace_id_connection_id_fkey"
            columns: ["workspace_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "connection_grants_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_methods: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          kind: string
          updated_at: string
          value: string
          workspace_id: string
        }
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          kind: string
          updated_at?: string
          value: string
          workspace_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          kind?: string
          updated_at?: string
          value?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_methods_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "contact_methods_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          created_at: string
          deleted_at: string | null
          email: string | null
          id: string
          name: string
          organization_id: string | null
          phone: string | null
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name: string
          organization_id?: string | null
          phone?: string | null
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          email?: string | null
          id?: string
          name?: string
          organization_id?: string | null
          phone?: string | null
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_workspace_id_organization_id_fkey"
            columns: ["workspace_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      content_items: {
        Row: {
          brand_profile_id: string | null
          created_at: string
          created_by: string
          current_version: number
          id: string
          status: string
          title: string
          updated_at: string
          variant_group_id: string | null
          workspace_id: string
        }
        Insert: {
          brand_profile_id?: string | null
          created_at?: string
          created_by: string
          current_version?: number
          id?: string
          status?: string
          title: string
          updated_at?: string
          variant_group_id?: string | null
          workspace_id: string
        }
        Update: {
          brand_profile_id?: string | null
          created_at?: string
          created_by?: string
          current_version?: number
          id?: string
          status?: string
          title?: string
          updated_at?: string
          variant_group_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_items_workspace_id_brand_profile_id_fkey"
            columns: ["workspace_id", "brand_profile_id"]
            isOneToOne: false
            referencedRelation: "brand_profiles"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "content_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      content_measurements: {
        Row: {
          content_item_id: string
          created_at: string
          engagement: number | null
          id: string
          observed_at: string
          provenance: string
          raw_metrics: Json
          reach: number | null
          source_url: string
          updated_at: string
          window_hours: number
          workspace_id: string
        }
        Insert: {
          content_item_id: string
          created_at?: string
          engagement?: number | null
          id?: string
          observed_at: string
          provenance?: string
          raw_metrics?: Json
          reach?: number | null
          source_url: string
          updated_at?: string
          window_hours: number
          workspace_id: string
        }
        Update: {
          content_item_id?: string
          created_at?: string
          engagement?: number | null
          id?: string
          observed_at?: string
          provenance?: string
          raw_metrics?: Json
          reach?: number | null
          source_url?: string
          updated_at?: string
          window_hours?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_measurements_workspace_id_content_item_id_fkey"
            columns: ["workspace_id", "content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "content_measurements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      content_versions: {
        Row: {
          body: string
          checksum: string
          content_item_id: string
          created_at: string
          created_by: string
          id: string
          model: string | null
          prompt_version: string | null
          source_ids: string[]
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          body: string
          checksum: string
          content_item_id: string
          created_at?: string
          created_by: string
          id?: string
          model?: string | null
          prompt_version?: string | null
          source_ids?: string[]
          updated_at?: string
          version: number
          workspace_id: string
        }
        Update: {
          body?: string
          checksum?: string
          content_item_id?: string
          created_at?: string
          created_by?: string
          id?: string
          model?: string | null
          prompt_version?: string | null
          source_ids?: string[]
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_versions_workspace_id_content_item_id_fkey"
            columns: ["workspace_id", "content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "content_versions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_cases: {
        Row: {
          case_type: string
          closed_at: string | null
          contact_id: string | null
          created_at: string
          custom_fields: Json
          deleted_at: string | null
          id: string
          outcome: string | null
          owner_id: string | null
          pipeline_id: string
          reason: string | null
          stage_id: string
          tags: string[]
          title: string
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          case_type: string
          closed_at?: string | null
          contact_id?: string | null
          created_at?: string
          custom_fields?: Json
          deleted_at?: string | null
          id?: string
          outcome?: string | null
          owner_id?: string | null
          pipeline_id: string
          reason?: string | null
          stage_id: string
          tags?: string[]
          title: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          case_type?: string
          closed_at?: string | null
          contact_id?: string | null
          created_at?: string
          custom_fields?: Json
          deleted_at?: string | null
          id?: string
          outcome?: string | null
          owner_id?: string | null
          pipeline_id?: string
          reason?: string | null
          stage_id?: string
          tags?: string[]
          title?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_cases_workspace_id_contact_id_fkey"
            columns: ["workspace_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "crm_cases_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_cases_workspace_id_owner_id_fkey"
            columns: ["workspace_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["workspace_id", "user_id"]
          },
          {
            foreignKeyName: "crm_cases_workspace_id_pipeline_id_case_type_fkey"
            columns: ["workspace_id", "pipeline_id", "case_type"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["workspace_id", "id", "case_type"]
          },
          {
            foreignKeyName: "crm_cases_workspace_id_pipeline_id_stage_id_fkey"
            columns: ["workspace_id", "pipeline_id", "stage_id"]
            isOneToOne: false
            referencedRelation: "stages"
            referencedColumns: ["workspace_id", "pipeline_id", "id"]
          },
        ]
      }
      enrollment_details: {
        Row: {
          case_id: string
          cohort_id: string | null
          course_id: string
          created_at: string
          id: string
          learner_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          case_id: string
          cohort_id?: string | null
          course_id: string
          created_at?: string
          id?: string
          learner_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          case_id?: string
          cohort_id?: string | null
          course_id?: string
          created_at?: string
          id?: string
          learner_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollment_details_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: true
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "enrollment_details_workspace_id_course_id_cohort_id_fkey"
            columns: ["workspace_id", "course_id", "cohort_id"]
            isOneToOne: false
            referencedRelation: "cohorts"
            referencedColumns: ["workspace_id", "course_id", "id"]
          },
          {
            foreignKeyName: "enrollment_details_workspace_id_course_id_fkey"
            columns: ["workspace_id", "course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "enrollment_details_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_details_workspace_id_learner_id_fkey"
            columns: ["workspace_id", "learner_id"]
            isOneToOne: false
            referencedRelation: "learners"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      files: {
        Row: {
          case_id: string | null
          created_at: string
          created_by: string
          id: string
          mime_type: string
          name: string
          object_key: string
          size: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          case_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          mime_type: string
          name: string
          object_key: string
          size: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          case_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          mime_type?: string
          name?: string
          object_key?: string
          size?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "files_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: false
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "files_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      idempotency_records: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          key: string
          request_hash: string
          response: Json | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          key: string
          request_hash: string
          response?: Json | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          key?: string
          request_hash?: string
          response?: Json | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "idempotency_records_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      industry_packs: {
        Row: {
          definition: Json
          pack_key: string
          pack_version: number
        }
        Insert: {
          definition: Json
          pack_key: string
          pack_version: number
        }
        Update: {
          definition?: Json
          pack_key?: string
          pack_version?: number
        }
        Relationships: []
      }
      ingestion_runs: {
        Row: {
          connection_id: string | null
          created_at: string
          duplicates: number
          error_code: string | null
          id: string
          received: number
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          connection_id?: string | null
          created_at?: string
          duplicates?: number
          error_code?: string | null
          id?: string
          received?: number
          status: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          connection_id?: string | null
          created_at?: string
          duplicates?: number
          error_code?: string | null
          id?: string
          received?: number
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingestion_runs_workspace_id_connection_id_fkey"
            columns: ["workspace_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "source_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "ingestion_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      job_steps: {
        Row: {
          attempt: number
          created_at: string
          duration_ms: number | null
          error_code: string | null
          id: string
          job_id: string
          status: string
          step_key: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          attempt: number
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          id?: string
          job_id: string
          status: string
          step_key: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempt?: number
          created_at?: string
          duration_ms?: number | null
          error_code?: string | null
          id?: string
          job_id?: string
          status?: string
          step_key?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_steps_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_steps_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      jobs: {
        Row: {
          actor_id: string
          actor_type: string
          assigned_bot_id: string | null
          attempt: number
          connection_id: string | null
          created_at: string
          error_code: string | null
          external_id: string | null
          finished_at: string | null
          id: string
          input: Json
          key_id: string | null
          lease_token: string | null
          lease_until: string | null
          max_attempts: number
          next_attempt_at: string
          provider_started_at: string | null
          reservation_id: string | null
          result: Json | null
          schema_version: number
          started_at: string | null
          status: string
          type: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          actor_type: string
          assigned_bot_id?: string | null
          attempt?: number
          connection_id?: string | null
          created_at?: string
          error_code?: string | null
          external_id?: string | null
          finished_at?: string | null
          id?: string
          input: Json
          key_id?: string | null
          lease_token?: string | null
          lease_until?: string | null
          max_attempts?: number
          next_attempt_at?: string
          provider_started_at?: string | null
          reservation_id?: string | null
          result?: Json | null
          schema_version?: number
          started_at?: string | null
          status?: string
          type: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          actor_type?: string
          assigned_bot_id?: string | null
          attempt?: number
          connection_id?: string | null
          created_at?: string
          error_code?: string | null
          external_id?: string | null
          finished_at?: string | null
          id?: string
          input?: Json
          key_id?: string | null
          lease_token?: string | null
          lease_until?: string | null
          max_attempts?: number
          next_attempt_at?: string
          provider_started_at?: string | null
          reservation_id?: string | null
          result?: Json | null
          schema_version?: number
          started_at?: string | null
          status?: string
          type?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_workspace_id_connection_id_fkey"
            columns: ["workspace_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "jobs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_workspace_id_key_id_fkey"
            columns: ["workspace_id", "key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "jobs_workspace_id_reservation_id_fkey"
            columns: ["workspace_id", "reservation_id"]
            isOneToOne: false
            referencedRelation: "budget_reservations"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      learners: {
        Row: {
          created_at: string
          guardian_contact_id: string
          id: string
          name: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          guardian_contact_id: string
          id?: string
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          guardian_contact_id?: string
          id?: string
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learners_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learners_workspace_id_guardian_contact_id_fkey"
            columns: ["workspace_id", "guardian_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      marketing_approvals: {
        Row: {
          checksum: string
          created_at: string
          expires_at: string
          id: string
          phase: string
          plan_id: string
          plan_version: number
          reviewer_id: string
          target: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          checksum: string
          created_at?: string
          expires_at?: string
          id?: string
          phase: string
          plan_id: string
          plan_version: number
          reviewer_id: string
          target: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          checksum?: string
          created_at?: string
          expires_at?: string
          id?: string
          phase?: string
          plan_id?: string
          plan_version?: number
          reviewer_id?: string
          target?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_approvals_workspace_id_plan_id_fkey"
            columns: ["workspace_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "marketing_plans"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      marketing_plans: {
        Row: {
          actor_id: string
          brand_profile_id: string
          content_item_id: string | null
          created_at: string
          goal: string
          id: string
          provider_connection_id: string
          quality: Json | null
          remote_id: string | null
          remote_url: string | null
          source_ids: string[]
          status: string
          target_connection_id: string | null
          title: string
          topic: Json | null
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          actor_id: string
          brand_profile_id: string
          content_item_id?: string | null
          created_at?: string
          goal: string
          id?: string
          provider_connection_id: string
          quality?: Json | null
          remote_id?: string | null
          remote_url?: string | null
          source_ids: string[]
          status?: string
          target_connection_id?: string | null
          title: string
          topic?: Json | null
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          actor_id?: string
          brand_profile_id?: string
          content_item_id?: string | null
          created_at?: string
          goal?: string
          id?: string
          provider_connection_id?: string
          quality?: Json | null
          remote_id?: string | null
          remote_url?: string | null
          source_ids?: string[]
          status?: string
          target_connection_id?: string | null
          title?: string
          topic?: Json | null
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_plans_workspace_id_actor_id_fkey"
            columns: ["workspace_id", "actor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["workspace_id", "user_id"]
          },
          {
            foreignKeyName: "marketing_plans_workspace_id_brand_profile_id_fkey"
            columns: ["workspace_id", "brand_profile_id"]
            isOneToOne: false
            referencedRelation: "brand_profiles"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "marketing_plans_workspace_id_content_item_id_fkey"
            columns: ["workspace_id", "content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "marketing_plans_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_plans_workspace_id_provider_connection_id_fkey"
            columns: ["workspace_id", "provider_connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "marketing_plans_workspace_id_target_connection_id_fkey"
            columns: ["workspace_id", "target_connection_id"]
            isOneToOne: false
            referencedRelation: "channel_connections"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      marketing_reconciliations: {
        Row: {
          actor_id: string
          actual_units: number
          created_at: string
          id: string
          job_id: string
          note: string
          remote_id: string | null
          resolution: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          actual_units: number
          created_at?: string
          id?: string
          job_id: string
          note: string
          remote_id?: string | null
          resolution: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          actual_units?: number
          created_at?: string
          id?: string
          job_id?: string
          note?: string
          remote_id?: string | null
          resolution?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_reconciliations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_reconciliations_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      marketing_schedules: {
        Row: {
          actor_id: string
          config: Json
          created_at: string
          daily_at: string | null
          enabled: boolean
          error_code: string | null
          id: string
          interval_minutes: number
          last_run_at: string | null
          lease_token: string | null
          lease_until: string | null
          name: string
          next_run_at: string
          template: string
          timezone: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          config: Json
          created_at?: string
          daily_at?: string | null
          enabled?: boolean
          error_code?: string | null
          id?: string
          interval_minutes: number
          last_run_at?: string | null
          lease_token?: string | null
          lease_until?: string | null
          name: string
          next_run_at: string
          template: string
          timezone: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          config?: Json
          created_at?: string
          daily_at?: string | null
          enabled?: boolean
          error_code?: string | null
          id?: string
          interval_minutes?: number
          last_run_at?: string | null
          lease_token?: string | null
          lease_until?: string | null
          name?: string
          next_run_at?: string
          template?: string
          timezone?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_schedules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          approved: boolean
          checksum: string
          created_at: string
          created_by: string
          id: string
          job_id: string | null
          kind: string
          mime_type: string
          name: string
          object_key: string
          plan_id: string | null
          reviewed_by: string | null
          size: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          approved?: boolean
          checksum: string
          created_at?: string
          created_by: string
          id: string
          job_id?: string | null
          kind: string
          mime_type: string
          name: string
          object_key: string
          plan_id?: string | null
          reviewed_by?: string | null
          size: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          approved?: boolean
          checksum?: string
          created_at?: string
          created_by?: string
          id?: string
          job_id?: string | null
          kind?: string
          mime_type?: string
          name?: string
          object_key?: string
          plan_id?: string | null
          reviewed_by?: string | null
          size?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_assets_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "media_assets_workspace_id_plan_id_fkey"
            columns: ["workspace_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "marketing_plans"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      memberships: {
        Row: {
          created_at: string
          id: string
          role: string
          status: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: string
          status?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      metric_snapshots: {
        Row: {
          created_at: string
          engagement: number | null
          id: string
          observed_at: string
          raw_metrics: Json
          reach: number | null
          source_item_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          engagement?: number | null
          id?: string
          observed_at: string
          raw_metrics?: Json
          reach?: number | null
          source_item_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          engagement?: number | null
          id?: string
          observed_at?: string
          raw_metrics?: Json
          reach?: number | null
          source_item_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "metric_snapshots_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metric_snapshots_workspace_id_source_item_id_fkey"
            columns: ["workspace_id", "source_item_id"]
            isOneToOne: false
            referencedRelation: "source_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          case_id: string
          created_at: string
          created_by: string
          id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          body: string
          case_id: string
          created_at?: string
          created_by: string
          id?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          body?: string
          case_id?: string
          created_at?: string
          created_by?: string
          id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: false
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_grants: {
        Row: {
          bot_account_id: string | null
          client_id: string
          client_name: string
          created_at: string
          expires_at: string
          id: string
          key_id: string | null
          last_used_at: string | null
          resource: string
          revoked_at: string | null
          scopes: string[]
          status: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          bot_account_id?: string | null
          client_id: string
          client_name?: string
          created_at?: string
          expires_at?: string
          id?: string
          key_id?: string | null
          last_used_at?: string | null
          resource: string
          revoked_at?: string | null
          scopes: string[]
          status?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          bot_account_id?: string | null
          client_id?: string
          client_name?: string
          created_at?: string
          expires_at?: string
          id?: string
          key_id?: string | null
          last_used_at?: string | null
          resource?: string
          revoked_at?: string | null
          scopes?: string[]
          status?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oauth_grants_workspace_id_bot_account_id_fkey"
            columns: ["workspace_id", "bot_account_id"]
            isOneToOne: false
            referencedRelation: "bot_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "oauth_grants_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oauth_grants_workspace_id_key_id_fkey"
            columns: ["workspace_id", "key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      opportunity_details: {
        Row: {
          case_id: string
          created_at: string
          currency: string
          id: string
          product: string | null
          updated_at: string
          value: number | null
          workspace_id: string
        }
        Insert: {
          case_id: string
          created_at?: string
          currency?: string
          id?: string
          product?: string | null
          updated_at?: string
          value?: number | null
          workspace_id: string
        }
        Update: {
          case_id?: string
          created_at?: string
          currency?: string
          id?: string
          product?: string | null
          updated_at?: string
          value?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_details_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: true
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "opportunity_details_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      outbox_events: {
        Row: {
          created_at: string
          dispatched_at: string | null
          id: string
          job_id: string
          lease_token: string | null
          lease_until: string | null
          payload_version: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          dispatched_at?: string | null
          id?: string
          job_id: string
          lease_token?: string | null
          lease_until?: string | null
          payload_version?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          dispatched_at?: string | null
          id?: string
          job_id?: string
          lease_token?: string | null
          lease_until?: string | null
          payload_version?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outbox_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outbox_events_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      pipelines: {
        Row: {
          case_type: string
          created_at: string
          id: string
          name: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          case_type: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          case_type?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipelines_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      processing_policies: {
        Row: {
          bot_account_id: string
          brand_profile_id: string | null
          connection_id: string
          created_at: string
          enabled: boolean
          goal: string
          last_error_code: string | null
          owner_user_id: string
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          bot_account_id: string
          brand_profile_id?: string | null
          connection_id: string
          created_at?: string
          enabled?: boolean
          goal: string
          last_error_code?: string | null
          owner_user_id: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          bot_account_id?: string
          brand_profile_id?: string | null
          connection_id?: string
          created_at?: string
          enabled?: boolean
          goal?: string
          last_error_code?: string | null
          owner_user_id?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "processing_policies_workspace_id_bot_account_id_fkey"
            columns: ["workspace_id", "bot_account_id"]
            isOneToOne: true
            referencedRelation: "bot_accounts"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "processing_policies_workspace_id_brand_profile_id_fkey"
            columns: ["workspace_id", "brand_profile_id"]
            isOneToOne: false
            referencedRelation: "brand_profiles"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "processing_policies_workspace_id_connection_id_fkey"
            columns: ["workspace_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "processing_policies_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processing_policies_workspace_id_owner_user_id_fkey"
            columns: ["workspace_id", "owner_user_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      provider_connections: {
        Row: {
          created_at: string
          id: string
          label: string
          last_tested_at: string | null
          masked_key: string
          model: string
          owner_user_id: string
          provider: string
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id: string
          label: string
          last_tested_at?: string | null
          masked_key: string
          model: string
          owner_user_id: string
          provider: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          last_tested_at?: string | null
          masked_key?: string
          model?: string
          owner_user_id?: string
          provider?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      publication_records: {
        Row: {
          approval_id: string
          content_item_id: string
          created_at: string
          id: string
          remote_id: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          approval_id: string
          content_item_id: string
          created_at?: string
          id?: string
          remote_id?: string | null
          status: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          approval_id?: string
          content_item_id?: string
          created_at?: string
          id?: string
          remote_id?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publication_records_workspace_id_approval_id_fkey"
            columns: ["workspace_id", "approval_id"]
            isOneToOne: false
            referencedRelation: "approvals"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "publication_records_workspace_id_content_item_id_fkey"
            columns: ["workspace_id", "content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "publication_records_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      release_receipts: {
        Row: {
          environment: string
          run_id: string
          sha: string
          verified_at: string
        }
        Insert: {
          environment: string
          run_id: string
          sha: string
          verified_at?: string
        }
        Update: {
          environment?: string
          run_id?: string
          sha?: string
          verified_at?: string
        }
        Relationships: []
      }
      saved_views: {
        Row: {
          created_at: string
          filters: Json
          id: string
          name: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          filters: Json
          id?: string
          name: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          filters?: Json
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          interval_minutes: number
          last_run_at: string | null
          lease_until: string | null
          next_run_at: string
          timezone: string
          updated_at: string
          workflow_version_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          interval_minutes: number
          last_run_at?: string | null
          lease_until?: string | null
          next_run_at: string
          timezone: string
          updated_at?: string
          workflow_version_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          interval_minutes?: number
          last_run_at?: string | null
          lease_until?: string | null
          next_run_at?: string
          timezone?: string
          updated_at?: string
          workflow_version_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedules_workspace_id_workflow_version_id_fkey"
            columns: ["workspace_id", "workflow_version_id"]
            isOneToOne: false
            referencedRelation: "workflow_versions"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      signals: {
        Row: {
          case_id: string | null
          created_at: string
          id: string
          source_item_id: string
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          case_id?: string | null
          created_at?: string
          id?: string
          source_item_id: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          case_id?: string | null
          created_at?: string
          id?: string
          source_item_id?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signals_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: false
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "signals_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signals_workspace_id_source_item_id_fkey"
            columns: ["workspace_id", "source_item_id"]
            isOneToOne: true
            referencedRelation: "source_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      source_analyses: {
        Row: {
          actor_id: string
          actor_type: string
          brand_profile_id: string | null
          created_at: string
          id: string
          job_id: string
          model: string
          prompt_version: string
          result: Json
          source_ids: string[]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          actor_type: string
          brand_profile_id?: string | null
          created_at?: string
          id?: string
          job_id: string
          model: string
          prompt_version?: string
          result: Json
          source_ids: string[]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          actor_type?: string
          brand_profile_id?: string | null
          created_at?: string
          id?: string
          job_id?: string
          model?: string
          prompt_version?: string
          result?: Json
          source_ids?: string[]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_analyses_workspace_id_brand_profile_id_fkey"
            columns: ["workspace_id", "brand_profile_id"]
            isOneToOne: false
            referencedRelation: "brand_profiles"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "source_analyses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_analyses_workspace_id_job_id_fkey"
            columns: ["workspace_id", "job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      source_connections: {
        Row: {
          capabilities: string[]
          connector_key: string
          created_at: string
          cursor: Json | null
          external_namespace: string
          id: string
          last_sync_at: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          capabilities?: string[]
          connector_key: string
          created_at?: string
          cursor?: Json | null
          external_namespace: string
          id?: string
          last_sync_at?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          capabilities?: string[]
          connector_key?: string
          created_at?: string
          cursor?: Json | null
          external_namespace?: string
          id?: string
          last_sync_at?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      source_items: {
        Row: {
          collected_at: string
          connector_key: string
          created_at: string
          declared_source: string | null
          external_id: string
          external_namespace: string
          id: string
          item_type: string
          observed_at: string
          source_url: string | null
          text: string
          updated_at: string
          verification_status: string
          workspace_id: string
        }
        Insert: {
          collected_at?: string
          connector_key: string
          created_at?: string
          declared_source?: string | null
          external_id: string
          external_namespace: string
          id?: string
          item_type: string
          observed_at: string
          source_url?: string | null
          text: string
          updated_at?: string
          verification_status?: string
          workspace_id: string
        }
        Update: {
          collected_at?: string
          connector_key?: string
          created_at?: string
          declared_source?: string | null
          external_id?: string
          external_namespace?: string
          id?: string
          item_type?: string
          observed_at?: string
          source_url?: string | null
          text?: string
          updated_at?: string
          verification_status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      source_watches: {
        Row: {
          actor_id: string
          channel_id: string
          created_at: string
          cursor: string | null
          error_code: string | null
          id: string
          keywords: string[]
          label: string
          last_sync_at: string | null
          match: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          channel_id: string
          created_at?: string
          cursor?: string | null
          error_code?: string | null
          id?: string
          keywords: string[]
          label: string
          last_sync_at?: string | null
          match: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          channel_id?: string
          created_at?: string
          cursor?: string | null
          error_code?: string | null
          id?: string
          keywords?: string[]
          label?: string
          last_sync_at?: string | null
          match?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_watches_workspace_id_channel_id_fkey"
            columns: ["workspace_id", "channel_id"]
            isOneToOne: false
            referencedRelation: "channel_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "source_watches_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_history: {
        Row: {
          actor_id: string
          case_id: string
          created_at: string
          from_stage_id: string | null
          id: string
          to_stage_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          case_id: string
          created_at?: string
          from_stage_id?: string | null
          id?: string
          to_stage_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          case_id?: string
          created_at?: string
          from_stage_id?: string | null
          id?: string
          to_stage_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_history_workspace_id_case_id_fkey"
            columns: ["workspace_id", "case_id"]
            isOneToOne: false
            referencedRelation: "crm_cases"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "stage_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      stages: {
        Row: {
          created_at: string
          id: string
          name: string
          pipeline_id: string
          position: number
          required_fields: Json
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          pipeline_id: string
          position: number
          required_fields?: Json
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          pipeline_id?: string
          position?: number
          required_fields?: Json
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stages_workspace_id_pipeline_id_fkey"
            columns: ["workspace_id", "pipeline_id"]
            isOneToOne: false
            referencedRelation: "pipelines"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      trend_evaluations: {
        Row: {
          completeness: number
          created_at: string
          id: string
          reasons: Json
          score: number | null
          score_version: string
          source_ids: string[]
          topic: string
          updated_at: string
          window_end: string
          window_start: string
          workspace_id: string
        }
        Insert: {
          completeness: number
          created_at?: string
          id?: string
          reasons: Json
          score?: number | null
          score_version: string
          source_ids: string[]
          topic: string
          updated_at?: string
          window_end: string
          window_start: string
          workspace_id: string
        }
        Update: {
          completeness?: number
          created_at?: string
          id?: string
          reasons?: Json
          score?: number | null
          score_version?: string
          source_ids?: string[]
          topic?: string
          updated_at?: string
          window_end?: string
          window_start?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trend_evaluations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_events: {
        Row: {
          actor_id: string
          connection_id: string
          created_at: string
          estimated: boolean
          id: string
          input_tokens: number | null
          model: string
          output_tokens: number | null
          reservation_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actor_id: string
          connection_id: string
          created_at?: string
          estimated?: boolean
          id?: string
          input_tokens?: number | null
          model: string
          output_tokens?: number | null
          reservation_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actor_id?: string
          connection_id?: string
          created_at?: string
          estimated?: boolean
          id?: string
          input_tokens?: number | null
          model?: string
          output_tokens?: number | null
          reservation_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_events_workspace_id_connection_id_fkey"
            columns: ["workspace_id", "connection_id"]
            isOneToOne: false
            referencedRelation: "provider_connections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "usage_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_events_workspace_id_reservation_id_fkey"
            columns: ["workspace_id", "reservation_id"]
            isOneToOne: false
            referencedRelation: "budget_reservations"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      vacancies: {
        Row: {
          created_at: string
          id: string
          requirements: string | null
          status: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          requirements?: string | null
          status?: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          requirements?: string | null
          status?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacancies_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_templates: {
        Row: {
          definition: Json
          key: string
          version: number
        }
        Insert: {
          definition: Json
          key: string
          version: number
        }
        Update: {
          definition?: Json
          key?: string
          version?: number
        }
        Relationships: []
      }
      workflow_versions: {
        Row: {
          actor_id: string
          config: Json
          created_at: string
          id: string
          name: string
          template: string
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          actor_id: string
          config: Json
          created_at?: string
          id?: string
          name: string
          template: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          actor_id?: string
          config?: Json
          created_at?: string
          id?: string
          name?: string
          template?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_versions_template_fkey"
            columns: ["template"]
            isOneToOne: false
            referencedRelation: "workflow_templates"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "workflow_versions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          jobs_enabled: boolean
          max_concurrent_jobs: number
          monthly_budget_units: number
          name: string
          pack_key: string
          pack_version: number
          status: string
          timezone: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          jobs_enabled?: boolean
          max_concurrent_jobs?: number
          monthly_budget_units?: number
          name: string
          pack_key: string
          pack_version?: number
          status?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          jobs_enabled?: boolean
          max_concurrent_jobs?: number
          monthly_budget_units?: number
          name?: string
          pack_key?: string
          pack_version?: number
          status?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_action: {
        Args: { p_action: string; p_payload: Json }
        Returns: Json
      }
      admin_activation_audit: {
        Args: { p_user_id: string; p_workspace: string }
        Returns: string
      }
      admin_create_workspace: { Args: { p_payload: Json }; Returns: Json }
      admin_invitation_begin: {
        Args: { p_key: string; p_payload: Json; p_workspace: string }
        Returns: Json
      }
      admin_invitation_fail: {
        Args: { p_code: string; p_id: string }
        Returns: undefined
      }
      admin_invitation_finish: {
        Args: { p_id: string; p_status: string; p_user_id: string }
        Returns: Json
      }
      admin_set_membership: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      admin_workspace_detail: { Args: { p_workspace: string }; Returns: Json }
      admin_workspace_limits: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      admin_workspaces: {
        Args: never
        Returns: {
          created_at: string
          id: string
          jobs_enabled: boolean
          max_concurrent_jobs: number
          monthly_budget_units: number
          name: string
          pack_key: string
          pack_version: number
          status: string
          timezone: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "workspaces"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      audit_contact_export: {
        Args: { p_workspace: string }
        Returns: undefined
      }
      bulk_update_cases: {
        Args: {
          p_changes: Json
          p_key: string
          p_records: Json
          p_workspace: string
        }
        Returns: Json
      }
      complete_activity: {
        Args: { p_completed: boolean; p_id: string; p_workspace: string }
        Returns: Json
      }
      crm_mutate: {
        Args: {
          p_action: string
          p_actor: string
          p_actor_type: string
          p_hash: string
          p_idempotency_key: string
          p_key_id: string
          p_payload: Json
          p_workspace: string
        }
        Returns: Json
      }
      job_runtime_available: { Args: never; Returns: boolean }
      list_crm_cases: {
        Args: {
          p_after: Json
          p_filters: Json
          p_limit: number
          p_sort: string
          p_workspace: string
        }
        Returns: Json
      }
      marketing_mutate: {
        Args: {
          p_action: string
          p_actor?: string
          p_key: string
          p_payload: Json
          p_workspace: string
        }
        Returns: Json
      }
      oauth_consent: {
        Args: {
          p_approve: boolean
          p_digest: string
          p_scopes: string[]
          p_workspace: string
        }
        Returns: Json
      }
      oauth_revoke: { Args: { p_id: string }; Returns: undefined }
      set_processing_policy: {
        Args: { p_payload: Json; p_workspace: string }
        Returns: Json
      }
      trusted_integration: {
        Args: {
          p_action: string
          p_actor: string
          p_payload: Json
          p_workspace: string
        }
        Returns: Json
      }
      trusted_jobs: {
        Args: { p_action: string; p_id: string; p_payload: Json }
        Returns: Json
      }
      trusted_marketing: {
        Args: { p_action: string; p_id: string; p_payload: Json }
        Returns: Json
      }
      trusted_oauth: {
        Args: { p_action: string; p_id: string; p_payload: Json }
        Returns: Json
      }
      workspace_team: { Args: { p_workspace: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const

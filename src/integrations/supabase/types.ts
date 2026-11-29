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
      admin_audit_log: {
        Row: {
          action: string
          admin_email: string
          admin_user_id: string
          created_at: string
          details: Json | null
          id: string
          target_user_email: string | null
          target_user_id: string | null
        }
        Insert: {
          action: string
          admin_email: string
          admin_user_id: string
          created_at?: string
          details?: Json | null
          id?: string
          target_user_email?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          admin_email?: string
          admin_user_id?: string
          created_at?: string
          details?: Json | null
          id?: string
          target_user_email?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      admin_users: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
        }
        Relationships: []
      }
      app_logs: {
        Row: {
          created_at: string
          event_type: string
          id: string
          interview_session_id: string | null
          level: string
          message: string
          metadata: Json
          request_id: string | null
          source: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          interview_session_id?: string | null
          level?: string
          message: string
          metadata?: Json
          request_id?: string | null
          source: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          interview_session_id?: string | null
          level?: string
          message?: string
          metadata?: Json
          request_id?: string | null
          source?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "app_logs_interview_session_id_fkey"
            columns: ["interview_session_id"]
            isOneToOne: false
            referencedRelation: "interview_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_commissions: {
        Row: {
          amount_paid_pence: number
          available_at: string
          commission_pence: number
          created_at: string
          creator_id: string
          credits: number
          discount_pence: number
          id: string
          link_id: string
          list_price_pence: number
          order_id: string
          payout_id: string | null
          platform: string
          referred_user_id: string | null
          reversed_reason: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount_paid_pence: number
          available_at: string
          commission_pence: number
          created_at?: string
          creator_id: string
          credits: number
          discount_pence?: number
          id?: string
          link_id: string
          list_price_pence: number
          order_id: string
          payout_id?: string | null
          platform: string
          referred_user_id?: string | null
          reversed_reason?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_paid_pence?: number
          available_at?: string
          commission_pence?: number
          created_at?: string
          creator_id?: string
          credits?: number
          discount_pence?: number
          id?: string
          link_id?: string
          list_price_pence?: number
          order_id?: string
          payout_id?: string | null
          platform?: string
          referred_user_id?: string | null
          reversed_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_commissions_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_commissions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "creator_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_commissions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "creator_commissions_payout_id_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "creator_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_links: {
        Row: {
          active: boolean
          code: string
          commission_fixed_pence: number
          commission_percent: number
          commission_scope: string
          commission_type: string
          created_at: string
          creator_id: string
          discount_enabled: boolean
          discount_percent: number
          id: string
          label: string | null
          platform: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          commission_fixed_pence?: number
          commission_percent?: number
          commission_scope?: string
          commission_type?: string
          created_at?: string
          creator_id: string
          discount_enabled?: boolean
          discount_percent?: number
          id?: string
          label?: string | null
          platform: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          commission_fixed_pence?: number
          commission_percent?: number
          commission_scope?: string
          commission_type?: string
          created_at?: string
          creator_id?: string
          discount_enabled?: boolean
          discount_percent?: number
          id?: string
          label?: string | null
          platform?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_links_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_payouts: {
        Row: {
          amount_pence: number
          created_at: string
          created_by: string | null
          creator_id: string
          failure_reason: string | null
          id: string
          paid_at: string | null
          status: string
          stripe_transfer_id: string | null
        }
        Insert: {
          amount_pence: number
          created_at?: string
          created_by?: string | null
          creator_id: string
          failure_reason?: string | null
          id?: string
          paid_at?: string | null
          status?: string
          stripe_transfer_id?: string | null
        }
        Update: {
          amount_pence?: number
          created_at?: string
          created_by?: string | null
          creator_id?: string
          failure_reason?: string | null
          id?: string
          paid_at?: string | null
          status?: string
          stripe_transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "creator_payouts_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      creators: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
          payout_status: string
          status: string
          stripe_account_id: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          name: string
          payout_status?: string
          status?: string
          stripe_account_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name?: string
          payout_status?: string
          status?: string
          stripe_account_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      credits_balance: {
        Row: {
          created_at: string
          credits: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credits?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      daily_questions: {
        Row: {
          active_date: string
          created_at: string
          explanation: string | null
          id: string
          options: Json
          question: string
          subject: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          active_date: string
          created_at?: string
          explanation?: string | null
          id?: string
          options?: Json
          question: string
          subject?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          active_date?: string
          created_at?: string
          explanation?: string | null
          id?: string
          options?: Json
          question?: string
          subject?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      feedback: {
        Row: {
          clarity_of_thought_score: number | null
          created_at: string
          current_awareness_score: number | null
          detailed_feedback: Json | null
          extracurricular_score: number | null
          feedback_content: string
          fluency_coherence_score: number | null
          grammatical_range_score: number | null
          id: string
          interview_category: string | null
          interview_session_id: string | null
          interview_type: string | null
          lexical_resource_score: number | null
          logical_deduction_score: number | null
          mathematical_logic_score: number | null
          overall_improvement_feedback: string | null
          pattern_recognition_score: number | null
          personal_insight_score: number | null
          pronunciation_score: number | null
          questions_review: Json
          rating: number | null
          reasoning_score: number | null
          scores: Json | null
          scoring_system: string | null
          session_reference: string | null
          total_score: number | null
          transcription: string | null
          user_id: string
        }
        Insert: {
          clarity_of_thought_score?: number | null
          created_at?: string
          current_awareness_score?: number | null
          detailed_feedback?: Json | null
          extracurricular_score?: number | null
          feedback_content: string
          fluency_coherence_score?: number | null
          grammatical_range_score?: number | null
          id?: string
          interview_category?: string | null
          interview_session_id?: string | null
          interview_type?: string | null
          lexical_resource_score?: number | null
          logical_deduction_score?: number | null
          mathematical_logic_score?: number | null
          overall_improvement_feedback?: string | null
          pattern_recognition_score?: number | null
          personal_insight_score?: number | null
          pronunciation_score?: number | null
          questions_review?: Json
          rating?: number | null
          reasoning_score?: number | null
          scores?: Json | null
          scoring_system?: string | null
          session_reference?: string | null
          total_score?: number | null
          transcription?: string | null
          user_id: string
        }
        Update: {
          clarity_of_thought_score?: number | null
          created_at?: string
          current_awareness_score?: number | null
          detailed_feedback?: Json | null
          extracurricular_score?: number | null
          feedback_content?: string
          fluency_coherence_score?: number | null
          grammatical_range_score?: number | null
          id?: string
          interview_category?: string | null
          interview_session_id?: string | null
          interview_type?: string | null
          lexical_resource_score?: number | null
          logical_deduction_score?: number | null
          mathematical_logic_score?: number | null
          overall_improvement_feedback?: string | null
          pattern_recognition_score?: number | null
          personal_insight_score?: number | null
          pronunciation_score?: number | null
          questions_review?: Json
          rating?: number | null
          reasoning_score?: number | null
          scores?: Json | null
          scoring_system?: string | null
          session_reference?: string | null
          total_score?: number | null
          transcription?: string | null
          user_id?: string
        }
        Relationships: []
      }
      interview_feedback_shares: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          interview_type: string | null
          rating: number | null
          session_reference: string | null
          share_transcript: boolean
          transcript: string | null
          user_email: string | null
          user_id: string | null
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          interview_type?: string | null
          rating?: number | null
          session_reference?: string | null
          share_transcript?: boolean
          transcript?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          interview_type?: string | null
          rating?: number | null
          session_reference?: string | null
          share_transcript?: boolean
          transcript?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      interview_flows: {
        Row: {
          cost_credits: number
          created_at: string
          created_by: string | null
          custom_instructions: string | null
          description: string | null
          domains: string[]
          estimated_duration: number
          graph: Json
          id: string
          name: string
          scoring_philosophy: string | null
          status: string
          updated_at: string
        }
        Insert: {
          cost_credits?: number
          created_at?: string
          created_by?: string | null
          custom_instructions?: string | null
          description?: string | null
          domains?: string[]
          estimated_duration?: number
          graph?: Json
          id?: string
          name: string
          scoring_philosophy?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          cost_credits?: number
          created_at?: string
          created_by?: string | null
          custom_instructions?: string | null
          description?: string | null
          domains?: string[]
          estimated_duration?: number
          graph?: Json
          id?: string
          name?: string
          scoring_philosophy?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      interview_lab_drafts: {
        Row: {
          archived: boolean
          base_version: string
          behaviour: Json
          closing_line: string | null
          created_at: string
          extra_instructions: string | null
          id: string
          name: string
          opening_line: string | null
          owner_id: string
          platform: string
          updated_at: string
        }
        Insert: {
          archived?: boolean
          base_version: string
          behaviour?: Json
          closing_line?: string | null
          created_at?: string
          extra_instructions?: string | null
          id?: string
          name: string
          opening_line?: string | null
          owner_id?: string
          platform: string
          updated_at?: string
        }
        Update: {
          archived?: boolean
          base_version?: string
          behaviour?: Json
          closing_line?: string | null
          created_at?: string
          extra_instructions?: string | null
          id?: string
          name?: string
          opening_line?: string | null
          owner_id?: string
          platform?: string
          updated_at?: string
        }
        Relationships: []
      }
      interview_lab_notes: {
        Row: {
          created_at: string
          draft_id: string | null
          id: string
          interview_type: string
          notes: string
          owner_id: string
          rating: number | null
          session_reference: string
          updated_at: string
          version: string
        }
        Insert: {
          created_at?: string
          draft_id?: string | null
          id?: string
          interview_type: string
          notes?: string
          owner_id?: string
          rating?: number | null
          session_reference: string
          updated_at?: string
          version: string
        }
        Update: {
          created_at?: string
          draft_id?: string | null
          id?: string
          interview_type?: string
          notes?: string
          owner_id?: string
          rating?: number | null
          session_reference?: string
          updated_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_lab_notes_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "interview_lab_drafts"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_logs: {
        Row: {
          id: string
          log_level: string
          log_type: string
          message: string
          metadata: Json | null
          session_id: string | null
          timestamp: string
        }
        Insert: {
          id?: string
          log_level?: string
          log_type: string
          message: string
          metadata?: Json | null
          session_id?: string | null
          timestamp?: string
        }
        Update: {
          id?: string
          log_level?: string
          log_type?: string
          message?: string
          metadata?: Json | null
          session_id?: string | null
          timestamp?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "interview_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      interview_question_review_events: {
        Row: {
          batch_id: string
          content_hash: string
          created_at: string
          id: string
          notes: string
          question_id: string
          reviewer_id: string | null
          revision: number
          status: string
        }
        Insert: {
          batch_id: string
          content_hash: string
          created_at?: string
          id?: string
          notes: string
          question_id: string
          reviewer_id?: string | null
          revision: number
          status: string
        }
        Update: {
          batch_id?: string
          content_hash?: string
          created_at?: string
          id?: string
          notes?: string
          question_id?: string
          reviewer_id?: string | null
          revision?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_question_review_events_batch_id_question_id_fkey"
            columns: ["batch_id", "question_id"]
            isOneToOne: false
            referencedRelation: "interview_question_reviews"
            referencedColumns: ["batch_id", "question_id"]
          },
        ]
      }
      interview_question_reviews: {
        Row: {
          batch_id: string
          content_hash: string
          notes: string
          question_id: string
          reviewer_id: string | null
          revision: number
          status: string
          updated_at: string
        }
        Insert: {
          batch_id: string
          content_hash: string
          notes?: string
          question_id: string
          reviewer_id?: string | null
          revision?: number
          status?: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          content_hash?: string
          notes?: string
          question_id?: string
          reviewer_id?: string | null
          revision?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      interview_sessions: {
        Row: {
          anam_session_token_hash: string | null
          created_at: string
          ended_at: string | null
          engine_revision: number
          engine_started_at: string | null
          engine_state: Json | null
          error_logs: Json | null
          evidence: Json
          id: string
          interview_type: string
          last_activity_at: string
          mode: string | null
          session_metadata: Json | null
          session_reference: string
          started_at: string
          status: string
          subject: string | null
          transcript: string | null
          transcript_saved_at: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          anam_session_token_hash?: string | null
          created_at?: string
          ended_at?: string | null
          engine_revision?: number
          engine_started_at?: string | null
          engine_state?: Json | null
          error_logs?: Json | null
          evidence?: Json
          id?: string
          interview_type: string
          last_activity_at?: string
          mode?: string | null
          session_metadata?: Json | null
          session_reference: string
          started_at?: string
          status?: string
          subject?: string | null
          transcript?: string | null
          transcript_saved_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          anam_session_token_hash?: string | null
          created_at?: string
          ended_at?: string | null
          engine_revision?: number
          engine_started_at?: string | null
          engine_state?: Json | null
          error_logs?: Json | null
          evidence?: Json
          id?: string
          interview_type?: string
          last_activity_at?: string
          mode?: string | null
          session_metadata?: Json | null
          session_reference?: string
          started_at?: string
          status?: string
          subject?: string | null
          transcript?: string | null
          transcript_saved_at?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      marketing_waitlist: {
        Row: {
          created_at: string
          email: string
          id: string
          source: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          source?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          source?: string
        }
        Relationships: []
      }
      medicine_credit_balances: {
        Row: {
          credits: number
          updated_at: string
          user_id: string
        }
        Insert: {
          credits?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          credits?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      medicine_credit_ledger: {
        Row: {
          balance_after: number
          created_at: string
          delta: number
          id: number
          interview_type: string | null
          note: string | null
          order_id: string | null
          reason: string
          refunded_at: string | null
          session_id: string | null
          user_id: string
        }
        Insert: {
          balance_after: number
          created_at?: string
          delta: number
          id?: never
          interview_type?: string | null
          note?: string | null
          order_id?: string | null
          reason: string
          refunded_at?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          balance_after?: number
          created_at?: string
          delta?: number
          id?: never
          interview_type?: string | null
          note?: string | null
          order_id?: string | null
          reason?: string
          refunded_at?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "medicine_credit_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medicine_credit_ledger_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "interview_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      mmi_guest_runs: {
        Row: {
          brain_requests: number
          created_at: string
          feedback_requests: number
          session_id: string
          token_requests: number
          trial_id: string
        }
        Insert: {
          brain_requests?: number
          created_at?: string
          feedback_requests?: number
          session_id: string
          token_requests?: number
          trial_id: string
        }
        Update: {
          brain_requests?: number
          created_at?: string
          feedback_requests?: number
          session_id?: string
          token_requests?: number
          trial_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mmi_guest_runs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "interview_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mmi_guest_runs_trial_id_fkey"
            columns: ["trial_id"]
            isOneToOne: false
            referencedRelation: "mmi_guest_trials"
            referencedColumns: ["id"]
          },
        ]
      }
      mmi_guest_trials: {
        Row: {
          client_nonce: string
          created_at: string
          display_name: string
          expires_at: string
          guest_user_id: string | null
          id: string
          interviews_started: number
          invite_id: string
          notice_version: string
          review_required_at: string | null
        }
        Insert: {
          client_nonce: string
          created_at?: string
          display_name: string
          expires_at: string
          guest_user_id?: string | null
          id?: string
          interviews_started?: number
          invite_id: string
          notice_version?: string
          review_required_at?: string | null
        }
        Update: {
          client_nonce?: string
          created_at?: string
          display_name?: string
          expires_at?: string
          guest_user_id?: string | null
          id?: string
          interviews_started?: number
          invite_id?: string
          notice_version?: string
          review_required_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mmi_guest_trials_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "mmi_trial_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      mmi_trial_invites: {
        Row: {
          created_at: string
          expires_at: string
          guest_hours: number
          id: string
          label: string
          link_code: string | null
          max_guests: number
          max_interviews: number
          owner_id: string
          product: string
          revoked_at: string | null
        }
        Insert: {
          created_at?: string
          expires_at: string
          guest_hours?: number
          id?: string
          label: string
          link_code?: string | null
          max_guests?: number
          max_interviews?: number
          owner_id: string
          product?: string
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          guest_hours?: number
          id?: string
          label?: string
          link_code?: string | null
          max_guests?: number
          max_interviews?: number
          owner_id?: string
          product?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      mmi_trial_reviews: {
        Row: {
          created_at: string
          experience: string
          improvement: string
          rating: number
          trial_id: string
        }
        Insert: {
          created_at?: string
          experience: string
          improvement: string
          rating: number
          trial_id: string
        }
        Update: {
          created_at?: string
          experience?: string
          improvement?: string
          rating?: number
          trial_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mmi_trial_reviews_trial_id_fkey"
            columns: ["trial_id"]
            isOneToOne: true
            referencedRelation: "mmi_guest_trials"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          amount: number
          created_at: string
          credits_purchased: number
          currency: string
          id: string
          metadata: Json | null
          platform: string
          status: string
          stripe_session_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          credits_purchased?: number
          currency?: string
          id?: string
          metadata?: Json | null
          platform?: string
          status?: string
          stripe_session_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          credits_purchased?: number
          currency?: string
          id?: string
          metadata?: Json | null
          platform?: string
          status?: string
          stripe_session_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_waitlist: {
        Row: {
          created_at: string
          email: string
          id: string
          source: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          source?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          id: string
          interview_date: string | null
          preferred_interview_type: string | null
          school_interviews: Json
          schools: string[] | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          interview_date?: string | null
          preferred_interview_type?: string | null
          school_interviews?: Json
          schools?: string[] | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          interview_date?: string | null
          preferred_interview_type?: string | null
          school_interviews?: Json
          schools?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      programme_costs: {
        Row: {
          id: boolean
          medicine_cost_per_credit_pence: number
          school_cost_per_credit_pence: number
          stripe_fixed_pence: number
          stripe_percent_bp: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: boolean
          medicine_cost_per_credit_pence?: number
          school_cost_per_credit_pence?: number
          stripe_fixed_pence?: number
          stripe_percent_bp?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          medicine_cost_per_credit_pence?: number
          school_cost_per_credit_pence?: number
          stripe_fixed_pence?: number
          stripe_percent_bp?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      question_attempts: {
        Row: {
          band: string | null
          created_at: string
          difficulty: string | null
          hints_used: number | null
          id: string
          interview_type: string | null
          outcome: string | null
          question: string | null
          question_id: string | null
          question_index: number | null
          session_reference: string | null
          skipped: boolean | null
          student_answer: string | null
          subject: string | null
          topic: string | null
          user_id: string | null
        }
        Insert: {
          band?: string | null
          created_at?: string
          difficulty?: string | null
          hints_used?: number | null
          id?: string
          interview_type?: string | null
          outcome?: string | null
          question?: string | null
          question_id?: string | null
          question_index?: number | null
          session_reference?: string | null
          skipped?: boolean | null
          student_answer?: string | null
          subject?: string | null
          topic?: string | null
          user_id?: string | null
        }
        Update: {
          band?: string | null
          created_at?: string
          difficulty?: string | null
          hints_used?: number | null
          id?: string
          interview_type?: string | null
          outcome?: string | null
          question?: string | null
          question_id?: string | null
          question_index?: number | null
          session_reference?: string | null
          skipped?: boolean | null
          student_answer?: string | null
          subject?: string | null
          topic?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      questions: {
        Row: {
          active: boolean
          answer: string | null
          clinical_review_required: boolean | null
          common_mistakes: Json | null
          created_at: string
          current_affairs_expiry: string | null
          difficulty: number
          explanation: string | null
          format: string | null
          hints: Json | null
          id: string
          live_probes: Json | null
          model_reasoning_path: string | null
          options: Json | null
          question: string
          question_type: string | null
          roleplay: Json | null
          rubric: Json | null
          subject: string
          tags: string[]
          title: string | null
          topic: string
          updated_at: string
          warmup: boolean
        }
        Insert: {
          active?: boolean
          answer?: string | null
          clinical_review_required?: boolean | null
          common_mistakes?: Json | null
          created_at?: string
          current_affairs_expiry?: string | null
          difficulty?: number
          explanation?: string | null
          format?: string | null
          hints?: Json | null
          id: string
          live_probes?: Json | null
          model_reasoning_path?: string | null
          options?: Json | null
          question: string
          question_type?: string | null
          roleplay?: Json | null
          rubric?: Json | null
          subject: string
          tags?: string[]
          title?: string | null
          topic: string
          updated_at?: string
          warmup?: boolean
        }
        Update: {
          active?: boolean
          answer?: string | null
          clinical_review_required?: boolean | null
          common_mistakes?: Json | null
          created_at?: string
          current_affairs_expiry?: string | null
          difficulty?: number
          explanation?: string | null
          format?: string | null
          hints?: Json | null
          id?: string
          live_probes?: Json | null
          model_reasoning_path?: string | null
          options?: Json | null
          question?: string
          question_type?: string | null
          roleplay?: Json | null
          rubric?: Json | null
          subject?: string
          tags?: string[]
          title?: string | null
          topic?: string
          updated_at?: string
          warmup?: boolean
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          endpoint: string
          id: string
          request_count: number
          user_id: string
          window_start: string
        }
        Insert: {
          endpoint: string
          id?: string
          request_count?: number
          user_id: string
          window_start?: string
        }
        Update: {
          endpoint?: string
          id?: string
          request_count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      referral_visits: {
        Row: {
          created_at: string
          id: number
          link_id: string
        }
        Insert: {
          created_at?: string
          id?: never
          link_id: string
        }
        Update: {
          created_at?: string
          id?: never
          link_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_visits_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "creator_links"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          created_at: string
          creator_id: string
          link_id: string
          platform: string
          user_id: string
        }
        Insert: {
          created_at?: string
          creator_id: string
          link_id: string
          platform: string
          user_id: string
        }
        Update: {
          created_at?: string
          creator_id?: string
          link_id?: string
          platform?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "creator_links"
            referencedColumns: ["id"]
          },
        ]
      }
      school_classes: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          invite_enabled: boolean
          invite_expires_at: string
          invite_token: string
          name: string
          teacher_id: string
          weekly_target: number
          year_group: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          invite_enabled?: boolean
          invite_expires_at?: string
          invite_token?: string
          name: string
          teacher_id: string
          weekly_target?: number
          year_group?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          invite_enabled?: boolean
          invite_expires_at?: string
          invite_token?: string
          name?: string
          teacher_id?: string
          weekly_target?: number
          year_group?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_classes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "school_teachers"
            referencedColumns: ["user_id"]
          },
        ]
      }
      school_credit_charges: {
        Row: {
          amount: number
          created_at: string
          id: number
          note: string | null
          refunded_at: string | null
          session_id: string | null
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: never
          note?: string | null
          refunded_at?: string | null
          session_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: never
          note?: string | null
          refunded_at?: string | null
          session_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_credit_charges_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "interview_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      school_interview_reviews: {
        Row: {
          class_id: string
          note: string
          reviewed_at: string
          reviewed_feedback_id: string | null
          session_id: string
          student_id: string
          teacher_id: string
          version: number
        }
        Insert: {
          class_id: string
          note?: string
          reviewed_at?: string
          reviewed_feedback_id?: string | null
          session_id: string
          student_id: string
          teacher_id: string
          version?: number
        }
        Update: {
          class_id?: string
          note?: string
          reviewed_at?: string
          reviewed_feedback_id?: string | null
          session_id?: string
          student_id?: string
          teacher_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "school_interview_reviews_class_id_student_id_fkey"
            columns: ["class_id", "student_id"]
            isOneToOne: false
            referencedRelation: "school_memberships"
            referencedColumns: ["class_id", "student_id"]
          },
          {
            foreignKeyName: "school_interview_reviews_reviewed_feedback_id_fkey"
            columns: ["reviewed_feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_interview_reviews_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "interview_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      school_memberships: {
        Row: {
          approved_at: string | null
          class_id: string
          consent_at: string
          consent_version: string
          display_name: string
          requested_at: string
          status: string
          student_id: string
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          class_id: string
          consent_at?: string
          consent_version?: string
          display_name: string
          requested_at?: string
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          class_id?: string
          consent_at?: string
          consent_version?: string
          display_name?: string
          requested_at?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_memberships_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "school_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      school_teachers: {
        Row: {
          created_at: string
          display_name: string
          school_name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          school_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          school_name?: string
          user_id?: string
        }
        Relationships: []
      }
      tavus_conversations: {
        Row: {
          conversation_id: string
          created_at: string
          ended_at: string | null
          id: string
          pal_id: string | null
          session_reference: string
          status: string
          user_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          pal_id?: string | null
          session_reference: string
          status?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          pal_id?: string | null
          session_reference?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      tavus_webhook_debug: {
        Row: {
          created_at: string
          headers: Json | null
          id: string
          payload: Json | null
        }
        Insert: {
          created_at?: string
          headers?: Json | null
          id?: string
          payload?: Json | null
        }
        Update: {
          created_at?: string
          headers?: Json | null
          id?: string
          payload?: Json | null
        }
        Relationships: []
      }
      user_feedback: {
        Row: {
          category: string
          created_at: string
          id: string
          message: Json
          status: string
          subject: string
          user_id: string | null
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          message?: Json
          status?: string
          subject: string
          user_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          message?: Json
          status?: string
          subject?: string
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_credits_atomic: {
        Args: { p_action: string; p_amount: number; p_user_id: string }
        Returns: Json
      }
      adjust_medicine_credits_atomic: {
        Args: {
          p_action: string
          p_amount: number
          p_note?: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_creator_overview: { Args: never; Returns: Json }
      attach_referral: { Args: { p_code: string }; Returns: Json }
      authorize_mmi_guest_run: {
        Args: { p_kind: string; p_session_id: string; p_user_id: string }
        Returns: Json
      }
      begin_creator_payout: {
        Args: { p_admin_id: string; p_creator_id: string }
        Returns: Json
      }
      charge_medicine_session: {
        Args: { p_cost: number; p_session_id: string }
        Returns: Json
      }
      check_and_increment_rate_limit: {
        Args: {
          p_endpoint: string
          p_max: number
          p_user_id: string
          p_window_minutes: number
        }
        Returns: boolean
      }
      claim_creator_account: { Args: never; Returns: string }
      cleanup_old_app_logs: {
        Args: { retention_days?: number }
        Returns: undefined
      }
      consume_credit:
        | { Args: never; Returns: boolean }
        | { Args: { p_amount?: number }; Returns: boolean }
      creator_dashboard: { Args: never; Returns: Json }
      delete_user: { Args: never; Returns: undefined }
      finish_creator_payout: {
        Args: { p_failure?: string; p_payout_id: string; p_transfer_id: string }
        Returns: undefined
      }
      generate_session_reference: { Args: never; Returns: string }
      get_current_admin_email: { Args: never; Returns: string }
      get_mmi_feedback_inbox: {
        Args: {
          p_interview_type?: string
          p_invite_id?: string
          p_owner_id: string
          p_page?: number
          p_product?: string
          p_review?: string
          p_search?: string
        }
        Returns: Json
      }
      get_mmi_guest_trial_status: { Args: { p_user_id: string }; Returns: Json }
      get_my_referral_offer: { Args: { p_platform: string }; Returns: Json }
      interview_refund_due: {
        Args: { p_engine_started_at: string; p_engine_state: Json }
        Returns: boolean
      }
      is_current_user_admin: { Args: never; Returns: boolean }
      lookup_referral_link: { Args: { p_code: string }; Returns: Json }
      mmi_guest_interview_types: {
        Args: { p_product: string }
        Returns: string[]
      }
      record_creator_commission: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      record_referral_visit: { Args: { p_code: string }; Returns: Json }
      referral_offer_for: {
        Args: { p_platform: string; p_user_id: string }
        Returns: Json
      }
      replace_session_question_attempts: {
        Args: {
          p_attempts: Json
          p_session_reference: string
          p_user_id: string
        }
        Returns: undefined
      }
      request_mmi_trial_review: { Args: { p_user_id: string }; Returns: Json }
      reserve_mmi_guest_trial: {
        Args: {
          p_client_nonce: string
          p_display_name: string
          p_invite_id: string
        }
        Returns: Json
      }
      reverse_creator_commission: {
        Args: { p_commission_id: string; p_reason: string }
        Returns: boolean
      }
      save_interview_question_review: {
        Args: {
          p_batch_id: string
          p_content_hash: string
          p_expected_revision: number
          p_notes: string
          p_question_id: string
          p_status: string
        }
        Returns: Json
      }
      school_portal: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      school_practice_stats: {
        Args: { p_class: string; p_student?: string }
        Returns: Json
      }
      school_visible_interviews: {
        Args: { p_class: string; p_student?: string }
        Returns: {
          ended_at: string
          feedback_id: string
          id: string
          interview_type: string
          minutes: number
          note: string
          note_version: number
          reviewed_at: string
          score: number
          session_reference: string
          started_at: string
          status: string
          student_id: string
        }[]
      }
      settle_checkout_payment: {
        Args: {
          p_amount: number
          p_credits?: number
          p_currency: string
          p_session_id: string
          p_user_id?: string
        }
        Returns: Json
      }
      submit_mmi_trial_review: {
        Args: {
          p_experience: string
          p_improvement: string
          p_rating: number
          p_user_id: string
        }
        Returns: Json
      }
      verify_admin_access_with_logging: { Args: never; Returns: boolean }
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

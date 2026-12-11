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
      abuse_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          target_conversation_id: string | null
          target_report_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          target_conversation_id?: string | null
          target_report_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          target_conversation_id?: string | null
          target_report_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abuse_reports_target_conversation_id_fkey"
            columns: ["target_conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abuse_reports_target_report_id_fkey"
            columns: ["target_report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          closed_at: string | null
          created_at: string
          found_owner_id: string
          id: string
          lost_owner_id: string
          match_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          found_owner_id: string
          id?: string
          lost_owner_id: string
          match_id: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          found_owner_id?: string
          id?: string
          lost_owner_id?: string
          match_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          created_at: string
          found_confirmed_at: string | null
          found_decision: Database["public"]["Enums"]["decision"]
          found_owner_id: string
          found_report_id: string
          found_revision: number
          id: string
          lost_confirmed_at: string | null
          lost_decision: Database["public"]["Enums"]["decision"]
          lost_owner_id: string
          lost_report_id: string
          lost_revision: number
          reasons: NonNullable<Json>
          score: number
          score_components: NonNullable<Json>
          status: Database["public"]["Enums"]["match_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          found_confirmed_at?: string | null
          found_decision?: Database["public"]["Enums"]["decision"]
          found_owner_id: string
          found_report_id: string
          found_revision: number
          id?: string
          lost_confirmed_at?: string | null
          lost_decision?: Database["public"]["Enums"]["decision"]
          lost_owner_id: string
          lost_report_id: string
          lost_revision: number
          reasons: NonNullable<Json>
          score: number
          score_components: NonNullable<Json>
          status?: Database["public"]["Enums"]["match_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          found_confirmed_at?: string | null
          found_decision?: Database["public"]["Enums"]["decision"]
          found_owner_id?: string
          found_report_id?: string
          found_revision?: number
          id?: string
          lost_confirmed_at?: string | null
          lost_decision?: Database["public"]["Enums"]["decision"]
          lost_owner_id?: string
          lost_report_id?: string
          lost_revision?: number
          reasons?: NonNullable<Json>
          score?: number
          score_components?: NonNullable<Json>
          status?: Database["public"]["Enums"]["match_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_found_report_id_fkey"
            columns: ["found_report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_lost_report_id_fkey"
            columns: ["lost_report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          client_message_id: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          client_message_id: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          client_message_id?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          conversation_entity_id: string | null
          created_at: string
          dedupe_key: string
          entity_id: string
          id: string
          match_entity_id: string | null
          read_at: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_entity_id?: never
          created_at?: string
          dedupe_key: string
          entity_id: string
          id?: string
          match_entity_id?: never
          read_at?: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          conversation_entity_id?: never
          created_at?: string
          dedupe_key?: string
          entity_id?: string
          id?: string
          match_entity_id?: never
          read_at?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_conversation_entity_id_fkey"
            columns: ["conversation_entity_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_match_entity_id_fkey"
            columns: ["match_entity_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          action: string
          count: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          action: string
          count: number
          user_id: string
          window_start: string
        }
        Update: {
          action?: string
          count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      report_analysis: {
        Row: {
          attempt_count: number
          attributes: NonNullable<Json>
          embedding: string | null
          embedding_mode: string | null
          embedding_model: string | null
          error_code: string | null
          lease_expires_at: string | null
          processing_token: string | null
          report_id: string
          report_revision: number
          status: Database["public"]["Enums"]["processing_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          attributes?: NonNullable<Json>
          embedding?: string | null
          embedding_mode?: string | null
          embedding_model?: string | null
          error_code?: string | null
          lease_expires_at?: string | null
          processing_token?: string | null
          report_id: string
          report_revision: number
          status?: Database["public"]["Enums"]["processing_status"]
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          attributes?: NonNullable<Json>
          embedding?: string | null
          embedding_mode?: string | null
          embedding_model?: string | null
          error_code?: string | null
          lease_expires_at?: string | null
          processing_token?: string | null
          report_id?: string
          report_revision?: number
          status?: Database["public"]["Enums"]["processing_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_analysis_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: true
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          brand: string | null
          category: Database["public"]["Enums"]["category"]
          colors: string[]
          created_at: string
          description: string
          event_date: string
          id: string
          owner_id: string
          photo_consent: boolean
          photo_path: string | null
          private_verification: string | null
          revision: number
          search_document: unknown
          status: Database["public"]["Enums"]["report_status"]
          title: string
          type: Database["public"]["Enums"]["report_type"]
          updated_at: string
          zone_label: string
          zone_lat: number | null
          zone_lng: number | null
          zone_location: unknown
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          category: Database["public"]["Enums"]["category"]
          colors?: string[]
          created_at?: string
          description: string
          event_date: string
          id?: string
          owner_id: string
          photo_consent?: boolean
          photo_path?: string | null
          private_verification?: string | null
          revision?: number
          search_document?: never
          status?: Database["public"]["Enums"]["report_status"]
          title: string
          type: Database["public"]["Enums"]["report_type"]
          updated_at?: string
          zone_label: string
          zone_lat?: never
          zone_lng?: never
          zone_location?: unknown
        }
        Update: {
          brand?: string | null
          category?: Database["public"]["Enums"]["category"]
          colors?: string[]
          created_at?: string
          description?: string
          event_date?: string
          id?: string
          owner_id?: string
          photo_consent?: boolean
          photo_path?: string | null
          private_verification?: string | null
          revision?: number
          search_document?: never
          status?: Database["public"]["Enums"]["report_status"]
          title?: string
          type?: Database["public"]["Enums"]["report_type"]
          updated_at?: string
          zone_label?: string
          zone_lat?: never
          zone_lng?: never
          zone_location?: unknown
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      archive_report: {
        Args: { p_actor_id: string; p_report_id: string }
        Returns: {
          brand: string | null
          category: Database["public"]["Enums"]["category"]
          colors: string[]
          created_at: string
          description: string
          event_date: string
          id: string
          owner_id: string
          photo_consent: boolean
          photo_path: string | null
          private_verification: string | null
          revision: number
          search_document: unknown
          status: Database["public"]["Enums"]["report_status"]
          title: string
          type: Database["public"]["Enums"]["report_type"]
          updated_at: string
          zone_label: string
          zone_lat: number | null
          zone_lng: number | null
          zone_location: unknown
        }
        SetofOptions: {
          from: "*"
          to: "reports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancel_match: {
        Args: { p_actor_id: string; p_match_id: string }
        Returns: {
          created_at: string
          found_confirmed_at: string | null
          found_decision: Database["public"]["Enums"]["decision"]
          found_owner_id: string
          found_report_id: string
          found_revision: number
          id: string
          lost_confirmed_at: string | null
          lost_decision: Database["public"]["Enums"]["decision"]
          lost_owner_id: string
          lost_report_id: string
          lost_revision: number
          reasons: NonNullable<Json>
          score: number
          score_components: NonNullable<Json>
          status: Database["public"]["Enums"]["match_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_analysis: {
        Args: { p_actor_id: string; p_report_id: string }
        Returns: Json
      }
      confirm_recovery: {
        Args: { p_actor_id: string; p_match_id: string }
        Returns: {
          created_at: string
          found_confirmed_at: string | null
          found_decision: Database["public"]["Enums"]["decision"]
          found_owner_id: string
          found_report_id: string
          found_revision: number
          id: string
          lost_confirmed_at: string | null
          lost_decision: Database["public"]["Enums"]["decision"]
          lost_owner_id: string
          lost_report_id: string
          lost_revision: number
          reasons: NonNullable<Json>
          score: number
          score_components: NonNullable<Json>
          status: Database["public"]["Enums"]["match_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      consume_rate_limit: {
        Args: {
          p_action: string
          p_actor_id: string
          p_limit: number
          p_window_seconds: number
        }
        Returns: undefined
      }
      create_report: {
        Args: { p_actor_id: string; p_payload: Json; p_photo_path: string }
        Returns: {
          brand: string | null
          category: Database["public"]["Enums"]["category"]
          colors: string[]
          created_at: string
          description: string
          event_date: string
          id: string
          owner_id: string
          photo_consent: boolean
          photo_path: string | null
          private_verification: string | null
          revision: number
          search_document: unknown
          status: Database["public"]["Enums"]["report_status"]
          title: string
          type: Database["public"]["Enums"]["report_type"]
          updated_at: string
          zone_label: string
          zone_lat: number | null
          zone_lng: number | null
          zone_location: unknown
        }
        SetofOptions: {
          from: "*"
          to: "reports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decide_match: {
        Args: {
          p_actor_id: string
          p_decision: Database["public"]["Enums"]["decision"]
          p_match_id: string
        }
        Returns: {
          created_at: string
          found_confirmed_at: string | null
          found_decision: Database["public"]["Enums"]["decision"]
          found_owner_id: string
          found_report_id: string
          found_revision: number
          id: string
          lost_confirmed_at: string | null
          lost_decision: Database["public"]["Enums"]["decision"]
          lost_owner_id: string
          lost_report_id: string
          lost_revision: number
          reasons: NonNullable<Json>
          score: number
          score_components: NonNullable<Json>
          status: Database["public"]["Enums"]["match_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_report: {
        Args: {
          p_actor_id: string
          p_expected_revision: number
          p_payload: Json
          p_photo_path: string
          p_report_id: string
        }
        Returns: {
          brand: string | null
          category: Database["public"]["Enums"]["category"]
          colors: string[]
          created_at: string
          description: string
          event_date: string
          id: string
          owner_id: string
          photo_consent: boolean
          photo_path: string | null
          private_verification: string | null
          revision: number
          search_document: unknown
          status: Database["public"]["Enums"]["report_status"]
          title: string
          type: Database["public"]["Enums"]["report_type"]
          updated_at: string
          zone_label: string
          zone_lat: number | null
          zone_lng: number | null
          zone_location: unknown
        }
        SetofOptions: {
          from: "*"
          to: "reports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fail_analysis: {
        Args: {
          p_error_code: string
          p_report_id: string
          p_revision: number
          p_token: string
        }
        Returns: boolean
      }
      finish_analysis_and_match: {
        Args: {
          p_attributes: Json
          p_embedding: string
          p_mode: string
          p_model: string
          p_report_id: string
          p_revision: number
          p_token: string
        }
        Returns: number
      }
      lock_findit_workflow: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      notify_findit: {
        Args: {
          p_dedupe_id: string
          p_entity_id: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user_id: string
        }
        Returns: undefined
      }
      participating_match: {
        Args: { p_actor_id: string; p_match_id: string }
        Returns: {
          created_at: string
          found_confirmed_at: string | null
          found_decision: Database["public"]["Enums"]["decision"]
          found_owner_id: string
          found_report_id: string
          found_revision: number
          id: string
          lost_confirmed_at: string | null
          lost_decision: Database["public"]["Enums"]["decision"]
          lost_owner_id: string
          lost_report_id: string
          lost_revision: number
          reasons: NonNullable<Json>
          score: number
          score_components: NonNullable<Json>
          status: Database["public"]["Enums"]["match_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      report_draft: {
        Args: { p_payload: Json; p_photo_path: string }
        Returns: {
          brand: string | null
          category: Database["public"]["Enums"]["category"]
          colors: string[]
          created_at: string
          description: string
          event_date: string
          id: string
          owner_id: string
          photo_consent: boolean
          photo_path: string | null
          private_verification: string | null
          revision: number
          search_document: unknown
          status: Database["public"]["Enums"]["report_status"]
          title: string
          type: Database["public"]["Enums"]["report_type"]
          updated_at: string
          zone_label: string
          zone_lat: number | null
          zone_lng: number | null
          zone_location: unknown
        }
        SetofOptions: {
          from: "*"
          to: "reports"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_message: {
        Args: {
          p_actor_id: string
          p_body: string
          p_client_message_id: string
          p_conversation_id: string
        }
        Returns: {
          body: string
          client_message_id: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        SetofOptions: {
          from: "*"
          to: "messages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      category:
        | "electronics"
        | "keys"
        | "bags"
        | "wallets"
        | "clothing"
        | "accessories"
        | "documents"
        | "other"
      decision: "pending" | "accepted" | "rejected"
      match_status:
        | "suggested"
        | "connected"
        | "dismissed"
        | "resolved"
        | "expired"
      notification_type:
        | "match_suggested"
        | "match_connected"
        | "message"
        | "recovery_requested"
        | "recovered"
      processing_status: "pending" | "processing" | "ready" | "failed"
      report_status: "active" | "recovered" | "archived"
      report_type: "lost" | "found"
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
      category: [
        "electronics",
        "keys",
        "bags",
        "wallets",
        "clothing",
        "accessories",
        "documents",
        "other",
      ],
      decision: ["pending", "accepted", "rejected"],
      match_status: [
        "suggested",
        "connected",
        "dismissed",
        "resolved",
        "expired",
      ],
      notification_type: [
        "match_suggested",
        "match_connected",
        "message",
        "recovery_requested",
        "recovered",
      ],
      processing_status: ["pending", "processing", "ready", "failed"],
      report_status: ["active", "recovered", "archived"],
      report_type: ["lost", "found"],
    },
  },
} as const

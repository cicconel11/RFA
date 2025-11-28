export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      class_actions: {
        Row: {
          id: string;
          slug: string;
          name: string;
          short_summary: string;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          short_summary: string;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          short_summary?: string;
          created_at?: string | null;
        };
      };
      class_action_docs: {
        Row: {
          id: string;
          class_action_id: string | null;
          chunk_index: number;
          content: string;
          embedding: number[] | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          class_action_id?: string | null;
          chunk_index: number;
          content: string;
          embedding?: number[] | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          class_action_id?: string | null;
          chunk_index?: number;
          content?: string;
          embedding?: number[] | null;
          created_at?: string | null;
        };
      };
      class_action_personas: {
        Row: {
          id: string;
          class_action_id: string;
          summary: string;
          persona_json: Json;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id?: string;
          class_action_id: string;
          summary: string;
          persona_json: Json;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          class_action_id?: string;
          summary?: string;
          persona_json?: Json;
          created_at?: string | null;
          updated_at?: string | null;
        };
      };
      leads: {
        Row: {
          id: string;
          class_action_id: string | null;
          apollo_company_id: string | null;
          apollo_person_id: string | null;
          company_name: string;
          company_domain: string | null;
          contact_name: string;
          contact_title: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          contact_linkedin: string | null;
          justification: string;
          opt_out_risk: number | null;
          raw_apollo_payload: Json | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          class_action_id?: string | null;
          apollo_company_id?: string | null;
          apollo_person_id?: string | null;
          company_name: string;
          company_domain?: string | null;
          contact_name: string;
          contact_title?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          contact_linkedin?: string | null;
          justification: string;
          opt_out_risk?: number | null;
          raw_apollo_payload?: Json | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          class_action_id?: string | null;
          apollo_company_id?: string | null;
          apollo_person_id?: string | null;
          company_name?: string;
          company_domain?: string | null;
          contact_name?: string;
          contact_title?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          contact_linkedin?: string | null;
          justification?: string;
          opt_out_risk?: number | null;
          raw_apollo_payload?: Json | null;
          created_at?: string | null;
        };
      };
    };
  };
}

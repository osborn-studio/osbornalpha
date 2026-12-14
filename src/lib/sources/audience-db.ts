import type {Audience} from './catalog';

export type SourceAudienceRow = {source: string; audience: Audience};
export type AudienceDatabase = {
  public: {
    Tables: {source_audience: {Row: SourceAudienceRow; Insert: never; Update: never; Relationships: []}};
    Views: Record<string, never>;
    Functions: {
      may_serve_source: {Args: {p_source: string | null}; Returns: boolean};
      allowed_sources: {Args: Record<string,never>; Returns: string[]};
      source_is_admin: {Args: Record<string,never>; Returns: boolean};
      source_uuid: {Args: {p_id: string | null}; Returns: string | null};
    };
  };
};

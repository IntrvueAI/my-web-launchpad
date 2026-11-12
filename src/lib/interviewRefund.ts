import { supabase } from "@/integrations/supabase/client";

/**
 * Whether an interview's credits were returned automatically (it never reached Clara, or ended
 * within its first 15 seconds).
 * Medicine refunds are rows in medicine_credit_ledger; 11+ charges record refunded_at. Both are
 * readable by their owner. Returns false when nothing was charged (free, guest or administrator).
 */
export async function interviewWasRefunded(sessionId: string, medicine: boolean): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    if (medicine) {
      const { data } = await db.from("medicine_credit_ledger").select("id").eq("session_id", sessionId).eq("reason", "refund").limit(1);
      return Array.isArray(data) && data.length > 0;
    }
    const { data } = await db.from("school_credit_charges").select("refunded_at").eq("session_id", sessionId).limit(1);
    return Array.isArray(data) && !!data[0]?.refunded_at;
  } catch {
    return false;
  }
}

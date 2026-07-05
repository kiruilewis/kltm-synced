// Drop-in replacement for window.storage, backed by Supabase Postgres so
// data syncs across every device the user logs into. Same async shape
// (get/set/delete/list) as the original, so KLTMApp.jsx needs no changes.
//
// This must only be installed AFTER a user is authenticated — see
// AuthGate.jsx, which calls `initStorage(userId)` on successful login.

import { supabase } from "./supabaseClient.js";

let currentUserId = null;

export function initStorage(userId) {
  currentUserId = userId;
}

function requireUser() {
  if (!currentUserId) {
    throw new Error("storage used before login — this should not happen");
  }
  return currentUserId;
}

export const storage = {
  async get(key) {
    const userId = requireUser();
    const { data, error } = await supabase
      .from("kltm_data")
      .select("value")
      .eq("user_id", userId)
      .eq("key", key)
      .maybeSingle();
    if (error) {
      console.error("storage.get failed", error);
      throw error;
    }
    if (!data) return null;
    return { key, value: data.value, shared: false };
  },

  async set(key, value) {
    const userId = requireUser();
    const { error } = await supabase
      .from("kltm_data")
      .upsert(
        { user_id: userId, key, value, updated_at: new Date().toISOString() },
        { onConflict: "user_id,key" }
      );
    if (error) {
      console.error("storage.set failed", error);
      return null;
    }
    return { key, value, shared: false };
  },

  async delete(key) {
    const userId = requireUser();
    const { error } = await supabase
      .from("kltm_data")
      .delete()
      .eq("user_id", userId)
      .eq("key", key);
    if (error) {
      console.error("storage.delete failed", error);
      return null;
    }
    return { key, deleted: true, shared: false };
  },

  async list(prefix = "") {
    const userId = requireUser();
    const { data, error } = await supabase
      .from("kltm_data")
      .select("key")
      .eq("user_id", userId)
      .like("key", `${prefix}%`);
    if (error) {
      console.error("storage.list failed", error);
      return null;
    }
    return { keys: data.map((d) => d.key), prefix, shared: false };
  },
};

if (typeof window !== "undefined") {
  window.storage = storage;
}

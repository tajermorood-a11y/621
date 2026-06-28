// src/api/predictionsApi.js — v6.2.1

import { supabase } from "./supabaseClient";

// ── تسجيل الدخول ──────────────────────────────────────────
export async function loginPredictionUser(username, password) {
  const { data, error } = await supabase
    .from("prediction_users")
    .select("*")
    .eq("username", username.trim())
    .eq("password_hash", password)
    .single();

  if (error || !data) throw new Error("اسم المستخدم أو كلمة المرور غير صحيحة");

  const { data: ranked } = await supabase
    .from("prediction_leaderboard")
    .select("rank")
    .eq("id", data.id)
    .single();

  return { ...data, rank: ranked?.rank ?? null };
}

// ── إنشاء حساب جديد ───────────────────────────────────────
export async function registerPredictionUser(username, password, displayName) {
  const { data: existing } = await supabase
    .from("prediction_users")
    .select("id")
    .eq("username", username.trim())
    .maybeSingle();

  if (existing) throw new Error("اسم المستخدم مأخوذ، جرب اسماً آخر");

  const { data, error } = await supabase
    .from("prediction_users")
    .insert({
      username:      username.trim(),
      password_hash: password,
      display_name:  displayName.trim() || username.trim(),
      total_points:  0,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

// ── جلب مباريات اليوم ─────────────────────────────────────
export async function fetchTodayMatches() {
  const today = new Date().toISOString().split("T")[0];
  const { data, error } = await supabase
    .from("matches")
    .select("*")
    .eq("match_date", today)
    .order("match_time", { ascending: true });

  if (error) throw new Error(error.message);
  return data;
}

// ── جلب توقعات مستخدم لليوم (map: match_id → prediction) ─
export async function fetchUserPredictions(userId) {
  const today = new Date().toISOString().split("T")[0];
  const { data, error } = await supabase
    .from("predictions")
    .select("*, matches!inner(match_date)")
    .eq("user_id", userId)
    .eq("matches.match_date", today);

  if (error) throw new Error(error.message);
  const map = {};
  (data || []).forEach((p) => { map[p.match_id] = p; });
  return map;
}

// ── حفظ توقع (مرة واحدة فقط — لا تعديل) ────────────────
export async function savePrediction(userId, matchId, homeGoals, awayGoals) {
  // تحقق من lock_time و status
  const { data: match } = await supabase
    .from("matches")
    .select("lock_time, status")
    .eq("id", matchId)
    .single();

  if (match?.status === "finished")
    throw new Error("انتهت المباراة، لا يمكن التوقع");

  if (match?.lock_time && new Date() >= new Date(match.lock_time))
    throw new Error("انتهى وقت التوقع لهذه المباراة ⏰");

  // منع التعديل — إذا موجود توقع مسبق
  const { data: existing } = await supabase
    .from("predictions")
    .select("id")
    .eq("user_id", userId)
    .eq("match_id", matchId)
    .maybeSingle();

  if (existing) throw new Error("لقد سجّلت توقعك مسبقاً ولا يمكن التعديل ✋");

  const { data, error } = await supabase
    .from("predictions")
    .insert({
      user_id:        userId,
      match_id:       matchId,
      predicted_home: homeGoals,
      predicted_away: awayGoals,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

// ── جلب النقاط والترتيب الحالي ───────────────────────────
export async function fetchUserRank(userId) {
  const { data } = await supabase
    .from("prediction_leaderboard")
    .select("rank, total_points")
    .eq("id", userId)
    .single();
  return data;
}

// ── Leaderboard ────────────────────────────────────────────
export async function fetchLeaderboard() {
  const { data, error } = await supabase
    .from("prediction_leaderboard")
    .select("id, display_name, username, total_points, rank")
    .order("rank", { ascending: true });
  if (error) throw new Error(error.message);
  return data;
}

// ── إضافة صديق للتحدي ─────────────────────────────────────
export async function addFriendChallenge(userId, friendUsername) {
  const { data: friend, error: fErr } = await supabase
    .from("prediction_users")
    .select("id, display_name, username, total_points, rank")
    .eq("username", friendUsername.trim())
    .single();

  if (fErr || !friend) throw new Error("المستخدم غير موجود");
  if (friend.id === userId) throw new Error("لا تستطيع تحدي نفسك");

  const { error } = await supabase
    .from("friend_challenges")
    .upsert(
      { user_id: userId, friend_id: friend.id },
      { onConflict: "user_id,friend_id" }
    );

  if (error) throw new Error(error.message);
  return friend;
}

// ── جلب قائمة المنافسين ───────────────────────────────────
export async function fetchFriendChallenges(userId) {
  const { data, error } = await supabase
    .from("friend_challenges")
    .select("friend_id, prediction_users!friend_id(id, display_name, username, total_points, rank)")
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
  return (data || []).map((r) => r.prediction_users);
}

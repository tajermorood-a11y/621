// src/screens/PredictionsScreen.js — v6.2.1
// قائمة المباريات — الضغط على مباراة يفتح MatchPredictScreen

import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, FlatList, ActivityIndicator,
  Alert, StyleSheet, TouchableOpacity, RefreshControl,
  SafeAreaView, Modal, Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts, spacing, radius } from "../theme/colors";
import { fetchTodayMatches, fetchUserPredictions, fetchUserRank } from "../api/predictionsApi";
import { loadPredictionSession, clearPredictionSession, savePredictionSession } from "../services/predictionAuth";
import PredictionLoginScreen from "./PredictionLoginScreen";

// ── كارد مباراة بسيط في القائمة ─────────────────────────
function MatchRow({ match, prediction, onPress }) {
  const isLocked = match.status === "finished" ||
    (match.lock_time && new Date() >= new Date(match.lock_time));

  const hasPred = !!prediction;
  const pts     = prediction?.points_earned;

  return (
    <TouchableOpacity style={styles.matchRow} onPress={onPress} activeOpacity={0.8}>
      {/* Right: home team */}
      <View style={styles.teamSide}>
        {match.home_logo ? (
          <Image source={{ uri: match.home_logo }} style={styles.flag} resizeMode="contain" />
        ) : (
          <View style={[styles.flag, styles.flagFallback]}>
            <Text style={styles.flagLetter}>{match.home_team?.[0]}</Text>
          </View>
        )}
        <Text style={styles.teamName} numberOfLines={1}>{match.home_team}</Text>
      </View>

      {/* Center */}
      <View style={styles.matchCenter}>
        {match.status === "finished" && match.home_score != null ? (
          <Text style={styles.finalScore}>{match.home_score}-{match.away_score}</Text>
        ) : (
          <Text style={styles.matchTime}>{match.match_time}</Text>
        )}
        {/* Status pill */}
        <View style={[
          styles.statusPill,
          match.status === "live"     && styles.pillLive,
          match.status === "finished" && styles.pillDone,
          isLocked && match.status === "upcoming" && styles.pillLocked,
        ]}>
          <Text style={styles.statusText}>
            {match.status === "live"     ? "🔴 مباشر"
           : match.status === "finished" ? "انتهت"
           : isLocked                    ? "⏰ مقفول"
           : "قادمة"}
          </Text>
        </View>
      </View>

      {/* Left: away team */}
      <View style={styles.teamSide}>
        {match.away_logo ? (
          <Image source={{ uri: match.away_logo }} style={styles.flag} resizeMode="contain" />
        ) : (
          <View style={[styles.flag, styles.flagFallback]}>
            <Text style={styles.flagLetter}>{match.away_team?.[0]}</Text>
          </View>
        )}
        <Text style={styles.teamName} numberOfLines={1}>{match.away_team}</Text>
      </View>

      {/* Prediction badge */}
      <View style={styles.predBadge}>
        {hasPred ? (
          pts != null ? (
            <View style={[
              styles.ptsPill,
              pts === 25 && styles.ptsGold,
              pts === 5  && styles.ptsSilver,
              pts === 1  && styles.ptsBronze,
            ]}>
              <Text style={styles.ptsPillText}>+{pts}</Text>
            </View>
          ) : (
            <View style={styles.savedPill}>
              <Text style={styles.savedPillText}>{prediction.predicted_home}-{prediction.predicted_away} ✓</Text>
            </View>
          )
        ) : (
          !isLocked && <Text style={styles.tapHint}>اضغط للتوقع</Text>
        )}
      </View>
    </TouchableOpacity>
  );
}

// ── الشاشة الرئيسية ───────────────────────────────────────
export default function PredictionsScreen({ navigation }) {
  const insets = useSafeAreaInsets();

  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeMsg,  setWelcomeMsg]  = useState("");

  const [matches,    setMatches]    = useState([]);
  const [predictions,setPredictions]= useState({});
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // تحقق من الجلسة
  useEffect(() => {
    loadPredictionSession().then((user) => {
      setCurrentUser(user);
      setAuthLoading(false);
      if (user?.show_welcome && user?.welcome_message) {
        setWelcomeMsg(user.welcome_message);
        setShowWelcome(true);
      }
    });
  }, []);

  // تحميل البيانات
  const loadData = useCallback(async (isRefresh = false) => {
    if (!currentUser) return;
    try {
      if (isRefresh) setRefreshing(true);
      const [todayMatches, userPreds, ranked] = await Promise.all([
        fetchTodayMatches(),
        fetchUserPredictions(currentUser.id),
        fetchUserRank(currentUser.id),
      ]);
      setMatches(todayMatches);
      setPredictions(userPreds);
      if (ranked) {
        const updated = { ...currentUser, rank: ranked.rank, total_points: ranked.total_points };
        setCurrentUser(updated);
        await savePredictionSession(updated);
      }
    } catch (e) {
      Alert.alert("خطأ", "تعذّر تحميل المباريات.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser) { setLoading(true); loadData(); }
  }, [currentUser?.id]);

  // تحديث عند الرجوع من MatchPredictScreen
  useEffect(() => {
    const unsubscribe = navigation.addListener("focus", () => {
      if (currentUser) loadData();
    });
    return unsubscribe;
  }, [navigation, currentUser?.id]);

  const handleLogout = () => {
    Alert.alert("تسجيل الخروج", "هل تريد الخروج؟", [
      { text: "إلغاء", style: "cancel" },
      { text: "خروج", style: "destructive", onPress: async () => {
        await clearPredictionSession();
        setCurrentUser(null); setMatches([]); setPredictions({});
      }},
    ]);
  };

  // ── Guards ────────────────────────────────────────────────
  if (authLoading) return <View style={styles.centered}><ActivityIndicator size="large" color={colors.primary} /></View>;
  if (!currentUser) return <PredictionLoginScreen onLoginSuccess={setCurrentUser} />;
  if (loading) return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.loadingText}>جاري التحميل...</Text>
    </View>
  );

  const buildItems = () => {
    const items = [{ key: "header", type: "header" }];
    if (matches.length === 0) {
      items.push({ key: "empty", type: "empty" });
    } else {
      matches.forEach(m => items.push({ key: `m-${m.id}`, type: "match", match: m }));
    }
    return items;
  };

  const renderItem = ({ item }) => {
    switch (item.type) {
      case "header":
        return (
          <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
            {/* Top row */}
            <View style={styles.headerTop}>
              <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
                <Text style={styles.logoutText}>خروج</Text>
              </TouchableOpacity>
              <Text style={styles.screenTitle}>قسم التوقعات 🏆</Text>
              <View style={styles.headerBtns}>
                <TouchableOpacity
                  style={styles.rivalsBtn}
                  onPress={() => navigation.navigate("Rivals", { currentUser })}
                >
                  <Text style={styles.rivalsBtnText}>⚔️ منافسون</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.leaderBtn}
                  onPress={() => navigation.navigate("Leaderboard", { currentUser })}
                >
                  <Text style={styles.leaderBtnText}>🏅 متصدرون</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* User card */}
            <View style={styles.userCard}>
              <View style={styles.userRight}>
                <Text style={styles.userName}>{currentUser.display_name}</Text>
                <Text style={styles.userSub}>
                  {currentUser.rank ? `#${currentUser.rank} في الصدارة` : `@${currentUser.username}`}
                </Text>
              </View>
              <View style={styles.pointsBox}>
                <Text style={styles.pointsNum}>{currentUser.total_points}</Text>
                <Text style={styles.pointsLabel}>نقطة</Text>
              </View>
            </View>

            <Text style={styles.dateLabel}>
              مباريات اليوم — {new Date().toLocaleDateString("ar-IQ", { weekday: "long", day: "numeric", month: "long" })}
            </Text>
          </View>
        );

      case "match":
        return (
          <MatchRow
            match={item.match}
            prediction={predictions[item.match.id] || null}
            onPress={() => navigation.navigate("MatchPredict", {
              match: item.match,
              currentUser,
              existingPrediction: predictions[item.match.id] || null,
            })}
          />
        );

      case "empty":
        return (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>📅</Text>
            <Text style={styles.emptyText}>لا توجد مباريات مجدولة اليوم</Text>
          </View>
        );

      default: return null;
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Welcome Modal */}
      <Modal visible={showWelcome} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalEmoji}>🏆</Text>
            <Text style={styles.modalText}>{welcomeMsg}</Text>
            <TouchableOpacity style={styles.modalBtn} onPress={() => setShowWelcome(false)}>
              <Text style={styles.modalBtnText}>شكراً ✨</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <FlatList
        data={buildItems()}
        keyExtractor={item => item.key}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor={colors.primary} />}
        ListFooterComponent={<View style={{ height: insets.bottom + 24 }} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:        { flex: 1, backgroundColor: colors.background },
  centered:    { flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center", gap: spacing.md },
  loadingText: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 14 },

  header:      { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  headerTop:   { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.lg },
  screenTitle: { color: colors.foreground, fontFamily: fonts.black, fontSize: 20 },
  headerBtns:  { flexDirection: "row", gap: spacing.xs },

  logoutBtn:  { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  logoutText: { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 12 },

  leaderBtn:     { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.md, backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primary },
  leaderBtnText: { color: colors.primary, fontFamily: fonts.bold, fontSize: 11 },

  rivalsBtn:     { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.md, backgroundColor: "#EF444420", borderWidth: 1, borderColor: colors.live },
  rivalsBtnText: { color: colors.live, fontFamily: fonts.bold, fontSize: 11 },

  userCard:    { backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.lg, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg },
  userRight:   { alignItems: "flex-end" },
  userName:    { color: colors.foreground, fontFamily: fonts.bold, fontSize: 18 },
  userSub:     { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 13, marginTop: 2 },
  pointsBox:   { backgroundColor: colors.primaryLight, borderRadius: radius.lg, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, alignItems: "center" },
  pointsNum:   { color: colors.primary, fontFamily: fonts.black, fontSize: 28 },
  pointsLabel: { color: colors.primary, fontFamily: fonts.medium, fontSize: 12 },
  dateLabel:   { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 13, textAlign: "right", marginBottom: spacing.sm },

  // Match row
  matchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  teamSide:    { flex: 1, alignItems: "center", gap: spacing.xs },
  flag:        { width: 44, height: 32 },
  flagFallback:{ backgroundColor: colors.secondary, borderRadius: radius.sm, justifyContent: "center", alignItems: "center" },
  flagLetter:  { color: colors.foreground, fontFamily: fonts.bold, fontSize: 16 },
  teamName:    { color: colors.foreground, fontFamily: fonts.medium, fontSize: 11, textAlign: "center" },

  matchCenter: { alignItems: "center", minWidth: 70, gap: 4 },
  finalScore:  { color: colors.foreground, fontFamily: fonts.black, fontSize: 20 },
  matchTime:   { color: colors.foreground, fontFamily: fonts.bold, fontSize: 14 },

  statusPill:   { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.full, backgroundColor: colors.secondary },
  pillLive:     { backgroundColor: "#EF444420" },
  pillDone:     { backgroundColor: colors.secondary },
  pillLocked:   { backgroundColor: "#F59E0B20" },
  statusText:   { color: colors.mutedForeground, fontFamily: fonts.medium, fontSize: 10 },

  predBadge:    { position: "absolute", bottom: 6, right: spacing.md },
  savedPill:    { backgroundColor: colors.accentLight, borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 2 },
  savedPillText:{ color: colors.accent, fontFamily: fonts.bold, fontSize: 10 },
  tapHint:      { color: colors.primary, fontFamily: fonts.regular, fontSize: 10 },
  ptsPill:      { borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: colors.secondary },
  ptsGold:      { backgroundColor: "#F59E0B33" },
  ptsSilver:    { backgroundColor: "#6B728033" },
  ptsBronze:    { backgroundColor: "#92400E33" },
  ptsPillText:  { color: colors.foreground, fontFamily: fonts.bold, fontSize: 10 },

  empty:     { alignItems: "center", paddingVertical: 60, gap: spacing.md },
  emptyIcon: { fontSize: 48 },
  emptyText: { color: colors.mutedForeground, fontFamily: fonts.regular, fontSize: 16 },

  // Welcome Modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "center", alignItems: "center", padding: spacing.xl },
  modalCard:    { backgroundColor: colors.card, borderRadius: radius.xl, padding: spacing.xxl, alignItems: "center", borderWidth: 1, borderColor: colors.gold, width: "100%", gap: spacing.lg },
  modalEmoji:   { fontSize: 64 },
  modalText:    { color: colors.foreground, fontFamily: fonts.bold, fontSize: 16, textAlign: "center", lineHeight: 28 },
  modalBtn:     { backgroundColor: colors.gold, borderRadius: radius.lg, paddingHorizontal: spacing.xxl, paddingVertical: spacing.md },
  modalBtnText: { color: "#000", fontFamily: fonts.black, fontSize: 16 },
});

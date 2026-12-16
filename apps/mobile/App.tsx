import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ActivityLevel, Goal, Sex } from '../../packages/domain/src/index';
import {
  buildDayView,
  menuSuggestions,
  todayKey,
  type MealLabel,
  type MealRecord,
  type Profile,
} from './src/model';

const STORAGE_KEY = 'two-kki:v1';
const COLORS = {
  bg: '#FAF7F2', surface: '#FFFFFF', ink: '#23201B', sub: '#6E675C',
  line: '#E3DCD0', green: '#315C46', greenSoft: '#E7EFE8', orange: '#C75B2B',
};
const ACTIVITY_OPTIONS: Array<{ value: ActivityLevel; label: string }> = [
  { value: 'sedentary', label: '주로 앉아서' },
  { value: 'light', label: '가볍게 움직여요' },
  { value: 'moderate', label: '보통으로 활동해요' },
  { value: 'active', label: '많이 움직여요' },
  { value: 'athlete', label: '운동선수 수준' },
];
const GOAL_OPTIONS: Array<{ value: Goal; label: string }> = [
  { value: 'lose', label: '감량' },
  { value: 'maintain', label: '유지' },
  { value: 'gain', label: '증량' },
];
const MEAL_LABELS: MealLabel[] = ['아침', '점심', '저녁', '간식'];

interface StoredState { profile: Profile | null; records: MealRecord[] }

function Chips<T extends string>({ options, value, onChange }: {
  options: Array<{ value: T; label: string }>; value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.chipRow}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="button"
            accessibilityState={{ selected }} onPress={() => onChange(option.value)}
            style={[styles.chip, selected && styles.chipSelected]}>
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function NumberField({ label, value, onChange, suffix }: {
  label: string; value: string; onChange: (v: string) => void; suffix: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput value={value} keyboardType="decimal-pad" style={styles.input}
          accessibilityLabel={label}
          onChangeText={(text) => onChange(text.replace(/[^0-9.]/g, ''))} />
        <Text style={styles.suffix}>{suffix}</Text>
      </View>
    </View>
  );
}

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [records, setRecords] = useState<MealRecord[]>([]);
  const [editingProfile, setEditingProfile] = useState(false);
  const [sex, setSex] = useState<Sex>('female');
  const [age, setAge] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState<ActivityLevel>('light');
  const [goal, setGoal] = useState<Goal>('lose');
  const [resistance, setResistance] = useState(false);
  const [mealLabel, setMealLabel] = useState<MealLabel>('아침');
  const [mealName, setMealName] = useState('');
  const [mealKcal, setMealKcal] = useState('');
  const [mealProtein, setMealProtein] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const stored = JSON.parse(raw) as StoredState;
          setProfile(stored.profile);
          setRecords(stored.records ?? []);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const stored: StoredState = { profile, records };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored)).catch(() => undefined);
  }, [loaded, profile, records]);

  const dateKey = todayKey();
  const todayRecords = useMemo(
    () => records.filter((r) => r.dateKey === dateKey).sort((a, b) => a.createdAt - b.createdAt),
    [records, dateKey],
  );
  const view = useMemo(
    () => (profile ? buildDayView(profile, records, dateKey) : null),
    [profile, records, dateKey],
  );

  const saveProfile = () => {
    const ageYears = Number(age); const heightCm = Number(height); const weightKg = Number(weight);
    if (!(ageYears > 0 && heightCm > 0 && weightKg > 0)) {
      setFormError('나이·키·몸무게를 숫자로 입력해 주세요.'); return;
    }
    setFormError('');
    setProfile({ sex, ageYears, heightCm, weightKg, activityLevel: activity, goal, resistanceTraining: resistance });
    setEditingProfile(false);
  };

  const startEditProfile = () => {
    if (!profile) return;
    setSex(profile.sex); setAge(String(profile.ageYears)); setHeight(String(profile.heightCm));
    setWeight(String(profile.weightKg)); setActivity(profile.activityLevel); setGoal(profile.goal);
    setResistance(profile.resistanceTraining); setEditingProfile(true);
  };

  const addRecord = () => {
    const kcal = Number(mealKcal); const proteinG = Number(mealProtein || '0');
    if (!mealName.trim() || !(kcal > 0)) {
      setFormError('음식 이름과 칼로리를 입력해 주세요.'); return;
    }
    setFormError('');
    setRecords((prev) => [...prev, {
      id: `${Date.now()}`, label: mealLabel, name: mealName.trim(),
      kcal: Math.round(kcal), proteinG: Math.round(proteinG), dateKey, createdAt: Date.now(),
    }]);
    setMealName(''); setMealKcal(''); setMealProtein('');
    const order: MealLabel[] = ['아침', '점심', '저녁'];
    const idx = order.indexOf(mealLabel);
    if (idx >= 0 && idx < order.length - 1) setMealLabel(order[idx + 1]);
  };

  if (!loaded) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.sub}>기록을 불러오고 있어요…</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!profile || editingProfile) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.brand}>다음두끼</Text>
        <Text style={styles.title}>먹은 것을 기록하면,{'\n'}다음 두 끼니가 다시 계산돼요</Text>
        <Text style={styles.sub}>먼저 하루 목표를 계산할 정보만 알려주세요. 기록은 이 기기에만 저장돼요.</Text>
        <Text style={styles.sectionLabel}>성별</Text>
        <Chips options={[{ value: 'female' as Sex, label: '여성' }, { value: 'male' as Sex, label: '남성' }]}
          value={sex} onChange={setSex} />
        <View style={styles.fieldRow}>
          <NumberField label="나이" value={age} onChange={setAge} suffix="세" />
          <NumberField label="키" value={height} onChange={setHeight} suffix="cm" />
          <NumberField label="몸무게" value={weight} onChange={setWeight} suffix="kg" />
        </View>
        <Text style={styles.sectionLabel}>평소 활동량</Text>
        <Chips options={ACTIVITY_OPTIONS} value={activity} onChange={setActivity} />
        <Text style={styles.sectionLabel}>목표</Text>
        <Chips options={GOAL_OPTIONS} value={goal} onChange={setGoal} />
        <Text style={styles.sectionLabel}>근력운동을 하나요?</Text>
        <Chips options={[{ value: 'yes', label: '해요' }, { value: 'no', label: '안 해요' }]}
          value={resistance ? 'yes' : 'no'} onChange={(v) => setResistance(v === 'yes')} />
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Pressable accessibilityRole="button" onPress={saveProfile} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>하루 목표 계산하기</Text>
        </Pressable>
        <StatusBar style="dark" />
      </ScrollView>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Text style={styles.brand}>다음두끼</Text>
          <Pressable accessibilityRole="button" onPress={startEditProfile} style={styles.textButton}>
            <Text style={styles.textButtonLabel}>내 정보 수정</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>오늘의 끼니</Text>
        {view ? (
          <Text style={styles.sub}>
            하루 목표 약 {view.targetKcal.toLocaleString()}kcal · 단백질 {view.proteinG}g
            {view.floorApplied ? ' (안전 하한 적용)' : ''} · 지금까지 {view.consumedKcal.toLocaleString()}kcal · 단백질 {view.consumedProteinG}g
          </Text>
        ) : null}

        <View style={styles.timeline}>
          {todayRecords.length === 0 ? (
            <Text style={styles.empty}>아직 오늘 기록이 없어요. 첫 끼니를 기록하면 다음 두 끼니가 계산돼요.</Text>
          ) : todayRecords.map((record) => (
            <View key={record.id} style={styles.recordRow}>
              <View style={styles.dot} />
              <View style={styles.recordBody}>
                <Text style={styles.recordTitle}>{record.label} · {record.name}</Text>
                <Text style={styles.sub}>{record.kcal.toLocaleString()}kcal · 단백질 {record.proteinG}g</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`${record.name} 기록 삭제`}
                onPress={() => setRecords((prev) => prev.filter((r) => r.id !== record.id))}
                style={styles.textButton}>
                <Text style={styles.deleteLabel}>삭제</Text>
              </Pressable>
            </View>
          ))}
        </View>

        {todayRecords.length > 0 ? (
          <Text style={styles.recalcNote}>이 기록을 반영해 다음 두 끼니를 다시 계산했어요.</Text>
        ) : null}

        {view?.plan.meals.map((meal, index) => (
          <View key={meal.id} style={[styles.card, index === 0 && styles.cardPrimary]}>
            <Text style={styles.cardLabel}>{index === 0 ? '다음 끼니' : '그다음 끼니'}</Text>
            <Text style={styles.cardTitle}>{meal.label}</Text>
            <Text style={styles.cardKcal}>
              약 {meal.kcalRange.min.toLocaleString()}–{meal.kcalRange.max.toLocaleString()}kcal
              <Text style={styles.cardProtein}> · 단백질 {meal.proteinG}g</Text>
            </Text>
            <Text style={styles.sub}>
              {meal.deltaKcal !== 0
                ? `평소보다 ${Math.abs(meal.deltaKcal)}kcal ${meal.deltaKcal < 0 ? '가볍게' : '넉넉하게'} 잡았어요. 끼니 자체는 그대로 있어요.`
                : '평소 범위로 잡았어요.'}
            </Text>
            {menuSuggestions(meal.kcal, meal.proteinG).map((menu) => (
              <Text key={menu} style={styles.menu}>· {menu}</Text>
            ))}
          </View>
        ))}

        {view ? (
          <Text style={styles.footnote}>
            간식 예약 {view.plan.snackReserveKcal}kcal
            {view.plan.snackSuggestionKcal > 0
              ? ` · 오늘은 간식으로 ${view.plan.snackSuggestionKcal}kcal 정도 더 먹어도 괜찮아요` : ''}
            {'\n'}기초대사량 추정 약 {view.bmrKcal.toLocaleString()}kcal · 유지 칼로리 추정 약 {view.maintenanceKcal.toLocaleString()}kcal. 추정값이라 기록이 쌓이면 조정돼요.
          </Text>
        ) : null}

        <Text style={styles.sectionLabel}>끼니 기록하기</Text>
        <Chips options={MEAL_LABELS.map((label) => ({ value: label, label }))}
          value={mealLabel} onChange={setMealLabel} />
        <TextInput value={mealName} onChangeText={setMealName}
          placeholder="음식 이름 (예: 김치찌개 정식)" placeholderTextColor={COLORS.sub}
          style={styles.textInput} accessibilityLabel="음식 이름" />
        <View style={styles.fieldRow}>
          <NumberField label="칼로리" value={mealKcal} onChange={setMealKcal} suffix="kcal" />
          <NumberField label="단백질" value={mealProtein} onChange={setMealProtein} suffix="g" />
        </View>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Pressable accessibilityRole="button" onPress={addRecord} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>기록하고 다음 두 끼니 계산하기</Text>
        </Pressable>
      </ScrollView>
      <StatusBar style="dark" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, paddingTop: 56, paddingBottom: 40, maxWidth: 560, width: '100%', alignSelf: 'center' },
  brand: { fontSize: 15, fontWeight: '700', color: COLORS.green, letterSpacing: 0.5 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.ink, marginTop: 8, lineHeight: 36 },
  sub: { fontSize: 14, color: COLORS.sub, marginTop: 6, lineHeight: 20 },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: COLORS.ink, marginTop: 22, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontSize: 15, color: COLORS.ink },
  chipTextSelected: { color: '#FFFFFF', fontWeight: '700' },
  fieldRow: { flexDirection: 'row', gap: 12, marginTop: 6 },
  field: { flex: 1, minWidth: 0 },
  fieldLabel: { fontSize: 13, color: COLORS.sub, marginBottom: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, backgroundColor: COLORS.surface, paddingHorizontal: 12 },
  input: { flex: 1, minWidth: 0, fontSize: 17, color: COLORS.ink, minHeight: 48 },
  suffix: { fontSize: 13, color: COLORS.sub },
  textInput: { minHeight: 52, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12, backgroundColor: COLORS.surface, paddingHorizontal: 14, fontSize: 16, color: COLORS.ink, marginTop: 12 },
  primaryButton: { minHeight: 56, borderRadius: 14, backgroundColor: COLORS.green, alignItems: 'center', justifyContent: 'center', marginTop: 24, paddingHorizontal: 16 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  textButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  textButtonLabel: { fontSize: 14, color: COLORS.green, fontWeight: '600' },
  deleteLabel: { fontSize: 14, color: COLORS.orange },
  timeline: { marginTop: 18, borderTopWidth: 1, borderTopColor: COLORS.line },
  empty: { fontSize: 15, color: COLORS.sub, paddingVertical: 18, lineHeight: 22 },
  recordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.green, marginRight: 12 },
  recordBody: { flex: 1 },
  recordTitle: { fontSize: 16, fontWeight: '600', color: COLORS.ink },
  recalcNote: { fontSize: 13, color: COLORS.green, marginTop: 14 },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line, borderRadius: 16, padding: 18, marginTop: 14 },
  cardPrimary: { backgroundColor: COLORS.greenSoft, borderColor: COLORS.green },
  cardLabel: { fontSize: 12, fontWeight: '700', color: COLORS.green },
  cardTitle: { fontSize: 20, fontWeight: '700', color: COLORS.ink, marginTop: 4 },
  cardKcal: { fontSize: 22, fontWeight: '700', color: COLORS.ink, marginTop: 8 },
  cardProtein: { fontSize: 15, fontWeight: '600', color: COLORS.sub },
  menu: { fontSize: 15, color: COLORS.ink, marginTop: 8, lineHeight: 21 },
  footnote: { fontSize: 13, color: COLORS.sub, marginTop: 16, lineHeight: 19 },
  error: { fontSize: 14, color: COLORS.orange, marginTop: 12 },
});

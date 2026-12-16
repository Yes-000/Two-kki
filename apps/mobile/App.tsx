import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ActivityLevel, Goal, Sex } from '../../packages/domain/src/index';
import {
  buildDayView,
  buildWeightView,
  leanBodyMassOf,
  menuSuggestions,
  todayKey,
  todayRoutine,
  PORTION_FACTOR,
  type ExerciseRecord,
  type InBodyRecord,
  type MealLabel,
  type MealRecord,
  type Portion,
  type Profile,
  type WeightRecord,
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
const PORTIONS: Portion[] = ['적게', '보통', '많이'];
type Tab = '오늘' | '체중' | '인바디·운동';
const TABS: Tab[] = ['오늘', '체중', '인바디·운동'];

interface StoredState {
  profile: Profile | null;
  records: MealRecord[];
  weights?: WeightRecord[];
  inbodies?: InBodyRecord[];
  exercises?: ExerciseRecord[];
  /** 사진 먼저 저장: 확정 전 사진도 재시작 후 남는다. */
  draftPhotoUri?: string | null;
}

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
  const [tab, setTab] = useState<Tab>('오늘');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [records, setRecords] = useState<MealRecord[]>([]);
  const [weights, setWeights] = useState<WeightRecord[]>([]);
  const [inbodies, setInbodies] = useState<InBodyRecord[]>([]);
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);
  const [draftPhotoUri, setDraftPhotoUri] = useState<string | null>(null);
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
  const [portion, setPortion] = useState<Portion>('보통');
  const [formError, setFormError] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [weightError, setWeightError] = useState('');
  const [ibWeight, setIbWeight] = useState('');
  const [ibMuscle, setIbMuscle] = useState('');
  const [ibFat, setIbFat] = useState('');
  const [ibSeg, setIbSeg] = useState<Record<string, string>>({
    leftArm: '', rightArm: '', trunk: '', leftLeg: '', rightLeg: '',
  });
  const [ibError, setIbError] = useState('');
  const [exName, setExName] = useState('');
  const [exMinutes, setExMinutes] = useState('');
  const [exKcal, setExKcal] = useState('');
  const [exError, setExError] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          const stored = JSON.parse(raw) as StoredState;
          setProfile(stored.profile);
          setRecords(stored.records ?? []);
          setWeights(stored.weights ?? []);
          setInbodies(stored.inbodies ?? []);
          setExercises(stored.exercises ?? []);
          setDraftPhotoUri(stored.draftPhotoUri ?? null);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const stored: StoredState = {
      profile, records, weights, inbodies, exercises, draftPhotoUri,
    };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored)).catch(() => undefined);
  }, [loaded, profile, records, weights, inbodies, exercises, draftPhotoUri]);

  const dateKey = todayKey();
  const todayRecords = useMemo(
    () => records.filter((r) => r.dateKey === dateKey).sort((a, b) => a.createdAt - b.createdAt),
    [records, dateKey],
  );
  const latestInbody = useMemo(
    () => [...inbodies].sort((a, b) => b.createdAt - a.createdAt)[0] ?? null,
    [inbodies],
  );
  const todayExerciseKcal = useMemo(
    () => exercises.filter((e) => e.dateKey === dateKey).reduce((sum, e) => sum + e.extraKcal, 0),
    [exercises, dateKey],
  );
  const view = useMemo(
    () => (profile
      ? buildDayView(profile, records, dateKey, {
          leanBodyMassKg: latestInbody ? leanBodyMassOf(latestInbody) : undefined,
          exerciseExtraKcal: todayExerciseKcal,
        })
      : null),
    [profile, records, dateKey, latestInbody, todayExerciseKcal],
  );
  const weightView = useMemo(
    () => buildWeightView(weights, records, dateKey),
    [weights, records, dateKey],
  );
  const routine = useMemo(() => todayRoutine(latestInbody), [latestInbody]);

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

  const pickPhoto = async (fromCamera: boolean) => {
    try {
      if (fromCamera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setFormError('카메라 권한이 필요해요. 앨범에서 골라도 돼요.'); return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'], quality: 0.5, base64: true,
      };
      const result = fromCamera && Platform.OS !== 'web'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      // 재시작 후에도 남도록 data URI를 우선 저장한다.
      const uri = asset.base64
        ? `data:image/jpeg;base64,${asset.base64}`
        : asset.uri;
      setDraftPhotoUri(uri);
      setFormError('');
    } catch {
      setFormError('사진을 가져오지 못했어요. 다시 시도해 주세요.');
    }
  };

  const addRecord = () => {
    const baseKcal = Number(mealKcal); const baseProtein = Number(mealProtein || '0');
    if (!mealName.trim() || !(baseKcal > 0)) {
      setFormError('음식 이름과 보통 기준 칼로리를 입력해 주세요.'); return;
    }
    setFormError('');
    const factor = PORTION_FACTOR[portion];
    setRecords((prev) => [...prev, {
      id: `${Date.now()}`, label: mealLabel, name: mealName.trim(),
      kcal: Math.round(baseKcal * factor), proteinG: Math.round(baseProtein * factor),
      dateKey, createdAt: Date.now(),
      photoUri: draftPhotoUri ?? undefined, portion,
    }]);
    setMealName(''); setMealKcal(''); setMealProtein(''); setPortion('보통');
    setDraftPhotoUri(null);
    const order: MealLabel[] = ['아침', '점심', '저녁'];
    const idx = order.indexOf(mealLabel);
    if (idx >= 0 && idx < order.length - 1) setMealLabel(order[idx + 1]);
  };

  const addWeight = () => {
    const weightKg = Number(weightInput);
    if (!(weightKg > 0)) {
      setWeightError('몸무게를 숫자로 입력해 주세요.'); return;
    }
    setWeightError('');
    setWeights((prev) => [
      ...prev.filter((w) => w.dateKey !== dateKey),
      { id: `${Date.now()}`, dateKey, weightKg, createdAt: Date.now() },
    ]);
    setWeightInput('');
  };

  const addInbody = () => {
    const weightKg = Number(ibWeight);
    const skeletalMuscleKg = Number(ibMuscle);
    const bodyFatPercent = Number(ibFat);
    const segmental = {
      leftArm: Number(ibSeg.leftArm), rightArm: Number(ibSeg.rightArm),
      trunk: Number(ibSeg.trunk), leftLeg: Number(ibSeg.leftLeg), rightLeg: Number(ibSeg.rightLeg),
    };
    if (!(weightKg > 0 && skeletalMuscleKg > 0 && bodyFatPercent > 0 && bodyFatPercent < 70)
      || Object.values(segmental).some((v) => !(v > 0))) {
      setIbError('결과지의 체중·골격근량·체지방률·부위별 근육량(%)을 모두 입력해 주세요.'); return;
    }
    setIbError('');
    setInbodies((prev) => [...prev, {
      id: `${Date.now()}`, dateKey, weightKg, skeletalMuscleKg, bodyFatPercent,
      segmental, createdAt: Date.now(),
    }]);
  };

  const addExercise = () => {
    const minutes = Number(exMinutes); const extraKcal = Number(exKcal);
    if (!exName.trim() || !(minutes > 0) || !(extraKcal >= 0)) {
      setExError('운동 이름과 시간, 추정 소모 칼로리를 입력해 주세요.'); return;
    }
    setExError('');
    setExercises((prev) => [...prev, {
      id: `${Date.now()}`, dateKey, name: exName.trim(), minutes,
      extraKcal: Math.round(extraKcal), createdAt: Date.now(),
    }]);
    setExName(''); setExMinutes(''); setExKcal('');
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

  const portionPreview = Number(mealKcal) > 0
    ? Math.round(Number(mealKcal) * PORTION_FACTOR[portion])
    : null;
  const todayWeight = weights.find((w) => w.dateKey === dateKey);
  const maxWeight = Math.max(...weightView.recent.map((w) => w.weightKg), 1);
  const minWeight = Math.min(...weightView.recent.map((w) => w.weightKg), maxWeight);
  const todayExercises = exercises.filter((e) => e.dateKey === dateKey);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Text style={styles.brand}>다음두끼</Text>
          <Pressable accessibilityRole="button" onPress={startEditProfile} style={styles.textButton}>
            <Text style={styles.textButtonLabel}>내 정보 수정</Text>
          </Pressable>
        </View>

        {tab === '오늘' ? (
          <View>
            <Text style={styles.title}>오늘의 끼니</Text>
            {view ? (
              <Text style={styles.sub}>
                하루 목표 약 {view.targetKcal.toLocaleString()}kcal · 단백질 {view.proteinG}g
                {view.floorApplied ? ' (안전 하한 적용)' : ''} · 지금까지 {view.consumedKcal.toLocaleString()}kcal · 단백질 {view.consumedProteinG}g
                {todayExerciseKcal > 0 ? ` · 운동 반영 +${view.plan.exerciseCreditKcal}kcal` : ''}
              </Text>
            ) : null}

            <View style={styles.timeline}>
              {todayRecords.length === 0 ? (
                <Text style={styles.empty}>아직 오늘 기록이 없어요. 첫 끼니를 기록하면 다음 두 끼니가 계산돼요.</Text>
              ) : todayRecords.map((record) => (
                <View key={record.id} style={styles.recordRow}>
                  {record.photoUri ? (
                    <Image source={{ uri: record.photoUri }} style={styles.thumb}
                      accessibilityLabel={`${record.name} 사진`} />
                  ) : (
                    <View style={styles.dot} />
                  )}
                  <View style={styles.recordBody}>
                    <Text style={styles.recordTitle}>{record.label} · {record.name}</Text>
                    <Text style={styles.sub}>
                      {record.kcal.toLocaleString()}kcal · 단백질 {record.proteinG}g
                      {record.portion ? ` · ${record.portion} 양` : ''}
                    </Text>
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
                {'\n'}기초대사량 추정 약 {view.bmrKcal.toLocaleString()}kcal
                {latestInbody ? ' (인바디 제지방량 기준)' : ''} · 유지 칼로리 추정 약 {view.maintenanceKcal.toLocaleString()}kcal. 추정값이라 기록이 쌓이면 조정돼요.
              </Text>
            ) : null}

            <Text style={styles.sectionLabel}>끼니 기록하기</Text>
            <Chips options={MEAL_LABELS.map((label) => ({ value: label, label }))}
              value={mealLabel} onChange={setMealLabel} />
            <View style={styles.photoRow}>
              <Pressable accessibilityRole="button" onPress={() => pickPhoto(true)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>사진 찍기</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => pickPhoto(false)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>앨범에서 고르기</Text>
              </Pressable>
            </View>
            {draftPhotoUri ? (
              <View style={styles.draftRow}>
                <Image source={{ uri: draftPhotoUri }} style={styles.draftThumb}
                  accessibilityLabel="기록할 음식 사진" />
                <View style={styles.recordBody}>
                  <Text style={styles.recordTitle}>사진을 먼저 저장했어요</Text>
                  <Text style={styles.sub}>아직 자동 분석은 없어요. 이름과 양을 확인해 확정해 주세요.</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="사진 지우기"
                  onPress={() => setDraftPhotoUri(null)} style={styles.textButton}>
                  <Text style={styles.deleteLabel}>지우기</Text>
                </Pressable>
              </View>
            ) : null}
            <TextInput value={mealName} onChangeText={setMealName}
              placeholder="음식 이름 (예: 김치찌개 정식)" placeholderTextColor={COLORS.sub}
              style={styles.textInput} accessibilityLabel="음식 이름" />
            <View style={styles.fieldRow}>
              <NumberField label="보통 기준 칼로리" value={mealKcal} onChange={setMealKcal} suffix="kcal" />
              <NumberField label="보통 기준 단백질" value={mealProtein} onChange={setMealProtein} suffix="g" />
            </View>
            <Text style={styles.sectionLabel}>먹은 양</Text>
            <Chips options={PORTIONS.map((p) => ({ value: p, label: p }))}
              value={portion} onChange={setPortion} />
            {portionPreview !== null ? (
              <Text style={styles.recalcNote}>{portion} 양으로 약 {portionPreview.toLocaleString()}kcal로 기록돼요.</Text>
            ) : null}
            {formError ? <Text style={styles.error}>{formError}</Text> : null}
            <Pressable accessibilityRole="button" onPress={addRecord} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>기록하고 다음 두 끼니 계산하기</Text>
            </Pressable>
          </View>
        ) : null}

        {tab === '체중' ? (
          <View>
            <Text style={styles.title}>체중 추세</Text>
            <Text style={styles.sub}>{weightView.summary}</Text>
            {weightView.recent.length > 0 ? (
              <View style={styles.chart}>
                {weightView.recent.map((w) => {
                  const ratio = maxWeight === minWeight
                    ? 0.5
                    : (w.weightKg - minWeight) / (maxWeight - minWeight);
                  return (
                    <View key={w.id} style={styles.chartCol}>
                      <View style={[styles.chartBar, { height: 24 + ratio * 72 }]} />
                      <Text style={styles.chartLabel}>{w.dateKey.slice(5)}</Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.empty}>아직 체중 기록이 없어요. 같은 조건에서 주 4회 이상 재면 추세를 볼 수 있어요.</Text>
            )}
            {weightView.trend.reasons.map((reason) => (
              <Text key={reason} style={styles.footnote}>· {reason}</Text>
            ))}
            <Text style={styles.sectionLabel}>오늘 체중 기록</Text>
            {todayWeight ? (
              <Text style={styles.sub}>오늘은 {todayWeight.weightKg.toFixed(1)}kg로 기록돼 있어요. 다시 입력하면 바꿔요.</Text>
            ) : null}
            <View style={styles.fieldRow}>
              <NumberField label="몸무게" value={weightInput} onChange={setWeightInput} suffix="kg" />
            </View>
            {weightError ? <Text style={styles.error}>{weightError}</Text> : null}
            <Pressable accessibilityRole="button" onPress={addWeight} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>체중 기록하기</Text>
            </Pressable>
            <View style={styles.timeline}>
              {[...weights].sort((a, b) => b.dateKey.localeCompare(a.dateKey)).slice(0, 14).map((w) => (
                <View key={w.id} style={styles.recordRow}>
                  <View style={styles.recordBody}>
                    <Text style={styles.recordTitle}>{w.dateKey}</Text>
                    <Text style={styles.sub}>{w.weightKg.toFixed(1)}kg</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${w.dateKey} 체중 기록 삭제`}
                    onPress={() => setWeights((prev) => prev.filter((x) => x.id !== w.id))}
                    style={styles.textButton}>
                    <Text style={styles.deleteLabel}>삭제</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {tab === '인바디·운동' ? (
          <View>
            <Text style={styles.title}>인바디와 운동</Text>
            {latestInbody ? (
              <Text style={styles.sub}>
                최근 측정 {latestInbody.dateKey} · 골격근량 {latestInbody.skeletalMuscleKg}kg · 체지방률 {latestInbody.bodyFatPercent}%
                {'\n'}제지방량 약 {leanBodyMassOf(latestInbody)}kg 기준으로 기초대사량을 다시 계산했어요.
                체성분은 4주 추세로 봐요.
              </Text>
            ) : (
              <Text style={styles.sub}>결과지 숫자를 입력하면 기초대사량 계산과 운동 추천에 반영돼요.</Text>
            )}

            <Text style={styles.sectionLabel}>오늘 루틴</Text>
            {routine.focus && routine.focus.weakRegions.length > 0 ? (
              <Text style={styles.sub}>
                약한 부위: {routine.focus.weakRegions.map((w) => `${w.label} ${w.percentOfStandard}%`).join(' · ')}
                {routine.focus.imbalances.length > 0
                  ? ` · 좌우 차이 ${routine.focus.imbalances.map((i) => `${i.pair} ${i.differencePercent}%p`).join(' · ')}`
                  : ''}
              </Text>
            ) : null}
            {routine.items.map((item) => (
              <View key={`${item.regionLabel}-${item.exercise}`} style={styles.card}>
                <Text style={styles.cardLabel}>{item.regionLabel}</Text>
                <Text style={styles.cardTitle}>{item.exercise}</Text>
                <Text style={styles.sub}>{item.prescription}</Text>
              </View>
            ))}
            <Text style={styles.footnote}>무게는 가볍게 시작해 여유를 보고 조금씩 올려요. 통증이나 어지럼이 있으면 중단해요.</Text>

            <Text style={styles.sectionLabel}>운동 기록하기</Text>
            <Text style={styles.sub}>기록하면 추정 소모의 절반까지 다음 두 끼니에 반영돼요. 운동 안 한 날 식사를 줄이지는 않아요.</Text>
            <TextInput value={exName} onChangeText={setExName}
              placeholder="운동 이름 (예: 하체 근력운동)" placeholderTextColor={COLORS.sub}
              style={styles.textInput} accessibilityLabel="운동 이름" />
            <View style={styles.fieldRow}>
              <NumberField label="시간" value={exMinutes} onChange={setExMinutes} suffix="분" />
              <NumberField label="추정 소모" value={exKcal} onChange={setExKcal} suffix="kcal" />
            </View>
            {exError ? <Text style={styles.error}>{exError}</Text> : null}
            <Pressable accessibilityRole="button" onPress={addExercise} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>운동 기록하고 다음 두 끼니에 반영하기</Text>
            </Pressable>
            <View style={styles.timeline}>
              {todayExercises.map((e) => (
                <View key={e.id} style={styles.recordRow}>
                  <View style={styles.recordBody}>
                    <Text style={styles.recordTitle}>{e.name}</Text>
                    <Text style={styles.sub}>{e.minutes}분 · 추정 소모 {e.extraKcal}kcal</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${e.name} 운동 기록 삭제`}
                    onPress={() => setExercises((prev) => prev.filter((x) => x.id !== e.id))}
                    style={styles.textButton}>
                    <Text style={styles.deleteLabel}>삭제</Text>
                  </Pressable>
                </View>
              ))}
            </View>

            <Text style={styles.sectionLabel}>인바디 결과 입력</Text>
            <View style={styles.fieldRow}>
              <NumberField label="체중" value={ibWeight} onChange={setIbWeight} suffix="kg" />
              <NumberField label="골격근량" value={ibMuscle} onChange={setIbMuscle} suffix="kg" />
              <NumberField label="체지방률" value={ibFat} onChange={setIbFat} suffix="%" />
            </View>
            <Text style={styles.sub}>부위별 근육량은 결과지의 표준 대비 %를 입력해요.</Text>
            <View style={styles.fieldRow}>
              <NumberField label="왼팔" value={ibSeg.leftArm} suffix="%"
                onChange={(v) => setIbSeg((prev) => ({ ...prev, leftArm: v }))} />
              <NumberField label="오른팔" value={ibSeg.rightArm} suffix="%"
                onChange={(v) => setIbSeg((prev) => ({ ...prev, rightArm: v }))} />
              <NumberField label="몸통" value={ibSeg.trunk} suffix="%"
                onChange={(v) => setIbSeg((prev) => ({ ...prev, trunk: v }))} />
            </View>
            <View style={styles.fieldRow}>
              <NumberField label="왼다리" value={ibSeg.leftLeg} suffix="%"
                onChange={(v) => setIbSeg((prev) => ({ ...prev, leftLeg: v }))} />
              <NumberField label="오른다리" value={ibSeg.rightLeg} suffix="%"
                onChange={(v) => setIbSeg((prev) => ({ ...prev, rightLeg: v }))} />
              <View style={styles.field} />
            </View>
            {ibError ? <Text style={styles.error}>{ibError}</Text> : null}
            <Pressable accessibilityRole="button" onPress={addInbody} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>인바디 기록 저장하기</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const selected = tab === t;
          return (
            <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected }}
              onPress={() => setTab(t)} style={styles.tabItem}>
              <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{t}</Text>
            </Pressable>
          );
        })}
      </View>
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
  primaryButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  secondaryButton: { flex: 1, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: COLORS.green, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  secondaryButtonText: { color: COLORS.green, fontSize: 15, fontWeight: '700' },
  photoRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  draftRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, backgroundColor: COLORS.greenSoft, borderRadius: 14, padding: 12 },
  draftThumb: { width: 64, height: 64, borderRadius: 10 },
  thumb: { width: 52, height: 52, borderRadius: 10, marginRight: 12 },
  textButton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  textButtonLabel: { fontSize: 14, color: COLORS.green, fontWeight: '600' },
  deleteLabel: { fontSize: 14, color: COLORS.orange },
  timeline: { marginTop: 18, borderTopWidth: 1, borderTopColor: COLORS.line },
  empty: { fontSize: 15, color: COLORS.sub, paddingVertical: 18, lineHeight: 22 },
  recordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.green, marginRight: 12 },
  recordBody: { flex: 1, minWidth: 0 },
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
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 20, minHeight: 140 },
  chartCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  chartBar: { width: '70%', maxWidth: 28, borderRadius: 6, backgroundColor: COLORS.green },
  chartLabel: { fontSize: 11, color: COLORS.sub, marginTop: 4 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.surface, paddingBottom: 8 },
  tabItem: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 15, color: COLORS.sub, fontWeight: '600' },
  tabLabelSelected: { color: COLORS.green, fontWeight: '800' },
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  convertNutritionLabel,
  scaleFood,
  searchFoods,
  EQUIPMENT_LABELS,
  EXPERIENCE_LABELS,
  PAIN_AREA_LABELS,
  READINESS_LABELS,
  nextSplitKind,
  type ActivityLevel,
  type Equipment,
  type ExperienceLevel,
  type FoodItem,
  type TrainingDaysPerWeek,
  type Goal,
  type PainArea,
  type Readiness,
  type Sex,
} from '../../packages/domain/src/index.ts';
import {
  foodDatabase,
  inBodyOcr,
  photoAnalysis,
  QUICK_FOODS,
  type PhotoAnalysisCandidate,
} from './src/services';
import {
  buildDayView,
  buildExportPayload,
  MEAL_SITUATIONS,
  missingMealLabels,
  sourceReliability,
  HEALTH_CONSENT_VERSION,
  buildRoutineView,
  buildWeightView,
  DEFAULT_ROUTINE_SETTINGS,
  leanBodyMassOf,
  menuSuggestions,
  nextWeightSuggestion,
  todayKey,
  PORTION_FACTOR,
  type ExerciseRecord,
  type HealthConsent,
  type InBodyRecord,
  type MealLabel,
  type MealRecord,
  type MealSituation,
  type PerformanceRecord,
  type Portion,
  type Profile,
  type RoutineSettings,
  type WeightRecord,
} from './src/model';

const STORAGE_KEY = 'two-kki:v1';
const COLORS = {
  bg: '#FAF7F2', surface: '#FFFFFF', ink: '#23201B', sub: '#6E675C',
  line: '#E3DCD0', green: '#315C46', greenSoft: '#E7EFE8', orange: '#C75B2B',
  amber: '#B7791F', amberSoft: '#FBF3DF', graySoft: '#F1EEE7',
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
type Tab = '오늘' | '체중' | '인바디·운동' | '내 정보';
const TABS: Tab[] = ['오늘', '체중', '인바디·운동', '내 정보'];
type RecordMode = '검색' | '사진' | '영양표' | '직접 입력';
const RECORD_MODES: RecordMode[] = ['검색', '사진', '영양표', '직접 입력'];

/** 현재 시각으로 끼니 라벨 기본값을 정한다. 초기값에만 쓰고, 이후엔 사용자가 바꾼 값을 따른다. */
function defaultMealLabel(hour: number): MealLabel {
  if (hour >= 5 && hour < 10) return '아침';
  if (hour >= 10 && hour < 15) return '점심';
  if (hour >= 15 && hour < 21) return '저녁';
  return '간식';
}

interface StoredState {
  profile: Profile | null;
  records: MealRecord[];
  weights?: WeightRecord[];
  inbodies?: InBodyRecord[];
  exercises?: ExerciseRecord[];
  /** 사진 먼저 저장: 확정 전 사진도 재시작 후 남는다. */
  draftPhotoUri?: string | null;
  draftInbodyPhotoUri?: string | null;
  consent?: HealthConsent | null;
  hideKcal?: boolean;
  skippedMeals?: Array<{ dateKey: string; label: MealLabel }>;
  routineSettings?: RoutineSettings;
  performances?: PerformanceRecord[];
  prevRanges?: Record<string, { min: number; max: number }>;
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
  const [mealLabel, setMealLabel] = useState<MealLabel>(() => defaultMealLabel(new Date().getHours()));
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
  const [consent, setConsent] = useState<HealthConsent | null>(null);
  const [recordMode, setRecordMode] = useState<RecordMode>('검색');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FoodItem[]>([]);
  const [searchSource, setSearchSource] = useState('');
  const [searching, setSearching] = useState(false);
  // 디바운스 타이머와 검색 순번. 늦게 도착한 옛 응답이 새 결과를 덮지 않게 막는다.
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSeqRef = useRef(0);
  const [pendingNutrients, setPendingNutrients] = useState<{
    carbsG: number; fatG: number; sodiumMg?: number; source: string;
  } | null>(null);
  const [candidates, setCandidates] = useState<PhotoAnalysisCandidate[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [labelBasis, setLabelBasis] = useState('');
  const [labelEaten, setLabelEaten] = useState('');
  const [labelKcal, setLabelKcal] = useState('');
  const [labelProtein, setLabelProtein] = useState('');
  const [labelCarbs, setLabelCarbs] = useState('');
  const [labelFat, setLabelFat] = useState('');
  const [labelSodium, setLabelSodium] = useState('');
  const [draftInbodyPhotoUri, setDraftInbodyPhotoUri] = useState<string | null>(null);
  const [exportText, setExportText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hideKcal, setHideKcal] = useState(false);
  const [skippedMeals, setSkippedMeals] = useState<Array<{ dateKey: string; label: MealLabel }>>([]);
  const [snoozedMissing, setSnoozedMissing] = useState<string[]>([]);
  const [prevRanges, setPrevRanges] = useState<Record<string, { min: number; max: number }>>({});
  const [situation, setSituation] = useState<MealSituation>('집밥');
  const [routineSettings, setRoutineSettings] = useState<RoutineSettings>(DEFAULT_ROUTINE_SETTINGS);
  const [performances, setPerformances] = useState<PerformanceRecord[]>([]);
  const [perfExercise, setPerfExercise] = useState('');
  const [perfWeight, setPerfWeight] = useState('');
  const [perfReps, setPerfReps] = useState('');
  const [perfRir, setPerfRir] = useState('');
  const [perfError, setPerfError] = useState('');
  const [showOnboardingDetails, setShowOnboardingDetails] = useState(false);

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
          setDraftInbodyPhotoUri(stored.draftInbodyPhotoUri ?? null);
          setConsent(stored.consent ?? null);
          setHideKcal(stored.hideKcal ?? false);
          setSkippedMeals(stored.skippedMeals ?? []);
          setPrevRanges(stored.prevRanges ?? {});
          setRoutineSettings(stored.routineSettings ?? DEFAULT_ROUTINE_SETTINGS);
          setPerformances(stored.performances ?? []);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const stored: StoredState = {
      profile, records, weights, inbodies, exercises, draftPhotoUri,
      draftInbodyPhotoUri, consent, hideKcal, skippedMeals, prevRanges,
      routineSettings, performances,
    };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored)).catch(() => undefined);
  }, [loaded, profile, records, weights, inbodies, exercises, draftPhotoUri, draftInbodyPhotoUri, consent, hideKcal, skippedMeals, prevRanges, routineSettings, performances]);

  useEffect(() => () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
  }, []);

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
  const routinePlan = useMemo(
    () => (profile
      ? buildRoutineView({
          profile, inbody: latestInbody, weights, meals: records, dateKey,
          settings: routineSettings,
        })
      : null),
    [profile, latestInbody, weights, records, dateKey, routineSettings],
  );
  const view = useMemo(
    () => (profile
      ? buildDayView(profile, records, dateKey, {
          leanBodyMassKg: latestInbody ? leanBodyMassOf(latestInbody) : undefined,
          exerciseExtraKcal: todayExerciseKcal,
          skippedLabels: skippedMeals.filter((x) => x.dateKey === dateKey).map((x) => x.label),
          targetKcalOverride: routinePlan?.nutrition.targetKcal,
          proteinGOverride: routinePlan?.nutrition.proteinG,
        })
      : null),
    [profile, records, dateKey, latestInbody, todayExerciseKcal, skippedMeals, routinePlan],
  );
  const weightView = useMemo(
    () => buildWeightView(weights, records, dateKey),
    [weights, records, dateKey],
  );

  /**
   * 자주 먹는 음식: 이름별 빈도순(같으면 최근순) 상위 8개.
   * 칩을 누르면 latest(가장 최근 기록) 값을 그대로 복제해 원탭 기록한다.
   */
  const frequentFoods = useMemo(() => {
    const byName = new Map<string, { count: number; latest: MealRecord }>();
    for (const record of records) {
      const name = record.name.trim();
      if (!name) continue;
      const entry = byName.get(name);
      if (!entry) {
        byName.set(name, { count: 1, latest: record });
      } else {
        entry.count += 1;
        if (record.createdAt > entry.latest.createdAt) entry.latest = record;
      }
    }
    return [...byName.values()]
      .sort((a, b) => b.count - a.count || b.latest.createdAt - a.latest.createdAt)
      .slice(0, 8);
  }, [records]);

  /** 그 음식을 마지막으로 먹은 양. 기록이 없거나 양이 비어 있으면 undefined(보통으로 본다). */
  const lastPortionFor = (name: string): Portion | undefined => {
    const target = name.trim();
    let latest: MealRecord | undefined;
    for (const record of records) {
      if (record.name.trim() === target && (!latest || record.createdAt > latest.createdAt)) {
        latest = record;
      }
    }
    return latest?.portion;
  };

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
    setResistance(profile.resistanceTraining); setShowOnboardingDetails(true); setEditingProfile(true);
  };

  const pickPhoto = async (fromCamera: boolean, target: 'meal' | 'inbody' = 'meal') => {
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
      if (target === 'inbody') {
        setDraftInbodyPhotoUri(uri);
        setIbError('');
      } else {
        setDraftPhotoUri(uri);
        setCandidates([]);
        setFormError('');
      }
    } catch {
      setFormError('사진을 가져오지 못했어요. 다시 시도해 주세요.');
    }
  };

  /**
   * 기록 추가 공통 경로. 폼 기록·자주 먹는 음식 원탭·검색 결과 바로 기록이 모두 여기로 온다.
   * 값은 이미 양이 반영된 최종값으로 받는다. 기록 후 폼을 비우고 끼니 라벨을 다음으로 전진시킨다.
   */
  const commitRecord = (input: {
    name: string; kcal: number; proteinG: number; portion?: Portion;
    carbsG?: number; fatG?: number; sodiumMg?: number; source?: string;
  }) => {
    const now = Date.now();
    if (view) {
      setPrevRanges(Object.fromEntries(
        view.plan.meals.map((m) => [m.id, { min: m.kcalRange.min, max: m.kcalRange.max }]),
      ));
    }
    setSheetOpen(false);
    setFormError('');
    setRecords((prev) => [...prev, {
      // 원탭 기록은 연타가 쉬워 같은 밀리초 id 충돌을 피한다.
      id: `${now}-${Math.floor(Math.random() * 1_000_000)}`,
      label: mealLabel, name: input.name,
      kcal: input.kcal, proteinG: input.proteinG,
      dateKey, createdAt: now,
      photoUri: draftPhotoUri ?? undefined, portion: input.portion,
      carbsG: input.carbsG, fatG: input.fatG, sodiumMg: input.sodiumMg,
      source: input.source ?? '직접 입력',
    }]);
    setPendingNutrients(null);
    setCandidates([]);
    setMealName(''); setMealKcal(''); setMealProtein(''); setPortion('보통');
    setDraftPhotoUri(null);
    const order: MealLabel[] = ['아침', '점심', '저녁'];
    const idx = order.indexOf(mealLabel);
    if (idx >= 0 && idx < order.length - 1) setMealLabel(order[idx + 1]);
  };

  const addRecord = () => {
    const baseKcal = Number(mealKcal); const baseProtein = Number(mealProtein || '0');
    if (!mealName.trim() || !(baseKcal > 0)) {
      setFormError('음식 이름과 보통 기준 칼로리를 입력해 주세요.'); return;
    }
    const factor = PORTION_FACTOR[portion];
    commitRecord({
      name: mealName.trim(),
      kcal: Math.round(baseKcal * factor),
      proteinG: Math.round(baseProtein * factor),
      portion,
      carbsG: pendingNutrients ? Math.round(pendingNutrients.carbsG * factor * 10) / 10 : undefined,
      fatG: pendingNutrients ? Math.round(pendingNutrients.fatG * factor * 10) / 10 : undefined,
      sodiumMg: pendingNutrients?.sodiumMg !== undefined
        ? Math.round(pendingNutrients.sodiumMg * factor) : undefined,
      source: pendingNutrients?.source,
    });
  };

  /** 자주 먹는 음식 원탭 복제: 가장 최근 기록값을 그대로 현재 끼니에 기록한다. */
  const recordFrequent = (latest: MealRecord) => {
    commitRecord({
      name: latest.name, kcal: latest.kcal, proteinG: latest.proteinG,
      portion: latest.portion, carbsG: latest.carbsG, fatG: latest.fatG,
      sodiumMg: latest.sodiumMg, source: latest.source,
    });
  };

  /** 검색 결과 바로 기록: 마지막으로 먹은 양(없으면 보통)으로 즉시 기록한다. */
  const recordFoodNow = (food: FoodItem) => {
    const foodPortion = lastPortionFor(food.name) ?? '보통';
    const scaled = scaleFood(food, PORTION_FACTOR[foodPortion]);
    commitRecord({
      name: food.name, kcal: scaled.kcal, proteinG: scaled.proteinG,
      portion: foodPortion, carbsG: scaled.carbsG, fatG: scaled.fatG,
      sodiumMg: scaled.sodiumMg, source: food.source,
    });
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
      photoUri: draftInbodyPhotoUri ?? undefined,
    }]);
    setDraftInbodyPhotoUri(null);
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

  const addPerformance = () => {
    const weightKg = Number(perfWeight); const reps = Number(perfReps);
    const repsInReserve = Number(perfRir);
    if (!perfExercise.trim() || !(weightKg > 0) || !(reps > 0) || !(repsInReserve >= 0)) {
      setPerfError('종목·무게·횟수·여유 횟수(RIR)를 입력해 주세요.'); return;
    }
    setPerfError('');
    setPerformances((prev) => [...prev, {
      id: `${Date.now()}`, dateKey, exercise: perfExercise.trim(),
      weightKg, reps, repsInReserve, createdAt: Date.now(),
    }]);
    setPerfWeight(''); setPerfReps(''); setPerfRir('');
  };

  /**
   * 타이핑 중에는 로컬 결과를 즉시 보여주고, 250ms 디바운스 뒤 foodDatabase 결과로 교체한다.
   * 순번 가드: 검색어가 바뀐 뒤 늦게 도착한 옛 응답은 버린다.
   */
  const runSearch = (query: string) => {
    setSearchQuery(query);
    const seq = ++searchSeqRef.current;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchSource('');
      setSearching(false);
      return;
    }
    const localResults = searchFoods(trimmed);
    setSearchResults(localResults);
    setSearching(true);
    setSearchSource('찾는 중…');
    searchTimerRef.current = setTimeout(async () => {
      try {
        const result = await foodDatabase.search(trimmed);
        if (searchSeqRef.current !== seq) return;
        setSearchResults(result.items);
        setSearchSource(
          result.source === 'mfds'
            ? '식약처 식품영양성분DB 결과예요.'
            : '내장 음식 데이터 추정치예요. 식약처 DB 키를 연결하면 실제 값으로 바뀌어요.',
        );
      } catch {
        if (searchSeqRef.current !== seq) return;
        if (localResults.length > 0) {
          // 이미 보여준 로컬 결과는 유지하고 출처만 알린다.
          setSearchSource('검색에 실패해 내장 음식 데이터 결과를 보여줘요.');
        } else {
          setSearchResults([]);
          setSearchSource('검색에 실패했어요. 직접 입력으로 기록할 수 있어요.');
        }
      } finally {
        if (searchSeqRef.current === seq) setSearching(false);
      }
    }, 250);
  };

  const selectFood = (food: FoodItem) => {
    const scaled = scaleFood(food, 1);
    setMealName(food.name);
    setMealKcal(String(scaled.kcal));
    setMealProtein(String(scaled.proteinG));
    // 양 칩 기본값은 그 음식을 마지막으로 먹은 양(없으면 보통).
    setPortion(lastPortionFor(food.name) ?? '보통');
    setPendingNutrients({
      carbsG: scaled.carbsG, fatG: scaled.fatG, sodiumMg: scaled.sodiumMg,
      source: food.source,
    });
    setFormError('');
  };

  const labelPreview = convertNutritionLabel({
    basisAmount: Number(labelBasis),
    eatenAmount: Number(labelEaten),
    kcal: Number(labelKcal),
    proteinG: Number(labelProtein || '0'),
    carbsG: Number(labelCarbs || '0'),
    fatG: Number(labelFat || '0'),
    sodiumMg: Number(labelSodium || '0'),
  });

  const applyLabel = () => {
    if (!labelPreview) {
      setFormError('영양성분표의 기준량·먹은 양·열량을 입력해 주세요.');
      return;
    }
    setMealKcal(String(labelPreview.kcal));
    setMealProtein(String(labelPreview.proteinG));
    setPortion('보통');
    setPendingNutrients({
      carbsG: labelPreview.carbsG, fatG: labelPreview.fatG,
      sodiumMg: labelPreview.sodiumMg, source: '영양성분표',
    });
    setFormError('');
  };

  const analyzePhoto = async () => {
    if (!draftPhotoUri) return;
    setAnalyzing(true);
    try {
      const result = await photoAnalysis.analyze(draftPhotoUri);
      if (!result || result.length === 0) {
        setFormError('분석 후보가 없어요. 이름과 양을 직접 확인해 주세요.');
      } else {
        setCandidates(result);
        setFormError('');
      }
    } catch {
      setFormError('사진 분석에 실패했어요. 직접 입력으로 기록할 수 있어요.');
    } finally {
      setAnalyzing(false);
    }
  };

  const selectCandidate = (candidate: PhotoAnalysisCandidate) => {
    setMealName(candidate.foodName);
    setMealKcal(String(Math.round((candidate.kcalRange.min + candidate.kcalRange.max) / 2)));
    setMealProtein(String(candidate.proteinG));
    setPendingNutrients(null);
    setFormError('');
  };

  const recognizeInbody = async () => {
    if (!draftInbodyPhotoUri) return;
    try {
      const result = await inBodyOcr.recognize(draftInbodyPhotoUri);
      if (!result) {
        setIbError('읽어낸 숫자가 없어요. 결과지를 보고 직접 입력해 주세요.');
        return;
      }
      if (result.weightKg) setIbWeight(String(result.weightKg));
      if (result.skeletalMuscleKg) setIbMuscle(String(result.skeletalMuscleKg));
      if (result.bodyFatPercent) setIbFat(String(result.bodyFatPercent));
      if (result.segmentalPercent) {
        setIbSeg((prev) => ({
          leftArm: result.segmentalPercent?.leftArm ? String(result.segmentalPercent.leftArm) : prev.leftArm,
          rightArm: result.segmentalPercent?.rightArm ? String(result.segmentalPercent.rightArm) : prev.rightArm,
          trunk: result.segmentalPercent?.trunk ? String(result.segmentalPercent.trunk) : prev.trunk,
          leftLeg: result.segmentalPercent?.leftLeg ? String(result.segmentalPercent.leftLeg) : prev.leftLeg,
          rightLeg: result.segmentalPercent?.rightLeg ? String(result.segmentalPercent.rightLeg) : prev.rightLeg,
        }));
      }
      setIbError('읽어낸 숫자를 결과지와 비교해 확인한 뒤 저장해 주세요.');
    } catch {
      setIbError('결과지 읽기에 실패했어요. 직접 입력해 주세요.');
    }
  };

  const exportData = async () => {
    const text = buildExportPayload({ profile, records, weights, inbodies, exercises, performances, routineSettings, consent });
    setExportText(text);
    try {
      await Share.share({ title: '다음두끼 기록 내보내기', message: text });
    } catch {
      // 공유를 취소해도 아래 텍스트로 복사할 수 있다.
    }
  };

  const deleteAllData = async () => {
    setProfile(null);
    setRecords([]);
    setWeights([]);
    setInbodies([]);
    setExercises([]);
    setPerformances([]);
    setRoutineSettings(DEFAULT_ROUTINE_SETTINGS);
    setDraftPhotoUri(null);
    setDraftInbodyPhotoUri(null);
    setConsent(null);
    setHideKcal(false);
    setSkippedMeals([]);
    setPrevRanges({});
    setExportText('');
    setConfirmDelete(false);
    setTab('오늘');
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
  };

  if (!loaded) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.sub}>기록을 불러오고 있어요…</Text>
        <StatusBar style="dark" />
      </View>
    );
  }

  if (!consent) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.brand}>다음두끼</Text>
        <Text style={styles.title}>건강 기록 사용에{'\n'}동의해 주세요</Text>
        <Text style={styles.sub}>
          식사·체중·인바디 기록은 건강정보예요. 다음두끼는 이 기록을 다음 두 끼니와
          운동 추천 계산에만 써요.
        </Text>
        <View style={styles.card}>
          <Text style={styles.menu}>· 기록은 지금 이 기기에만 저장돼요. 서버로 보내지 않아요.</Text>
          <Text style={styles.menu}>· 사진 자동 분석을 연결하게 되면, 사진을 보내기 전에 따로 동의를 받아요.</Text>
          <Text style={styles.menu}>· 내 정보 탭에서 언제든 기록을 내보내거나 전부 지울 수 있어요.</Text>
          <Text style={styles.menu}>· 추천은 추정값이에요. 질병 진단이나 치료를 대신하지 않아요.</Text>
        </View>
        <Pressable accessibilityRole="button" style={styles.primaryButton}
          onPress={() => setConsent({ agreedAt: Date.now(), version: HEALTH_CONSENT_VERSION })}>
          <Text style={styles.primaryButtonText}>동의하고 시작하기</Text>
        </Pressable>
        <Text style={styles.footnote}>동의하지 않으면 기록을 저장할 수 없어 앱을 쓸 수 없어요.</Text>
        <StatusBar style="dark" />
      </ScrollView>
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
        {!showOnboardingDetails ? (
          <Pressable accessibilityRole="button" onPress={() => setShowOnboardingDetails(true)}
            style={styles.secondaryButtonWide}>
            <Text style={styles.secondaryButtonText}>활동량·목표 자세히 정하기 (나중에 해도 돼요)</Text>
          </Pressable>
        ) : (
          <View>
            <Text style={styles.sectionLabel}>평소 활동량</Text>
            <Chips options={ACTIVITY_OPTIONS} value={activity} onChange={setActivity} />
            <Text style={styles.sectionLabel}>목표</Text>
            <Chips options={GOAL_OPTIONS} value={goal} onChange={setGoal} />
            <Text style={styles.sectionLabel}>근력운동을 하나요?</Text>
            <Chips options={[{ value: 'yes', label: '해요' }, { value: 'no', label: '안 해요' }]}
              value={resistance ? 'yes' : 'no'} onChange={(v) => setResistance(v === 'yes')} />
          </View>
        )}
        <Text style={styles.footnote}>기본값은 가볍게 움직여요 · 감량이에요. 첫 기록 뒤 내 정보에서 바꿀 수 있어요.</Text>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Pressable accessibilityRole="button" onPress={saveProfile} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>하루 목표 계산하기</Text>
        </Pressable>
        <StatusBar style="dark" />
      </ScrollView>
    );
  }

  const kcalText = (n: number) => (hideKcal ? '•••' : n.toLocaleString());
  const rangeText = (min: number, max: number) =>
    (hideKcal ? '양은 메뉴를 참고해요' : `${min.toLocaleString()}–${max.toLocaleString()}kcal`);
  const openSheet = (mode: RecordMode = '검색', label?: MealLabel) => {
    if (label) setMealLabel(label);
    setRecordMode(mode);
    setFormError('');
    setSheetOpen(true);
  };
  const missingMeals = missingMealLabels(
    records, dateKey, new Date().getHours(),
    skippedMeals.filter((x) => x.dateKey === dateKey).map((x) => x.label),
  ).filter((label) => !snoozedMissing.includes(`${dateKey}-${label}`));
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
              <View style={styles.summaryCard}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>하루 목표까지</Text>
                  <Text style={styles.summaryValue}>
                    {hideKcal
                      ? `단백질 ${view.consumedProteinG}/${view.proteinG}g`
                      : `${view.consumedKcal.toLocaleString()} / ${view.targetKcal.toLocaleString()}kcal`}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, {
                    width: `${Math.min(100, view.targetKcal > 0 ? (view.consumedKcal / view.targetKcal) * 100 : 0)}%`,
                  }]} />
                </View>
                <Text style={styles.footnote}>
                  단백질 {view.consumedProteinG}/{view.proteinG}g
                  {view.floorApplied ? ' · 안전 하한 적용' : ''}
                  {todayExerciseKcal > 0 ? ` · 운동 반영 +${view.plan.exerciseCreditKcal}kcal` : ''}
                  {' · '}간식 예약 {kcalText(view.plan.snackReserveKcal)}kcal
                </Text>
              </View>
            ) : null}

            {missingMeals.map((label) => (
              <View key={label} style={styles.missingCard}>
                <Text style={styles.cardTitle}>{label} 기록이 없어요</Text>
                <Text style={styles.sub}>0으로 계산하지 않았어요. 어떻게 할까요?</Text>
                <View style={styles.missingRow}>
                  <Pressable accessibilityRole="button" style={styles.missingButton}
                    onPress={() => openSheet('검색', label)}>
                    <Text style={styles.missingButtonText}>먹었어요</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.missingButton}
                    onPress={() => setSkippedMeals((prev) => [...prev, { dateKey, label }])}>
                    <Text style={styles.missingButtonText}>안 먹었어요</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.missingButton}
                    onPress={() => setSnoozedMissing((prev) => [...prev, `${dateKey}-${label}`])}>
                    <Text style={styles.missingButtonText}>아직이에요</Text>
                  </Pressable>
                </View>
              </View>
            ))}

            {todayRecords.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.cardTitle}>첫 끼니를 기록해 보세요</Text>
                <Text style={styles.sub}>기록하면 다음 두 끼니의 값과 메뉴가 바로 다시 계산돼요.</Text>
                <View style={styles.missingRow}>
                  <Pressable accessibilityRole="button" style={styles.missingButton}
                    onPress={() => openSheet('사진')}>
                    <Text style={styles.missingButtonText}>사진으로</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.missingButton}
                    onPress={() => openSheet('검색')}>
                    <Text style={styles.missingButtonText}>검색으로</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.missingButton}
                    onPress={() => openSheet('직접 입력')}>
                    <Text style={styles.missingButtonText}>직접 입력</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.timeline}>
                {todayRecords.map((record) => {
                  const reliability = sourceReliability(record.source);
                  return (
                    <View key={record.id} style={styles.recordRow}>
                      {record.photoUri ? (
                        <Image source={{ uri: record.photoUri }} style={styles.thumb}
                          accessibilityLabel={`${record.name} 사진`} />
                      ) : (
                        <View style={styles.doneBadge}><Text style={styles.doneBadgeText}>✓</Text></View>
                      )}
                      <View style={styles.recordBody}>
                        <Text style={styles.recordTitle}>{record.label} · {record.name}</Text>
                        <Text style={styles.sub}>
                          {kcalText(record.kcal)}kcal · 단백질 {record.proteinG}g
                          {record.portion ? ` · ${record.portion} 양` : ''}
                        </Text>
                        <Text style={styles.reliability}>{reliability.label} · {reliability.detail}</Text>
                      </View>
                      <Pressable accessibilityRole="button" accessibilityLabel={`${record.name} 기록 삭제`}
                        onPress={() => setRecords((prev) => prev.filter((r) => r.id !== record.id))}
                        style={styles.textButton}>
                        <Text style={styles.deleteLabel}>삭제</Text>
                      </Pressable>
                    </View>
                  );
                })}
                <Text style={styles.recalcNote}>이 기록을 반영해 다음 두 끼니를 다시 계산했어요.</Text>
              </View>
            )}

            {view?.plan.meals.map((meal, index) => {
              const prev = prevRanges[meal.id];
              const changed = prev && (prev.min !== meal.kcalRange.min || prev.max !== meal.kcalRange.max);
              if (index === 0) {
                return (
                  <View key={meal.id} style={styles.heroCard}>
                    <Text style={styles.heroLabel}>다음 끼니 · {meal.label}</Text>
                    <Text style={styles.heroRange}>{rangeText(meal.kcalRange.min, meal.kcalRange.max)}</Text>
                    <Text style={styles.heroProtein}>단백질 {meal.proteinG}g 채우기</Text>
                    {changed && !hideKcal ? (
                      <Text style={[styles.changeNote, { color: '#FFD98A' }]}>
                        기록 전 {prev.min.toLocaleString()}–{prev.max.toLocaleString()}kcal
                        {' → '}지금 {meal.kcalRange.min.toLocaleString()}–{meal.kcalRange.max.toLocaleString()}kcal
                      </Text>
                    ) : null}
                    <Text style={[styles.sub, { color: '#E4EFE6' }]}>
                      {meal.deltaKcal !== 0
                        ? `평소보다 ${Math.abs(meal.deltaKcal)}kcal ${meal.deltaKcal < 0 ? '가볍게' : '넉넉하게'} 잡았어요. 끼니 자체는 그대로 있어요.`
                        : '평소 범위로 잡았어요.'}
                    </Text>
                    <View style={{ height: 10 }} />
                    <View style={styles.chipRow}>
                      {MEAL_SITUATIONS.map((value) => {
                        const selected = situation === value;
                        return (
                          <Pressable key={value} accessibilityRole="button"
                            accessibilityState={{ selected }} onPress={() => setSituation(value)}
                            style={[styles.heroChip, selected && styles.heroChipSelected]}>
                            <Text style={[styles.heroChipText, selected && styles.heroChipTextSelected]}>{value}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {menuSuggestions(meal.kcal, meal.proteinG, situation).map((menu) => (
                      <Text key={menu} style={[styles.menu, { color: '#FFFFFF' }]}>· {menu}</Text>
                    ))}
                  </View>
                );
              }
              return (
                <View key={meal.id} style={styles.tentativeCard}>
                  <Text style={styles.tentativeLabel}>그다음 끼니 · {meal.label} · 잠정</Text>
                  <Text style={styles.tentativeRange}>{rangeText(meal.kcalRange.min, meal.kcalRange.max)}</Text>
                  <Text style={styles.sub}>단백질 {meal.proteinG}g · 앞 끼니를 기록하면 다시 계산돼요.</Text>
                  {changed && !hideKcal ? (
                    <Text style={styles.changeNote}>
                      기록 전 {prev.min.toLocaleString()}–{prev.max.toLocaleString()}kcal
                      {' → '}지금 {meal.kcalRange.min.toLocaleString()}–{meal.kcalRange.max.toLocaleString()}kcal
                    </Text>
                  ) : null}
                  {menuSuggestions(meal.kcal, meal.proteinG, situation).slice(0, 1).map((menu) => (
                    <Text key={menu} style={styles.menu}>· {menu}</Text>
                  ))}
                </View>
              );
            })}

            {view ? (
              <Text style={styles.footnote}>
                {view.plan.snackSuggestionKcal > 0 && !hideKcal
                  ? `오늘은 간식으로 ${view.plan.snackSuggestionKcal}kcal 정도 더 먹어도 괜찮아요. `
                  : ''}
                기초대사량 추정 약 {kcalText(view.bmrKcal)}kcal
                {latestInbody ? ' (인바디 제지방량 기준)' : ''} · 유지 칼로리 추정 약 {kcalText(view.maintenanceKcal)}kcal.
                추정값이라 기록이 쌓이면 조정돼요.
              </Text>
            ) : null}
          </View>
        ) : null}

        <Modal visible={sheetOpen} animationType="slide" transparent
          onRequestClose={() => setSheetOpen(false)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.sheetBackdrop}>
            <Pressable accessibilityRole="button" accessibilityLabel="기록 닫기"
              style={styles.sheetBackdropTouch} onPress={() => setSheetOpen(false)} />
            <View style={styles.sheet}>
              <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
                <View style={styles.sheetHandle} />
                <View style={styles.headerRow}>
                  <Text style={styles.sheetTitle}>끼니 기록하기</Text>
                  <Pressable accessibilityRole="button" onPress={() => setSheetOpen(false)} style={styles.textButton}>
                    <Text style={styles.textButtonLabel}>닫기</Text>
                  </Pressable>
                </View>
                <Chips options={MEAL_LABELS.map((label) => ({ value: label, label }))}
                  value={mealLabel} onChange={setMealLabel} />

                {frequentFoods.length > 0 ? (
                  <View>
                    <Text style={styles.sectionLabel}>자주 먹는 음식 · 한 번 누르면 바로 기록</Text>
                    <View style={styles.chipRow}>
                      {frequentFoods.map(({ latest }) => (
                        <Pressable key={latest.name} accessibilityRole="button"
                          accessibilityLabel={`${latest.name} ${mealLabel}으로 바로 기록`}
                          onPress={() => recordFrequent(latest)}
                          style={[styles.chip, styles.chipQuickRecord]}>
                          <Text style={[styles.chipText, styles.chipQuickRecordText]}>
                            {latest.name} {kcalText(latest.kcal)}kcal
                            {latest.portion && latest.portion !== '보통' ? ` · ${latest.portion} 양` : ''}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}

                <Text style={styles.sectionLabel}>기록 방법</Text>
                <Chips options={RECORD_MODES.map((mode) => ({ value: mode, label: mode }))}
                  value={recordMode} onChange={setRecordMode} />

                {recordMode === '검색' ? (
                  <View>
                    <TextInput value={searchQuery} onChangeText={runSearch}
                      placeholder="음식 이름 검색 (예: 김치찌개, 김밥, 닭가슴살)"
                      placeholderTextColor={COLORS.sub}
                      style={styles.textInput} accessibilityLabel="음식 검색" />
                    {searchSource ? <Text style={styles.footnote}>{searchSource}</Text> : null}
                    {searchQuery.trim() === '' ? (
                      <View>
                        <Text style={styles.sectionLabel}>빠른 선택</Text>
                        <View style={styles.chipRow}>
                          {QUICK_FOODS.map((food) => (
                            <Pressable key={food.id} accessibilityRole="button"
                              accessibilityLabel={`${food.name} 선택`}
                              onPress={() => selectFood(food)} style={styles.chip}>
                              <Text style={styles.chipText}>{food.name} {kcalText(food.kcal)}kcal</Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    ) : null}
                    {searchResults.map((food) => {
                      const lastPortion = lastPortionFor(food.name);
                      const reliability = sourceReliability(food.source);
                      return (
                        <View key={food.id} style={styles.recordRow}>
                          <Pressable accessibilityRole="button"
                            accessibilityLabel={`${food.name} 선택`}
                            onPress={() => selectFood(food)} style={styles.recordBody}>
                            <Text style={styles.recordTitle}>{food.name}</Text>
                            <Text style={styles.sub}>
                              {food.servingLabel} · {kcalText(food.kcal)}kcal · 단백질 {food.proteinG}g
                              {lastPortion && lastPortion !== '보통'
                                ? ` · 바로 기록은 지난번 ${lastPortion} 양` : ''}
                            </Text>
                            <Text style={styles.reliability}>{reliability.label} · {reliability.detail}</Text>
                          </Pressable>
                          <Pressable accessibilityRole="button"
                            accessibilityLabel={`${food.name} 선택`}
                            onPress={() => selectFood(food)} style={styles.textButton}>
                            <Text style={styles.textButtonLabel}>선택</Text>
                          </Pressable>
                          <Pressable accessibilityRole="button"
                            accessibilityLabel={`${food.name} ${mealLabel}으로 바로 기록`}
                            onPress={() => recordFoodNow(food)} style={styles.quickRecordButton}>
                            <Text style={styles.quickRecordButtonText}>바로 기록</Text>
                          </Pressable>
                        </View>
                      );
                    })}
                    {searchQuery.trim() !== '' && !searching && searchResults.length === 0 ? (
                      <Text style={styles.empty}>검색 결과가 없어요. 직접 입력으로 기록해 주세요.</Text>
                    ) : null}
                  </View>
                ) : null}

                {recordMode === '영양표' ? (
                  <View>
                    <Text style={styles.sub}>
                      포장지의 영양성분표를 그대로 옮기고, 먹은 양을 넣으면 환산해요.
                    </Text>
                    <TextInput value={mealName} onChangeText={setMealName}
                      placeholder="음식 이름 (예: 단백질 바)" placeholderTextColor={COLORS.sub}
                      style={styles.textInput} accessibilityLabel="음식 이름" />
                    <View style={styles.fieldRow}>
                      <NumberField label="표 기준량" value={labelBasis} onChange={setLabelBasis} suffix="g·ml" />
                      <NumberField label="먹은 양" value={labelEaten} onChange={setLabelEaten} suffix="g·ml" />
                    </View>
                    <View style={styles.fieldRow}>
                      <NumberField label="기준량당 열량" value={labelKcal} onChange={setLabelKcal} suffix="kcal" />
                      <NumberField label="단백질" value={labelProtein} onChange={setLabelProtein} suffix="g" />
                    </View>
                    <View style={styles.fieldRow}>
                      <NumberField label="탄수화물" value={labelCarbs} onChange={setLabelCarbs} suffix="g" />
                      <NumberField label="지방" value={labelFat} onChange={setLabelFat} suffix="g" />
                      <NumberField label="나트륨" value={labelSodium} onChange={setLabelSodium} suffix="mg" />
                    </View>
                    {labelPreview ? (
                      <Text style={styles.recalcNote}>
                        먹은 양으로 환산하면 약 {kcalText(labelPreview.kcal)}kcal · 단백질 {labelPreview.proteinG}g이에요.
                      </Text>
                    ) : null}
                    <Pressable accessibilityRole="button" onPress={applyLabel} style={styles.secondaryButtonWide}>
                      <Text style={styles.secondaryButtonText}>환산값으로 채우기</Text>
                    </Pressable>
                  </View>
                ) : null}

                {recordMode === '사진' ? (
                  <View>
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
                          <Text style={styles.sub}>이름과 양을 확인해 확정해 주세요.</Text>
                        </View>
                        <Pressable accessibilityRole="button" accessibilityLabel="사진 지우기"
                          onPress={() => setDraftPhotoUri(null)} style={styles.textButton}>
                          <Text style={styles.deleteLabel}>지우기</Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {draftPhotoUri ? (
                      photoAnalysis.configured ? (
                        <View>
                          <Pressable accessibilityRole="button" onPress={analyzePhoto}
                            style={styles.secondaryButtonWide}>
                            <Text style={styles.secondaryButtonText}>
                              {analyzing ? '사진을 분석하고 있어요…' : 'AI로 음식 후보 찾기'}
                            </Text>
                          </Pressable>
                          {candidates.map((candidate) => (
                            <Pressable key={candidate.foodName} accessibilityRole="button"
                              accessibilityLabel={`${candidate.foodName} 후보 선택`}
                              onPress={() => selectCandidate(candidate)} style={styles.recordRow}>
                              <View style={styles.recordBody}>
                                <Text style={styles.recordTitle}>{candidate.foodName}</Text>
                                <Text style={styles.sub}>
                                  약 {rangeText(candidate.kcalRange.min, candidate.kcalRange.max)}
                                  {' '}· 단백질 {candidate.proteinG}g · 확신도 {Math.round(candidate.confidence * 100)}%
                                </Text>
                                <Text style={styles.reliability}>신뢰도 낮음 · AI 추정이라 양 확인이 필요해요</Text>
                              </View>
                              <Text style={styles.textButtonLabel}>선택</Text>
                            </Pressable>
                          ))}
                        </View>
                      ) : (
                        <View>
                          <Text style={styles.footnote}>
                            AI 사진 분석은 아직 연결되지 않았어요. 이름과 양을 직접 확인해 확정해요.
                          </Text>
                          <TextInput value={mealName} onChangeText={setMealName}
                            placeholder="음식 이름 (예: 김치찌개 정식)" placeholderTextColor={COLORS.sub}
                            style={styles.textInput} accessibilityLabel="음식 이름" />
                          <View style={styles.fieldRow}>
                            <NumberField label="보통 기준 칼로리" value={mealKcal} onChange={setMealKcal} suffix="kcal" />
                            <NumberField label="보통 기준 단백질" value={mealProtein} onChange={setMealProtein} suffix="g" />
                          </View>
                        </View>
                      )
                    ) : null}
                  </View>
                ) : null}

                {recordMode === '직접 입력' ? (
                  <View>
                    <TextInput value={mealName} onChangeText={setMealName}
                      placeholder="음식 이름 (예: 김치찌개 정식)" placeholderTextColor={COLORS.sub}
                      style={styles.textInput} accessibilityLabel="음식 이름" />
                    <View style={styles.fieldRow}>
                      <NumberField label="보통 기준 칼로리" value={mealKcal} onChange={setMealKcal} suffix="kcal" />
                      <NumberField label="보통 기준 단백질" value={mealProtein} onChange={setMealProtein} suffix="g" />
                    </View>
                  </View>
                ) : null}

                {mealName.trim() !== '' && Number(mealKcal) > 0 ? (
                  <View style={styles.confirmBox}>
                    <Text style={styles.cardLabel}>기록할 음식</Text>
                    <Text style={styles.cardTitle}>{mealLabel} · {mealName}</Text>
                    <Text style={styles.sectionLabel}>먹은 양</Text>
                    <Chips options={PORTIONS.map((p) => ({ value: p, label: p }))}
                      value={portion} onChange={setPortion} />
                    {portionPreview !== null ? (
                      <Text style={styles.recalcNote}>
                        {portion} 양으로 약 {kcalText(portionPreview)}kcal로 기록돼요.
                      </Text>
                    ) : null}
                    {formError ? <Text style={styles.error}>{formError}</Text> : null}
                    <Pressable accessibilityRole="button" onPress={addRecord} style={styles.primaryButton}>
                      <Text style={styles.primaryButtonText}>기록하고 다음 두 끼니 계산하기</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View>
                    {formError ? <Text style={styles.error}>{formError}</Text> : null}
                  </View>
                )}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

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

            <Text style={styles.sectionLabel}>루틴 설정</Text>
            <Text style={styles.sub}>3분할(가슴·어깨 전면·삼두 → 등·어깨 후면·이두 → 하체·어깨 측면)을 굴리는 방식이에요. 운동한 날 기준으로 다음 분할로 넘어가고, 놓친 날은 다음 운동일로 밀려요. 일수를 바꾸면 오늘 루틴과 예상 일정이 바로 바뀌어요.</Text>
            <Chips
              options={([2, 3, 4, 5, 6] as TrainingDaysPerWeek[]).map((d) => ({ value: String(d), label: `주 ${d}일` }))}
              value={String(routineSettings.daysPerWeek)}
              onChange={(v) => setRoutineSettings((prev) => ({ ...prev, daysPerWeek: Number(v) as TrainingDaysPerWeek }))}
            />
            <Chips
              options={(Object.keys(EXPERIENCE_LABELS) as ExperienceLevel[]).map((k) => ({ value: k, label: EXPERIENCE_LABELS[k] }))}
              value={routineSettings.experience}
              onChange={(v) => setRoutineSettings((prev) => ({ ...prev, experience: v }))}
            />
            <Chips
              options={(Object.keys(EQUIPMENT_LABELS) as Equipment[]).map((k) => ({ value: k, label: EQUIPMENT_LABELS[k] }))}
              value={routineSettings.equipment}
              onChange={(v) => setRoutineSettings((prev) => ({ ...prev, equipment: v }))}
            />

            <Text style={styles.sectionLabel}>오늘 컨디션</Text>
            <Chips
              options={(Object.keys(READINESS_LABELS) as Readiness[]).map((k) => ({ value: k, label: READINESS_LABELS[k] }))}
              value={routineSettings.readinessDateKey === dateKey ? routineSettings.readiness ?? 'normal' : 'normal'}
              onChange={(v) => setRoutineSettings((prev) => ({ ...prev, readiness: v, readinessDateKey: dateKey }))}
            />
            <Text style={styles.sectionLabel}>통증 부위 (해당 종목은 대안으로 바꿔요)</Text>
            <View style={styles.chipRow}>
              {(Object.keys(PAIN_AREA_LABELS) as PainArea[]).map((area) => {
                const selected = (routineSettings.painAreas ?? []).includes(area);
                return (
                  <Pressable key={area} accessibilityRole="button" accessibilityState={{ selected }}
                    onPress={() => setRoutineSettings((prev) => ({
                      ...prev,
                      painAreas: selected
                        ? (prev.painAreas ?? []).filter((a) => a !== area)
                        : [...(prev.painAreas ?? []), area],
                    }))}
                    style={[styles.chip, selected && styles.chipSelected]}>
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{PAIN_AREA_LABELS[area]}</Text>
                  </Pressable>
                );
              })}
            </View>

            {routinePlan ? (
              <View>
                <Text style={styles.sectionLabel}>목적별 식단 목표</Text>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    하루 {routinePlan.nutrition.targetKcal.toLocaleString()}kcal · 단백질 {routinePlan.nutrition.proteinG}g
                  </Text>
                  <Text style={styles.sub}>
                    탄수화물 {routinePlan.nutrition.carbsG}g · 지방 {routinePlan.nutrition.fatG}g · 유지 칼로리 추정 {routinePlan.nutrition.maintenanceKcal.toLocaleString()}kcal
                    {'\n'}{routinePlan.nutrition.isTrainingDay ? '오늘은 운동일' : '오늘은 휴식일'} · 운동일 {routinePlan.nutrition.trainingDayKcal.toLocaleString()}kcal / 휴식일 {routinePlan.nutrition.restDayKcal.toLocaleString()}kcal
                    {'\n'}단백질은 {routinePlan.nutrition.proteinBasis}, 끼니당 약 {routinePlan.nutrition.proteinPerMealG}g씩 나눠 먹어요. 다음 두 끼 계산에도 이 목표가 들어가요.
                    {routinePlan.nutrition.feedback.kcalAdjustment !== 0
                      ? ` · 추세 조정 ${routinePlan.nutrition.feedback.kcalAdjustment > 0 ? '+' : ''}${routinePlan.nutrition.feedback.kcalAdjustment}kcal 반영`
                      : ''}
                  </Text>
                  <Text style={styles.sub}>{routinePlan.nutrition.feedback.reason}</Text>
                  <Text style={styles.sub}>{routinePlan.methodNote}</Text>
                </View>

                <Text style={styles.sectionLabel}>오늘 루틴 · {routinePlan.today.weekdayLabel}요일 {routinePlan.today.title}</Text>
                {routinePlan.readinessNote ? <Text style={styles.sub}>{routinePlan.readinessNote}</Text> : null}
                {routinePlan.weakSummary ? <Text style={styles.sub}>{routinePlan.weakSummary}</Text> : null}
                {routinePlan.today.kind !== 'rest' ? (
                  (routineSettings.completedWorkouts ?? []).some((w) => w.dateKey === dateKey) ? (
                    <Text style={styles.sub}>오늘 운동 완료로 기록했어요. 다음 운동일은 {routinePlan.nextSplitTitle}예요.</Text>
                  ) : (
                    <Pressable accessibilityRole="button" style={styles.primaryButton}
                      onPress={() => setRoutineSettings((prev) => ({
                        ...prev,
                        nextSplit: nextSplitKind(prev.nextSplit ?? 'push'),
                        completedWorkouts: [...(prev.completedWorkouts ?? []), { dateKey, kind: prev.nextSplit ?? 'push' }],
                      }))}>
                      <Text style={styles.primaryButtonText}>오늘 운동 완료 · 다음 분할로 넘기기</Text>
                    </Pressable>
                  )
                ) : (
                  <Text style={styles.sub}>다음 운동일은 {routinePlan.nextSplitTitle}예요.</Text>
                )}
                {routinePlan.today.exercises.length === 0 ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>오늘은 휴식일이에요</Text>
                    <Text style={styles.sub}>{routinePlan.today.cardio}. 근육은 쉴 때 자라요.</Text>
                  </View>
                ) : routinePlan.today.exercises.map((item) => {
                  const suggestion = nextWeightSuggestion(performances, item.name, item.repRange[1]);
                  return (
                    <Pressable key={item.name} accessibilityRole="button"
                      accessibilityLabel={`${item.name} 수행 기록 입력`}
                      onPress={() => setPerfExercise(item.name)} style={styles.card}>
                      <Text style={styles.cardLabel}>{item.muscle}{item.weakRegionBonus ? ' · 약한 부위 세트 추가' : ''}</Text>
                      <Text style={styles.cardTitle}>{item.name}</Text>
                      <Text style={styles.sub}>
                        {item.sets}세트 · {item.repRange[0]}~{item.repRange[1]}회 · 휴식 {item.restSec}초
                        {item.startWeightKg
                          ? `\n시작 무게 범위 ${item.startWeightKg.min}~${item.startWeightKg.max}kg · ${item.weightUnitLabel} (보정 세트로 확정해요)`
                          : '\n맨몸으로 시작해요'}
                        {suggestion ? `\n지난 기록 기준 다음 무게 ${suggestion.nextWeightKg}kg · ${suggestion.reason}` : ''}
                      </Text>
                      <Text style={styles.sub}>{item.note}</Text>
                    </Pressable>
                  );
                })}
                {routinePlan.today.excluded.map((ex) => (
                  <Text key={ex.name} style={styles.footnote}>제외: {ex.name} — {ex.reason}</Text>
                ))}
                <Text style={styles.sub}>마무리: {routinePlan.today.cardio}</Text>
                <Text style={styles.footnote}>시작 무게는 인바디·체중 기준 대략적인 범위예요. 첫 세트는 가볍게 시작해 2~3개 더 할 수 있을 때 멈추는 지점(RIR 2~3)에서 실제 무게를 확정해요. 통증이나 어지럼이 있으면 중단해요.</Text>

                <Text style={styles.sectionLabel}>주간 예상 일정 (굴리는 방식)</Text>
                <Text style={styles.sub}>운동을 놓치면 그 분할이 다음 운동일로 밀려요. 완료 버튼을 눌러야 다음 분할로 넘어가요.</Text>
                {routinePlan.week.map((day) => (
                  <View key={day.weekday} style={styles.recordRow}>
                    <View style={styles.recordBody}>
                      <Text style={styles.recordTitle}>{day.weekdayLabel}요일 · {day.title}</Text>
                      <Text style={styles.sub}>
                        {day.exercises.length > 0
                          ? day.exercises.map((e) => e.name).join(' · ')
                          : day.cardio}
                      </Text>
                    </View>
                  </View>
                ))}

                <Text style={styles.sectionLabel}>종목 수행 기록</Text>
                <Text style={styles.sub}>위 종목 카드를 누르면 이름이 채워져요. 기록하면 다음 무게를 이중 점진으로 제안해요.</Text>
                <TextInput value={perfExercise} onChangeText={setPerfExercise}
                  placeholder="종목 이름 (예: 바벨 벤치프레스)" placeholderTextColor={COLORS.sub}
                  style={styles.textInput} accessibilityLabel="수행 종목" />
                <View style={styles.fieldRow}>
                  <NumberField label="무게" value={perfWeight} onChange={setPerfWeight} suffix="kg" />
                  <NumberField label="횟수" value={perfReps} onChange={setPerfReps} suffix="회" />
                  <NumberField label="여유(RIR)" value={perfRir} onChange={setPerfRir} suffix="개" />
                </View>
                {perfError ? <Text style={styles.error}>{perfError}</Text> : null}
                <Pressable accessibilityRole="button" onPress={addPerformance} style={styles.primaryButton}>
                  <Text style={styles.primaryButtonText}>수행 기록 저장하기</Text>
                </Pressable>
                <View style={styles.timeline}>
                  {performances.filter((x) => x.dateKey === dateKey).map((x) => (
                    <View key={x.id} style={styles.recordRow}>
                      <View style={styles.recordBody}>
                        <Text style={styles.recordTitle}>{x.exercise}</Text>
                        <Text style={styles.sub}>{x.weightKg}kg · {x.reps}회 · 여유 {x.repsInReserve}개</Text>
                      </View>
                      <Pressable accessibilityRole="button" accessibilityLabel={`${x.exercise} 수행 기록 삭제`}
                        onPress={() => setPerformances((prev) => prev.filter((y) => y.id !== x.id))}
                        style={styles.textButton}>
                        <Text style={styles.deleteLabel}>삭제</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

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
            <View style={styles.photoRow}>
              <Pressable accessibilityRole="button" onPress={() => pickPhoto(true, 'inbody')} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>결과지 찍기</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => pickPhoto(false, 'inbody')} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>앨범에서 고르기</Text>
              </Pressable>
            </View>
            {draftInbodyPhotoUri ? (
              <View>
                <View style={styles.draftRow}>
                  <Image source={{ uri: draftInbodyPhotoUri }} style={styles.draftThumb}
                    accessibilityLabel="인바디 결과지 사진" />
                  <View style={styles.recordBody}>
                    <Text style={styles.recordTitle}>결과지 사진을 첨부했어요</Text>
                    <Text style={styles.sub}>
                      {inBodyOcr.configured
                        ? '숫자를 읽어 채운 뒤, 결과지와 비교해 확인해 주세요.'
                        : '자동 읽기는 아직 연결되지 않았어요. 결과지를 보며 숫자를 입력해 주세요.'}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="결과지 사진 지우기"
                    onPress={() => setDraftInbodyPhotoUri(null)} style={styles.textButton}>
                    <Text style={styles.deleteLabel}>지우기</Text>
                  </Pressable>
                </View>
                {inBodyOcr.configured ? (
                  <Pressable accessibilityRole="button" onPress={recognizeInbody}
                    style={styles.secondaryButtonWide}>
                    <Text style={styles.secondaryButtonText}>결과지 숫자 읽어오기</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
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

        {tab === '내 정보' ? (
          <View>
            <Text style={styles.title}>내 정보와 기록 관리</Text>
            <Text style={styles.sub}>
              식사·체중·인바디 기록은 건강정보예요. 지금은 이 기기에만 저장되고
              서버로 보내지 않아요. 사진 자동 분석처럼 외부 전송이 생기면 보내기 전에
              따로 동의를 받아요.
            </Text>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>건강정보 동의</Text>
              <Text style={styles.menu}>
                {consent
                  ? `${new Date(consent.agreedAt).toLocaleDateString('ko-KR')}에 동의했어요.`
                  : '아직 동의하지 않았어요.'}
              </Text>
              <Text style={styles.menu}>동의를 철회하려면 아래에서 모든 기록을 지워 주세요.</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>정확한 칼로리 숨기기</Text>
              <Text style={styles.menu}>
                {hideKcal ? '지금은 정확한 숫자를 숨기고 있어요.' : '숫자에 집착하게 되면 숨길 수 있어요.'}
              </Text>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: hideKcal }}
                onPress={() => setHideKcal((v) => !v)} style={styles.secondaryButtonWide}>
                <Text style={styles.secondaryButtonText}>{hideKcal ? '칼로리 다시 보이기' : '칼로리 숨기기'}</Text>
              </Pressable>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>기록 현황</Text>
              <Text style={styles.menu}>
                끼니 {records.length}개 · 체중 {weights.length}개 · 인바디 {inbodies.length}개 · 운동 {exercises.length}개
              </Text>
            </View>
            <Pressable accessibilityRole="button" onPress={exportData} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>기록 내보내기 (JSON)</Text>
            </Pressable>
            {exportText ? (
              <Text selectable style={styles.exportBox}>{exportText}</Text>
            ) : (
              <Text style={styles.footnote}>사진 원본은 용량 때문에 내보내기에서 제외돼요.</Text>
            )}
            {!confirmDelete ? (
              <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)}
                style={styles.dangerButton}>
                <Text style={styles.dangerButtonText}>모든 기록 지우기</Text>
              </Pressable>
            ) : (
              <View>
                <Text style={styles.error}>
                  프로필·끼니·체중·인바디·운동 기록과 사진이 이 기기에서 전부 지워져요. 되돌릴 수 없어요.
                </Text>
                <Pressable accessibilityRole="button" onPress={deleteAllData} style={styles.dangerButton}>
                  <Text style={styles.dangerButtonText}>정말 전부 지우기</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(false)}
                  style={styles.secondaryButtonWide}>
                  <Text style={styles.secondaryButtonText}>취소</Text>
                </Pressable>
              </View>
            )}
            <Text style={styles.footnote}>
              다음두끼의 추천은 기록 기반 추정값이에요. 질병 진단·치료를 대신하지 않으며,
              통증이나 이상 증상이 있으면 전문가와 상담해 주세요.
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {tab === '오늘' ? (
        <View style={styles.fixedRecordWrap}>
          <Pressable accessibilityRole="button" onPress={() => openSheet('검색')}
            style={styles.fixedRecordButton}>
            <Text style={styles.fixedRecordText}>＋ 끼니 기록하기</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.tabBar}>
        {TABS.map((t) => {
          const selected = tab === t;
          return (
            <Pressable key={t} accessibilityRole="button" accessibilityState={{ selected }}
              onPress={() => setTab(t)} style={styles.tabItem}>
              <Text style={[styles.tabIcon, selected && styles.tabLabelSelected]}>
                {t === '오늘' ? '◉' : t === '체중' ? '⚖' : t === '인바디·운동' ? '♥' : '⚙'}
              </Text>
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
  content: { padding: 20, paddingTop: 56, paddingBottom: 110, maxWidth: 560, width: '100%', alignSelf: 'center' },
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
  // 폼 채우기 칩과 구분되는 원탭 기록 칩(자주 먹는 음식).
  chipQuickRecord: { backgroundColor: COLORS.greenSoft, borderColor: COLORS.green },
  chipQuickRecordText: { color: COLORS.green, fontWeight: '700' },
  quickRecordButton: { minHeight: 48, paddingHorizontal: 14, borderRadius: 24, backgroundColor: COLORS.green, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  quickRecordButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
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
  secondaryButtonWide: { minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: COLORS.green, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, marginTop: 14 },
  dangerButton: { minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: COLORS.orange, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center', marginTop: 24, paddingHorizontal: 16 },
  dangerButtonText: { color: COLORS.orange, fontSize: 16, fontWeight: '700' },
  exportBox: { fontSize: 12, color: COLORS.sub, marginTop: 14, lineHeight: 17 },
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
  summaryCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line, borderRadius: 16, padding: 16, marginTop: 14 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontSize: 13, fontWeight: '700', color: COLORS.sub },
  summaryValue: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: COLORS.graySoft, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: COLORS.green },
  missingCard: { backgroundColor: COLORS.amberSoft, borderWidth: 1, borderColor: COLORS.amber, borderRadius: 16, padding: 16, marginTop: 14 },
  missingRow: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  missingButton: { flex: 1, minWidth: 96, minHeight: 48, borderRadius: 12, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  missingButtonText: { fontSize: 14, fontWeight: '700', color: COLORS.green },
  emptyCard: { backgroundColor: COLORS.greenSoft, borderWidth: 1, borderColor: COLORS.green, borderRadius: 16, padding: 18, marginTop: 14 },
  doneBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.green, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  doneBadgeText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  reliability: { fontSize: 12, color: COLORS.amber, marginTop: 3, fontWeight: '600' },
  heroCard: { backgroundColor: COLORS.green, borderRadius: 20, padding: 20, marginTop: 16 },
  heroLabel: { fontSize: 13, fontWeight: '800', color: '#CFE3D4', letterSpacing: 0.4 },
  heroRange: { fontSize: 38, fontWeight: '900', color: '#FFFFFF', marginTop: 6, lineHeight: 44 },
  heroProtein: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', marginTop: 2 },
  changeNote: { fontSize: 13, fontWeight: '700', color: '#8A5A00', marginTop: 10, lineHeight: 19 },
  heroChip: { minHeight: 48, paddingHorizontal: 18, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)', alignItems: 'center', justifyContent: 'center' },
  heroChipSelected: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  heroChipText: { fontSize: 15, color: '#FFFFFF', fontWeight: '600' },
  heroChipTextSelected: { color: COLORS.green, fontWeight: '800' },
  tentativeCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.sub, borderRadius: 16, padding: 16, marginTop: 12, opacity: 0.92 },
  tentativeLabel: { fontSize: 12, fontWeight: '700', color: COLORS.sub },
  tentativeRange: { fontSize: 24, fontWeight: '800', color: COLORS.ink, marginTop: 4 },
  fixedRecordWrap: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 10, backgroundColor: COLORS.bg, maxWidth: 560, width: '100%', alignSelf: 'center' },
  fixedRecordButton: { minHeight: 56, borderRadius: 16, backgroundColor: COLORS.green, alignItems: 'center', justifyContent: 'center', shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  fixedRecordText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(35,32,27,0.45)', justifyContent: 'flex-end' },
  sheetBackdropTouch: { flex: 1, outlineWidth: 0 } as never,
  sheet: { maxHeight: '88%', backgroundColor: COLORS.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  sheetContent: { padding: 20, paddingBottom: 36, maxWidth: 560, width: '100%', alignSelf: 'center' },
  sheetHandle: { width: 44, height: 5, borderRadius: 3, backgroundColor: COLORS.line, alignSelf: 'center', marginBottom: 10 },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: COLORS.ink },
  confirmBox: { backgroundColor: COLORS.greenSoft, borderWidth: 1, borderColor: COLORS.green, borderRadius: 16, padding: 16, marginTop: 18 },
  tabIcon: { fontSize: 19, color: COLORS.sub, lineHeight: 22 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.surface, paddingBottom: 8 },
  tabItem: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 15, color: COLORS.sub, fontWeight: '600' },
  tabLabelSelected: { color: COLORS.green, fontWeight: '800' },
});

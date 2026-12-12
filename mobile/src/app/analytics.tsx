import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useHosted } from '../cloud/access';
import { errorMessage, type Cursor, type StaffFilters, type StudentDirectory, type StudentProfile } from '../cloud/firebase';
import { basicResult, canReadAnalytics } from '../cloud/results';
import { chartCsv, performanceCharts } from '../engine/performanceCharts';
import { exportChartCsv } from '../data/chartExport';
import { MODES, type Category, type Mode } from '../engine/rules';
import type { Session } from '../engine/types';
import { analysis, percent, seconds, summarize } from '../engine/metrics';
import { BasicResults, CATEGORY } from '../ui/BasicResults';
import { Action, Body, colors, Metric, Page, Panel, s, Title } from '../ui/common';
import { AnalyticsChart } from '../ui/Charts';

type Student = StudentProfile & { uid: string };
const allStudents: StudentDirectory = { search: '', sort: 'name', age: 'all' };
const studentSortOptions = [
  ['name', 'Name A–Z'], ['youngest', 'Youngest first'], ['oldest', 'Oldest first'],
] as const;
const studentAgeOptions = [
  ['all', 'All ages'], ['under10', 'Under 10'], ['10plus', '10 and older'],
] as const;

function DirectoryOptions<T extends string>({ label, options, selected, disabled, onSelect }: {
  label: string;
  options: readonly (readonly [T, string])[];
  selected: T;
  disabled: boolean;
  onSelect(value: T): void;
}) {
  return <View style={directoryStyles.options}>
    <Text style={s.label}>{label}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={directoryStyles.optionRow}>
      {options.map(([value, title]) => {
        const checked = value === selected;
        return <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked, disabled }}
          disabled={disabled} onPress={() => onSelect(value)}
          style={({ pressed }) => [directoryStyles.option, checked && directoryStyles.checked, pressed && { opacity: 0.65 }]}>
          <Text style={[directoryStyles.optionText, checked && directoryStyles.checkedText]}>{title}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}
const modes = (Object.keys(MODES) as Mode[]).filter(mode => mode !== 'pyramid_rotation');

function parseDate(value: string, end: boolean) {
  if (!value.trim()) return undefined;
  const millis = Date.parse(value + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(millis) ||
      new Date(millis).toISOString().slice(0, 10) !== value) throw new Error('Use YYYY-MM-DD for dates.');
  return millis + (end ? 86399999 : 0);
}

export default function StaffAnalytics() {
  const account = useHosted();
  if (!canReadAnalytics(account.role)) return <Page><Action title="Home" secondary onPress={() => router.replace('/')} />
    <Title>Student Analytics</Title><Body>Access denied. A Specialist or Admin account is required.</Body>
    <Action title="Check staff access" secondary onPress={() => void account.refreshRole()} />
  </Page>;
  return <StaffDashboard />;
}

function StaffDashboard() {
  const account = useHosted();
  const { cloud, user, refreshRole } = account;
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState('');
  const [studentDirectory, setStudentDirectory] = useState(allStudents);
  const [studentCursor, setStudentCursor] = useState<Cursor>();
  const [student, setStudent] = useState<Student>();
  const [sessionCursor, setSessionCursor] = useState<Cursor>();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selected, setSelected] = useState<Session>();
  const [category, setCategory] = useState<Category>();
  const [mode, setMode] = useState<Mode>();
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [applied, setApplied] = useState<StaffFilters>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const epoch = useRef(0);

  function invalidate() { epoch.current++; }

  async function work(request: (current: () => boolean) => Promise<void>) {
    const version = ++epoch.current;
    const sameRequest = () => epoch.current === version && cloud.auth.currentUser?.uid === user.uid;
    const current = () => sameRequest() && AppState.currentState !== 'background';
    setBusy(true); setError('');
    try { await request(current); }
    catch (error) {
      if (!current()) return;
      setError(errorMessage(error));
      if ((error as { code?: string }).code === 'permission-denied') {
        setStudents([]); setSessions([]); setSelected(undefined); await refreshRole();
      }
    } finally { if (sameRequest()) setBusy(false); }
  }
  function directory(options: StudentDirectory, after?: Cursor) {
    if (!after) { setStudents([]); setStudentCursor(undefined); setStudentDirectory(options); }
    return work(async current => {
      const page = await cloud.students(user.uid, options, after);
      if (!current()) return;
      setStudents(previous => after ? [...previous, ...page.rows] : page.rows);
      setStudentCursor(page.next);
    });
  }
  function history(target: Student, filters: StaffFilters, after?: Cursor) {
    if (!after) { setSessions([]); setSelected(undefined); setSessionCursor(undefined); }
    return work(async current => {
      const page = await cloud.analytics(user.uid, target.uid, filters, after);
      if (!current()) return;
      setSessions(previous => after ? [...previous, ...page.rows] : page.rows);
      setSessionCursor(page.next);
    });
  }

  useEffect(() => {
    const initial = setTimeout(() => {
      setSearch('');
      setStudent(undefined);
      setSessions([]);
      setSelected(undefined);
      setSessionCursor(undefined);
      void directory(allStudents);
    }, 0);
    const timer = setInterval(() => void refreshRole(), 15000);
    return () => { invalidate(); clearTimeout(initial); clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, user.uid, refreshRole]);

  function submitSearch() {
    if (busy) return;
    Keyboard.dismiss();
    void directory({ ...studentDirectory, search: search.trim() });
  }

  function showAllStudents() {
    setSearch('');
    Keyboard.dismiss();
    void directory(allStudents);
  }

  function apply() {
    if (!student) return;
    try {
      const start = parseDate(from, false), end = parseDate(through, true);
      if (start !== undefined && end !== undefined && start > end) throw new Error('The start date must come before the end date.');
      const next = { category, mode, from: start, through: end };
      setApplied(next); void history(student, next);
    } catch (error) { setError(errorMessage(error)); }
  }

  return <Page><Action title="Home" secondary onPress={() => router.replace('/')} />
    <Title subtitle={cloud.setup.organisation}>Student Analytics</Title>
    {busy && <Body>Loading from your organisation…</Body>}
    {!!error && <Body>{error}</Body>}
    {!student ? <>
      <Panel>
        <View style={directoryStyles.searchRow}>
          <TextInput accessibilityLabel="Search student names" placeholder="Beginning of name" value={search}
            onChangeText={setSearch} onSubmitEditing={submitSearch} returnKeyType="search"
            style={[s.input, directoryStyles.searchInput]} autoCapitalize="none" maxLength={80} />
          <Action title="Search" disabled={busy} onPress={submitSearch} />
        </View>
        <DirectoryOptions label="Sort by" options={studentSortOptions} selected={studentDirectory.sort} disabled={busy}
          onSelect={sort => { if (sort !== studentDirectory.sort) void directory({ ...studentDirectory, sort }); }} />
        <DirectoryOptions label="Age" options={studentAgeOptions} selected={studentDirectory.age} disabled={busy}
          onSelect={age => { if (age !== studentDirectory.age) void directory({ ...studentDirectory, age }); }} />
        {(studentDirectory.search || studentDirectory.age !== 'all' || studentDirectory.sort !== 'name') &&
          <Action title="Reset search and filters" secondary disabled={busy} onPress={showAllStudents} />}
      </Panel>
      <Panel>
        <Text accessibilityRole="header" style={s.subtitle}>
          {studentDirectory.search ? 'Results for “' + studentDirectory.search + '”' :
            studentDirectory.age === 'all' ? 'All students' : 'Students'}
        </Text>
        {!busy && !error && !students.length && <Body>{studentDirectory.search || studentDirectory.age !== 'all'
          ? 'No students match this search or age filter.'
          : 'No students are registered in this organisation yet.'}</Body>}
        {!busy && !!error && <Action title="Reload students" secondary onPress={() => void directory(studentDirectory)} />}
        {students.map(row => <Action key={row.uid} title={row.age === null ? row.name : row.name + ' · age ' + row.age} secondary onPress={() => {
          setStudent(row); setApplied({}); setCategory(undefined); setMode(undefined); setFrom(''); setThrough('');
          void history(row, {});
        }} />)}
        {studentCursor && <Action title="More students" secondary disabled={busy}
          onPress={() => void directory(studentDirectory, studentCursor)} />}
      </Panel>
    </> : <>
      <Action title="Back to students" secondary onPress={() => {
        epoch.current++; setBusy(false); setError(''); setStudent(undefined); setSessions([]);
        setSelected(undefined); setSessionCursor(undefined);
      }} />
      <Title>{student.name}</Title>
      <Panel><Text style={s.subtitle}>Filter sessions</Text>
        <TextInput accessibilityLabel="From date" placeholder="From YYYY-MM-DD (UTC)" value={from} onChangeText={setFrom} style={s.input} maxLength={10} />
        <TextInput accessibilityLabel="Through date" placeholder="Through YYYY-MM-DD (UTC)" value={through} onChangeText={setThrough} style={s.input} maxLength={10} />
        <View><Action title={category ? CATEGORY[category] : 'All categories'} secondary onPress={() => {
          const values = [undefined, 'numbers', 'objects', 'pyramid'] as const;
          setCategory(values[(values.indexOf(category) + 1) % values.length]);
        }} /></View>
        <Body>Tap to cycle through categories or game modes.</Body>
        <Action title={mode ? MODES[mode] : 'All game modes'} secondary onPress={() => {
          const values: (Mode | undefined)[] = [undefined, ...modes]; setMode(values[(values.indexOf(mode) + 1) % values.length]);
        }} />
        <Action title="Apply filters" disabled={busy} onPress={apply} />
      </Panel>
      {!busy && !error && !sessions.length && <Body>No synced sessions match these filters.</Body>}
      {!!sessions.length && <>
        <Title>Session history</Title>
        {sessions.map(session => <Action key={session.id} secondary title={new Date(session.ended_at).toLocaleString() +
          ' · ' + MODES[session.mode] + ' · ' + session.status} onPress={() => setSelected(session)} />)}
        {sessionCursor && <Action title="More sessions" secondary disabled={busy} onPress={() => void history(student, applied, sessionCursor)} />}
        {selected && <><Action title="Show cross-session progress" secondary onPress={() => setSelected(undefined)} />
          <BasicResults result={basicResult(selected)} /></>}
        <ProfessionalResults sessions={selected ? [selected] : sessions} selected={!!selected} filtered={Object.values(applied).some(v => v !== undefined)}
          more={!!sessionCursor} saving={busy}
          checkExportAccess={async () => {
            const { role } = await cloud.role(user.uid);
            if (!canReadAnalytics(role)) throw new Error('Staff access is required to export graphs.');
          }} />
      </>}
    </>}
  </Page>;
}

const directoryStyles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, paddingHorizontal: 10 },
  options: { gap: 5 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: {
    minHeight: 44, justifyContent: 'center', borderRadius: 10, borderWidth: 1,
    borderColor: colors.border, paddingHorizontal: 8, paddingVertical: 6,
  },
  checked: { backgroundColor: colors.pale, borderColor: colors.teal },
  optionText: { color: colors.ink, fontSize: 13 },
  checkedText: { fontWeight: '700' },
});

function ProfessionalResults({ sessions, selected, filtered, more, saving, checkExportAccess }: {
  sessions: Session[]; selected: boolean; filtered: boolean; more: boolean; saving: boolean;
  checkExportAccess(): Promise<void>;
}) {
  const exportInProgress = useRef(false);
  const [exporting, setExporting] = useState(false);
  const sorted = useMemo(() => [...sessions].reverse(), [sessions]);
  const data = useMemo(() => analysis(sorted), [sorted]);
  const totals = summarize(sorted);
  const charts = useMemo(() => performanceCharts(sorted, data), [sorted, data]);
  async function saveGraphs() {
    if (exportInProgress.current) return;
    exportInProgress.current = true;
    setExporting(true);
    try {
      await checkExportAccess();
      const filename = await exportChartCsv(chartCsv(charts), checkExportAccess);
      if (filename) Alert.alert('Graphs saved', filename);
    } catch (error) {
      Alert.alert('Could not export graphs', errorMessage(error));
    } finally {
      exportInProgress.current = false;
      setExporting(false);
    }
  }
  return <>
    <Title>{selected ? 'Selected session' : more ? 'Loaded sessions' : filtered ? 'Filtered results' : 'Lifetime results'}</Title>
    {more && !selected && <Body>Load more sessions to include older results in these totals.</Body>}
    <Panel>
      {Object.entries({
        Sessions: totals.sessions, Rounds: totals.rounds, Correct: totals.correct, Accuracy: percent(totals.accuracy),
        'Error rate': percent(totals.errorRate), 'Best score': totals.best, 'Highest level': totals.highest ?? 'N/A',
        'Average response time': seconds(totals.averageResponse), 'Session duration': seconds(totals.duration),
        'Active duration': seconds(totals.active), 'Lapse count': totals.lapseCount, 'Total lapse time': seconds(totals.lapseTime),
        'Average lapse': seconds(totals.averageLapse), 'Longest lapse': seconds(totals.longestLapse),
        'Progress index': totals.progressIndex === null ? 'N/A' : seconds(totals.progressIndex) + ' per correct round',
      }).map(([label, value]) => <Metric key={label} label={label} value={value} />)}
    </Panel>
    <Title>Performance graphs</Title>
    <Action title={exporting ? 'Saving graphs…' : 'Save graph data as CSV'} secondary
      disabled={saving || exporting} onPress={() => void saveGraphs()} />
    {charts.map(chart => <AnalyticsChart key={chart.id} chart={chart} />)}
    {selected && <>
      <Title>Completed trials</Title>
      {!!sorted[0]?.unscored_trials && <Body>Restarted trials {sorted[0].unscored_trials}</Body>}
      {!data.rounds.length && <Body>No completed trials in this session.</Body>}
      {data.rounds.map((round, index) => <Panel key={index}>
        <View style={trialStyles.header}>
          <Text style={trialStyles.title}>Trial {index + 1}</Text>
          <Text style={[trialStyles.outcome, round.correct ? trialStyles.correct : trialStyles.incorrect]}>
            {round.correct ? 'Correct' : 'Incorrect'}
          </Text>
        </View>
        <Body>{MODES[round.effective_mode]} · Level {round.level} · {seconds(round.response_time_ms)}</Body>
        {!!round.grid_rotation_degrees && <Body>Rotation {round.grid_rotation_degrees}°</Body>}
        <Metric label="Shown" value={round.shown_sequence.join(' → ') || '—'} />
        <Metric label="Expected" value={round.expected_sequence.join(' → ') || '—'} />
        <Metric label="Tapped" value={round.player_sequence.filter(value => value !== -1).join(' → ') || '—'} />
        {round.player_sequence.includes(-1) && <Body>Letter mismatch</Body>}
      </Panel>)}
    </>}
    <Body>Gameplay measures are reported by the app and describe practice performance.</Body>
  </>;
}

const trialStyles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '700', color: colors.ink },
  outcome: { fontWeight: '700', fontSize: 14, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  correct: { backgroundColor: '#e4f3e8', color: '#205b33' },
  incorrect: { backgroundColor: '#fae9e5', color: '#873d2e' },
});

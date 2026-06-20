import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, ClipboardList, Lock, MonitorUp, RotateCcw, Send } from 'lucide-react';
import { hasSupabase, supabase } from './supabaseClient';

const ADMIN_PASSWORD = '1121';
const assetUrl = (path) => `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;

const questions = [
  { id: 'q1', image: assetUrl('/images/quiz-1.png'), group: '前半', prompt: 'この食器の名前は？', type: 'text' },
  { id: 'q2', image: assetUrl('/images/quiz-2.png'), group: '前半', prompt: 'この食器の名前は？', type: 'text' },
  { id: 'q3', image: assetUrl('/images/quiz-3.png'), group: '前半', prompt: 'この食器の名前は？', type: 'text' },
  { id: 'q4', image: assetUrl('/images/sara.png'), group: '後半', prompt: 'この食器の名前は？', type: 'text' },
  { id: 'q5', image: assetUrl('/images/nabe.png'), group: '後半', prompt: 'この食器の名前は？', type: 'text' },
  { id: 'q6', image: assetUrl('/images/chawan.png'), group: '後半', prompt: 'この食器の名前は？', type: 'text' },
  {
    id: 'q7',
    image: assetUrl('/images/rainbow.png'),
    extraImage: assetUrl('/images/rainbow-colors.webp'),
    group: '追加問題',
    prompt: '何色に見えるか？',
    type: 'choice',
    options: ['3', '4', '5', '6', '7', '8', '9', '10'],
  },
];

const comparisonPages = [
  { label: 'A', before: 'q1', after: 'q4', title: '比較 A' },
  { label: 'B', before: 'q2', after: 'q5', title: '比較 B' },
  { label: 'C', before: 'q3', after: 'q6', title: '比較 C' },
];

const phaseLabels = {
  first: '前半の回答中',
  firstResults: '前半の結果表示中',
  second: '後半の回答中',
  finalResults: '6問の結果表示中',
  rainbow: '虹の回答中',
  rainbowResults: '虹の結果表示中',
};

const colors = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#dc2626', '#0891b2', '#64748b', '#ca8a04'];
const localVotesKey = 'bunsetsu-votes';
const localStateKey = 'bunsetsu-state';
const initialClassState = { phase: 'first', updated_at: new Date().toISOString() };

function normalizeAnswer(value) {
  return String(value).replace(/\s+/g, ' ').trim();
}

function readLocalVotes() {
  try {
    return JSON.parse(localStorage.getItem(localVotesKey) || '[]');
  } catch {
    return [];
  }
}

function writeLocalVotes(votes) {
  localStorage.setItem(localVotesKey, JSON.stringify(votes));
  window.dispatchEvent(new Event('bunsetsu-local-sync'));
}

function readLocalState() {
  try {
    return JSON.parse(localStorage.getItem(localStateKey) || JSON.stringify(initialClassState));
  } catch {
    return initialClassState;
  }
}

function writeLocalState(state) {
  localStorage.setItem(localStateKey, JSON.stringify(state));
  window.dispatchEvent(new Event('bunsetsu-local-sync'));
}

function getActiveRange(phase) {
  if (phase === 'second') return [3, 4, 5];
  if (phase === 'rainbow') return [6];
  return [0, 1, 2];
}

function questionNumber(question) {
  return questions.findIndex((item) => item.id === question.id) + 1;
}

function App() {
  const [mode, setMode] = useState('answer');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState({});
  const [votes, setVotes] = useState([]);
  const [classState, setClassState] = useState(initialClassState);
  const [pageIndex, setPageIndex] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState('');

  const activeRange = getActiveRange(classState.phase);
  const currentQuestion = questions[currentIndex];
  const isAnswering = ['first', 'second', 'rainbow'].includes(classState.phase);
  const isCurrentQuestionOpen = isAnswering && activeRange.includes(currentIndex);

  useEffect(() => {
    let votesChannel;
    let stateChannel;

    async function load() {
      if (!hasSupabase) {
        setVotes(readLocalVotes());
        setClassState(readLocalState());
        return;
      }

      const [{ data: voteRows, error: votesError }, { data: stateRow, error: stateError }] = await Promise.all([
        supabase.from('votes').select('id, question_id, answer, created_at').order('created_at', { ascending: true }),
        supabase.from('class_state').select('phase, updated_at').eq('id', 'main').maybeSingle(),
      ]);

      if (votesError || stateError) {
        setNotice('Supabaseの読み込みに失敗しました。ローカル表示に切り替えています。');
        setVotes(readLocalVotes());
        setClassState(readLocalState());
        return;
      }

      setVotes(voteRows ?? []);
      setClassState(stateRow ?? initialClassState);

      votesChannel = supabase
        .channel('classroom-votes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'votes' }, (payload) => {
          if (payload.eventType === 'INSERT') setVotes((prev) => [...prev, payload.new]);
          if (payload.eventType === 'DELETE') setVotes((prev) => prev.filter((vote) => vote.id !== payload.old.id));
        })
        .subscribe();

      stateChannel = supabase
        .channel('classroom-state')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_state' }, (payload) => {
          if (payload.new?.id === 'main') setClassState({ phase: payload.new.phase, updated_at: payload.new.updated_at });
        })
        .subscribe();
    }

    load();

    const syncLocal = () => {
      if (!hasSupabase) {
        setVotes(readLocalVotes());
        setClassState(readLocalState());
      }
    };
    window.addEventListener('storage', syncLocal);
    window.addEventListener('bunsetsu-local-sync', syncLocal);

    return () => {
      window.removeEventListener('storage', syncLocal);
      window.removeEventListener('bunsetsu-local-sync', syncLocal);
      if (votesChannel) supabase.removeChannel(votesChannel);
      if (stateChannel) supabase.removeChannel(stateChannel);
    };
  }, []);

  useEffect(() => {
    const range = getActiveRange(classState.phase);
    if (['first', 'second', 'rainbow'].includes(classState.phase) && !range.includes(currentIndex)) {
      setCurrentIndex(range[0]);
    }
  }, [classState.phase, currentIndex]);

  const summaries = useMemo(() => {
    return questions.reduce((acc, question) => {
      const countMap = new Map();
      votes
        .filter((vote) => vote.question_id === question.id)
        .forEach((vote) => {
          const key = normalizeAnswer(vote.answer);
          if (!key) return;
          countMap.set(key, (countMap.get(key) ?? 0) + 1);
        });

      const rows = [...countMap.entries()].sort((a, b) => {
        if (question.type === 'choice') return Number(a[0]) - Number(b[0]);
        return b[1] - a[1] || a[0].localeCompare(b[0], 'ja');
      });

      acc[question.id] = rows.map(([name, value], index) => ({ name, value, color: colors[index % colors.length] }));
      return acc;
    }, {});
  }, [votes]);

  const currentCount = votes.filter((vote) => vote.question_id === currentQuestion.id).length;
  const resultQuestionIds = classState.phase === 'firstResults' ? ['q1', 'q2', 'q3'] : questions.slice(0, 6).map((question) => question.id);

  async function submitAnswer() {
    const normalized = normalizeAnswer(answer);
    if (!normalized) {
      setNotice('回答を入力してください。');
      return;
    }
    if (!isCurrentQuestionOpen) {
      setNotice('現在はこの問題に回答できません。');
      return;
    }

    setIsSending(true);
    setNotice('');
    const payload = { question_id: currentQuestion.id, answer: normalized };

    if (hasSupabase) {
      const { error } = await supabase.from('votes').insert(payload);
      if (error) {
        setNotice('送信に失敗しました。接続設定を確認してください。');
        setIsSending(false);
        return;
      }
    } else {
      writeLocalVotes([...readLocalVotes(), { ...payload, id: crypto.randomUUID(), created_at: new Date().toISOString() }]);
    }

    setSubmitted((prev) => ({ ...prev, [currentQuestion.id]: normalized }));
    setAnswer('');
    setIsSending(false);
  }

  function goNextQuestion() {
    const position = activeRange.indexOf(currentIndex);
    if (position >= 0 && position < activeRange.length - 1) {
      setCurrentIndex(activeRange[position + 1]);
      setAnswer('');
      setNotice('');
    }
  }

  function goPrevQuestion() {
    const position = activeRange.indexOf(currentIndex);
    if (position > 0) {
      setCurrentIndex(activeRange[position - 1]);
      setAnswer('');
      setNotice('');
    }
  }

  async function updatePhase(phase) {
    const nextState = { phase, updated_at: new Date().toISOString() };
    setNotice('');

    if (hasSupabase) {
      const { error } = await supabase.from('class_state').upsert({ id: 'main', ...nextState });
      if (error) {
        setNotice('状態の更新に失敗しました。Supabase設定を確認してください。');
        return;
      }
    } else {
      writeLocalState(nextState);
    }

    setClassState(nextState);
    if (phase === 'first') setCurrentIndex(0);
    if (phase === 'second') setCurrentIndex(3);
    if (phase === 'rainbow') setCurrentIndex(6);
    if (phase === 'finalResults') setPageIndex(0);
  }

  function resetLocal() {
    if (hasSupabase) {
      setNotice('Supabase利用時の削除は管理画面で votes テーブルを削除してください。');
      return;
    }
    writeLocalVotes([]);
    writeLocalState(initialClassState);
    setSubmitted({});
    setCurrentIndex(0);
    setPageIndex(0);
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-950">
      <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.22em] text-slate-500">Bunsetsu Quiz</p>
            <h1 className="text-2xl font-black tracking-tight sm:text-4xl">{currentQuestion?.prompt ?? 'この食器の名前は？'}</h1>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white p-1 shadow-sm">
            <button className={`nav-pill ${mode === 'answer' ? 'nav-pill-active' : ''}`} onClick={() => setMode('answer')}>
              <ClipboardList size={18} /> 回答
            </button>
            <button className={`nav-pill ${mode === 'admin' ? 'nav-pill-active' : ''}`} onClick={() => setMode('admin')}>
              <MonitorUp size={18} /> 管理者
            </button>
          </div>
        </header>

        {mode === 'answer' ? (
          <AnswerView
            currentIndex={currentIndex}
            currentQuestion={currentQuestion}
            classState={classState}
            isCurrentQuestionOpen={isCurrentQuestionOpen}
            answer={answer}
            setAnswer={setAnswer}
            submitted={submitted}
            isSending={isSending}
            notice={notice}
            currentCount={currentCount}
            goPrevQuestion={goPrevQuestion}
            goNextQuestion={goNextQuestion}
            submitAnswer={submitAnswer}
            setCurrentIndex={setCurrentIndex}
            activeRange={activeRange}
          />
        ) : (
          <AdminView
            classState={classState}
            updatePhase={updatePhase}
            resetLocal={resetLocal}
            summaries={summaries}
            resultQuestionIds={resultQuestionIds}
            pageIndex={pageIndex}
            setPageIndex={setPageIndex}
            notice={notice}
          />
        )}
      </div>
    </main>
  );
}

function AnswerView({ currentIndex, currentQuestion, classState, isCurrentQuestionOpen, answer, setAnswer, submitted, isSending, notice, currentCount, goPrevQuestion, goNextQuestion, submitAnswer, setCurrentIndex, activeRange }) {
  const alreadySubmitted = submitted[currentQuestion.id];
  const resultPhase = ['firstResults', 'finalResults', 'rainbowResults'].includes(classState.phase);
  const waitingAfterRound = ['first', 'second', 'rainbow'].includes(classState.phase) && activeRange.every((index) => submitted[questions[index].id]);

  if (resultPhase || waitingAfterRound) {
    return <WaitingView classState={classState} />;
  }

  return (
    <section className="grid flex-1 items-center gap-8 py-8 lg:grid-cols-[1fr_0.92fr]">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-600">
            第{currentIndex + 1}問 / {questions.length}
          </span>
          <span className="text-sm font-bold text-slate-500">回答数 {currentCount}</span>
        </div>
        <img src={currentQuestion.image} alt="出題画像" className="h-[48vh] min-h-80 w-full rounded-md object-contain" />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <p className="mb-2 text-sm font-bold text-slate-500">{currentQuestion.group}</p>
        <h2 className="text-3xl font-black tracking-tight text-slate-950 sm:text-5xl">{currentQuestion.prompt}</h2>

        <div className="mt-8">
          <span className="mb-2 block text-sm font-bold text-slate-600">あなたの回答</span>
          {currentQuestion.type === 'choice' ? (
            <div className="grid grid-cols-4 gap-3">
              {currentQuestion.options.map((option) => (
                <button key={option} className={`choice-number ${answer === option ? 'choice-number-active' : ''}`} onClick={() => setAnswer(option)} disabled={!isCurrentQuestionOpen || alreadySubmitted}>
                  {option}
                </button>
              ))}
            </div>
          ) : (
            <input
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-4 text-2xl font-bold outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitAnswer();
              }}
              disabled={!isCurrentQuestionOpen || alreadySubmitted}
            />
          )}
        </div>

        <button className="primary-button mt-5 w-full" onClick={submitAnswer} disabled={isSending || alreadySubmitted || !isCurrentQuestionOpen}>
          <Send size={20} />
          {alreadySubmitted ? `送信済み：${alreadySubmitted}` : isSending ? '送信中...' : '回答を送信'}
        </button>

        {notice && <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 font-bold text-amber-800">{notice}</p>}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <button className="secondary-button" onClick={goPrevQuestion} disabled={activeRange.indexOf(currentIndex) === 0}>
            <ChevronLeft size={18} /> 前へ
          </button>
          <div className="flex gap-2">
            {activeRange.map((index) => (
              <button
                key={questions[index].id}
                className={`h-3 w-10 rounded-full transition ${index === currentIndex ? 'bg-blue-600' : submitted[questions[index].id] ? 'bg-emerald-500' : 'bg-slate-300'}`}
                onClick={() => setCurrentIndex(index)}
                aria-label={`第${index + 1}問へ`}
              />
            ))}
          </div>
          <button className="secondary-button" onClick={goNextQuestion} disabled={activeRange.indexOf(currentIndex) === activeRange.length - 1}>
            次へ <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}

function WaitingView({ classState }) {
  const text =
    classState.phase === 'firstResults'
      ? '前半3問の集計結果を表示中です。'
      : classState.phase === 'finalResults'
        ? '6問の集計結果を表示中です。'
        : classState.phase === 'rainbowResults'
          ? '虹の問題の集計結果を表示中です。'
          : '回答が完了しました。先生の操作を待ってください。';

  return (
    <section className="flex flex-1 items-center justify-center py-12">
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="mb-3 text-sm font-bold uppercase tracking-[0.2em] text-slate-500">Waiting</p>
        <h2 className="text-3xl font-black tracking-tight sm:text-5xl">待機中</h2>
        <p className="mt-5 text-xl font-bold text-slate-600">{text}</p>
      </div>
    </section>
  );
}

function AdminView({ classState, updatePhase, resetLocal, summaries, resultQuestionIds, pageIndex, setPageIndex, notice }) {
  const [password, setPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const showResults = ['firstResults', 'finalResults', 'rainbowResults'].includes(classState.phase);
  const page = comparisonPages[pageIndex];

  function unlockAdmin() {
    if (password === ADMIN_PASSWORD) {
      setUnlocked(true);
      setPasswordError('');
      return;
    }
    setPasswordError('管理者パスが違います。');
  }

  return (
    <section className="flex flex-1 flex-col gap-6 py-6">
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-slate-500">現在の状態</p>
            <h2 className="text-3xl font-black tracking-tight">{phaseLabels[classState.phase]}</h2>
          </div>
          {unlocked ? (
            <AdminCommands classState={classState} updatePhase={updatePhase} resetLocal={resetLocal} />
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-slate-500">管理者パス</span>
                <input
                  className="h-12 w-36 rounded-lg border border-slate-300 px-3 text-lg font-bold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') unlockAdmin();
                  }}
                />
              </label>
              <button className="secondary-button" onClick={unlockAdmin}>
                <Lock size={18} /> 解除
              </button>
            </div>
          )}
        </div>
        {passwordError && <p className="mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 font-bold text-rose-800">{passwordError}</p>}
        {notice && <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 font-bold text-amber-800">{notice}</p>}
      </div>

      {showResults ? (
        classState.phase === 'finalResults' ? (
          <>
            <div className="flex items-center justify-center gap-3">
              <button className="secondary-button" onClick={() => setPageIndex((index) => Math.max(0, index - 1))} disabled={pageIndex === 0}>
                <ChevronLeft size={18} /> 戻る
              </button>
              <span className="rounded-full border border-slate-200 bg-white px-5 py-2 text-lg font-black shadow-sm">{page.title}</span>
              <button className="secondary-button" onClick={() => setPageIndex((index) => Math.min(comparisonPages.length - 1, index + 1))} disabled={pageIndex === comparisonPages.length - 1}>
                次へ <ChevronRight size={18} />
              </button>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <ResultCard question={questions.find((question) => question.id === page.before)} data={summaries[page.before] ?? []} />
              <ResultCard question={questions.find((question) => question.id === page.after)} data={summaries[page.after] ?? []} />
            </div>
          </>
        ) : (
          <div className={classState.phase === 'firstResults' ? 'grid gap-5 lg:grid-cols-3' : 'grid gap-5'}>
            {(classState.phase === 'rainbowResults' ? ['q7'] : resultQuestionIds).map((id) => (
              <ResultCard key={id} question={questions.find((question) => question.id === id)} data={summaries[id] ?? []} />
            ))}
          </div>
        )
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-xl font-bold text-slate-500">
          回答中です。結果を出すタイミングで「集計結果を表示」を押してください。
        </div>
      )}
    </section>
  );
}

function AdminCommands({ classState, updatePhase, resetLocal }) {
  return (
    <div className="flex flex-wrap gap-3">
      {classState.phase === 'first' && (
        <button className="primary-button" onClick={() => updatePhase('firstResults')}>
          <BarChart3 size={20} /> 集計結果を表示
        </button>
      )}
      {classState.phase === 'firstResults' && (
        <button className="primary-button" onClick={() => updatePhase('second')}>
          次の問題へ <ChevronRight size={20} />
        </button>
      )}
      {classState.phase === 'second' && (
        <button className="primary-button" onClick={() => updatePhase('finalResults')}>
          <BarChart3 size={20} /> 集計結果を表示
        </button>
      )}
      {classState.phase === 'finalResults' && (
        <button className="primary-button" onClick={() => updatePhase('rainbow')}>
          虹の問題へ <ChevronRight size={20} />
        </button>
      )}
      {classState.phase === 'rainbow' && (
        <button className="primary-button" onClick={() => updatePhase('rainbowResults')}>
          <BarChart3 size={20} /> 集計結果を表示
        </button>
      )}
      <button className="secondary-button" onClick={() => updatePhase('first')}>最初から</button>
      <button className="secondary-button" onClick={resetLocal}>
        <RotateCcw size={18} /> ローカルリセット
      </button>
    </div>
  );
}

function ResultCard({ question, data }) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const topRows = data.slice(0, 8);

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-slate-500">
            第{questionNumber(question)}問 / {question.group}
          </p>
          <h3 className="text-3xl font-black tracking-tight">{question.prompt}</h3>
        </div>
        <div className="rounded-lg bg-slate-950 px-4 py-3 text-center text-white">
          <p className="text-xs font-bold">回答</p>
          <p className="text-3xl font-black">{total}</p>
        </div>
      </div>

      <div className={question.extraImage ? 'mb-6 grid gap-4 md:grid-cols-2' : 'mb-6'}>
        <img src={question.image} alt="出題画像" className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain" />
        {question.extraImage && <img src={question.extraImage} alt="虹の色分け" className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain" />}
      </div>

      {total ? (
        <div className="grid items-center gap-5">
          <DonutChart data={topRows} total={total} />
          <div className="space-y-3">
            {topRows.map((item) => {
              const percent = Math.round((item.value / total) * 100);
              return (
                <div key={item.name}>
                  <div className="mb-1 flex items-baseline justify-between gap-3">
                    <span className="truncate text-xl font-black">{item.name}</span>
                    <span className="text-2xl font-black">{percent}%</span>
                  </div>
                  <div className="h-4 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: item.color }} />
                  </div>
                  <p className="mt-1 text-right text-sm font-bold text-slate-500">{item.value}票</p>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex h-64 items-center justify-center rounded-lg bg-slate-50 text-2xl font-black text-slate-400">未回答</div>
      )}
    </article>
  );
}

function DonutChart({ data, total }) {
  let cumulative = 0;
  const radius = 76;
  const strokeWidth = 26;
  const center = 100;
  const circumference = 2 * Math.PI * radius;

  return (
    <svg viewBox="0 0 200 200" className="mx-auto h-64 w-64" role="img" aria-label="回答の円グラフ">
      <circle cx={center} cy={center} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={strokeWidth} />
      {data.map((item) => {
        const fraction = item.value / total;
        const dashLength = data.length === 1 ? circumference : Math.max(fraction * circumference - 1.5, 0);
        const rotation = cumulative * 360 - 90;
        cumulative += fraction;
        return (
          <circle
            key={item.name}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={item.color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${dashLength} ${circumference}`}
            strokeLinecap={data.length === 1 ? 'butt' : 'round'}
            transform={`rotate(${rotation} ${center} ${center})`}
          />
        );
      })}
      <text x="100" y="96" textAnchor="middle" className="fill-slate-950 text-3xl font-black">
        {total}
      </text>
      <text x="100" y="122" textAnchor="middle" className="fill-slate-500 text-sm font-bold">
        票
      </text>
    </svg>
  );
}

export default App;

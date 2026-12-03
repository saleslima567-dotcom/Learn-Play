import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { A, C, L, Q } from '../model';

type Api = <T>(path: string, init?: RequestInit) => Promise<T>;
type Lesson = L & { status: 'draft' | 'published' | 'archived' };
type EditableAssessment = Omit<A, 'questions'> & { passing_score: number; questions: (Q & { correct_option: number })[] };
type Snapshot = { lessons: Lesson[]; assessment: EditableAssessment | null };
type QuestionDraft = { key: string; prompt: string; options: string[]; correct_option: number };
const blankLesson = { id: '', title: '', description: '', duration_seconds: 600, status: 'draft' as const };
const blankQuestion = () => ({ key: crypto.randomUUID(), prompt: '', options: ['', ''], correct_option: 0 });

export function TeacherCourseEditor({ course, api, changed }: { course: C; api: Api; changed: () => void }) {
  const path = `/api/v1/instructor/courses/${course.id}`;
  const query = useQuery({
    queryKey: ['teacher-editor', course.id],
    queryFn: ({signal}) => api<Snapshot>(`${path}/editor`, {signal}),
    gcTime: 0,
  });

  if (query.isPending) return <p role="status">Carregando conteúdo do curso…</p>;
  if (query.isError) return <div role="alert"><p>{query.error.message}</p>
    <button type="button" className="back" onClick={() => void query.refetch()}>Tentar novamente</button></div>;

  return <div className="teacher-editor">
    <LessonEditor snapshot={query.data} api={api} path={path} changed={() => {
      void query.refetch();
      changed();
    }}/>
    <AssessmentEditor assessment={query.data.assessment} api={api} path={path}/>
  </div>;
}

function LessonEditor({ snapshot, api, path, changed }: { snapshot: Snapshot; api: Api; path: string; changed: () => void }) {
  const [lesson, setLesson] = useState<Lesson>(blankLesson);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  return <form className="panel" onSubmit={async event => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage('');
    setError('');
    const { id, title, description, duration_seconds, status } = lesson;
    try {
      const result = await api<{ lesson: L; status: Lesson['status'] }>(`${path}/lessons${id ? `/${id}` : ''}`, {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify({ title, description, duration_seconds, status }),
      });
      setLesson({ ...result.lesson, status: result.status ?? status });
      setMessage('Aula salva.');
      changed();
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }}>
    <h3>Editar aulas</h3>
    <fieldset disabled={saving}>
      <label>Aula<select value={lesson.id} onChange={event => {
        setLesson(snapshot.lessons.find(item => item.id === event.target.value) ?? blankLesson);
        setMessage('');
        setError('');
      }}>
        <option value="">Nova aula</option>
        {snapshot.lessons.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        {lesson.id && !snapshot.lessons.some(item => item.id === lesson.id) && <option value={lesson.id}>{lesson.title}</option>}
      </select></label>
      <label>Título da aula<input required minLength={3} maxLength={140} value={lesson.title}
        onChange={event => setLesson({...lesson, title: event.target.value})}/></label>
      <label>Conteúdo da aula<textarea required rows={8} maxLength={20000} value={lesson.description}
        onChange={event => setLesson({...lesson, description: event.target.value})}/></label>
      <label>Duração em segundos<input required type="number" min={60} max={14400} value={lesson.duration_seconds || ''}
        onChange={event => setLesson({...lesson, duration_seconds: Number(event.target.value)})}/></label>
      <label>Visibilidade<select value={lesson.status}
        onChange={event => setLesson({...lesson, status: event.target.value as Lesson['status']})}>
        <option value="draft">Rascunho</option><option value="published">Publicada</option>
        {lesson.id && <option value="archived">Arquivada</option>}
      </select></label>
      <button type="submit" className="primary">{saving ? 'Salvando…' : 'Salvar aula'}</button>
    </fieldset>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}

function AssessmentEditor({ assessment, api, path }: { assessment: EditableAssessment | null; api: Api; path: string }) {
  const [title, setTitle] = useState(assessment?.title ?? '');
  const [passingScore, setPassingScore] = useState(assessment?.passing_score ?? 70);
  const [maxAttempts, setMaxAttempts] = useState(assessment?.max_attempts ?? 3);
  const [questions, setQuestions] = useState<QuestionDraft[]>(() => assessment?.questions.map(question => ({ ...question, key: question.id })) ?? [blankQuestion()]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  return <form className="panel" onSubmit={async event => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await api(`${path}/assessment`, { method: 'PUT', body: JSON.stringify({
        title, passing_score: passingScore, max_attempts: maxAttempts,
        questions: questions.map(({prompt, options, correct_option}) => ({prompt, options, correct_option})),
      }) });
      setMessage('Avaliação salva.');
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }}>
    <h3>Editar avaliação</h3>
    <fieldset disabled={saving}>
      <label>Título da avaliação<input required maxLength={140} value={title} onChange={event => setTitle(event.target.value)}/></label>
      <label>Nota mínima (de 0 a 100)<input type="number" required min={0} max={100} value={Number.isNaN(passingScore) ? '' : passingScore}
        onChange={event => setPassingScore(event.target.valueAsNumber)}/></label>
      <label>Tentativas por versão<input type="number" required min={1} max={10} value={maxAttempts || ''}
        onChange={event => setMaxAttempts(Number(event.target.value))}/></label>
      {questions.map((question, index) => {
        function update(next: Partial<typeof question>) {
          setQuestions(current => current.map(item => item.key === question.key ? {...item, ...next} : item));
        }
        function removeOption(indexToRemove: number) {
          const options = question.options.filter((_, position) => position !== indexToRemove);
          const correct = question.correct_option === indexToRemove ? 0 :
            question.correct_option > indexToRemove ? question.correct_option - 1 : question.correct_option;
          update({ options, correct_option: correct });
        }
        return <fieldset className="teacher-question" key={question.key}>
          <legend>Questão {index + 1}</legend>
          <label>Enunciado<textarea required maxLength={400} value={question.prompt}
            onChange={event => update({prompt: event.target.value})}/></label>
          {question.options.map((option, position) => <div className="teacher-option" key={position}>
            <label>Alternativa {position + 1}<input required maxLength={400} value={option}
              onChange={event => update({options: question.options.map((value, ix) => ix === position ? event.target.value : value)})}/></label>
            {question.options.length > 2 && <button type="button" className="back" onClick={() => removeOption(position)}>Remover alternativa {position + 1}</button>}
          </div>)}
          {question.options.length < 10 && <button type="button" className="back"
            onClick={() => update({options: [...question.options, '']})}>Adicionar alternativa</button>}
          <label>Alternativa correta<select value={question.correct_option} onChange={event => update({correct_option: Number(event.target.value)})}>
            {question.options.map((_, position) => <option key={position} value={position}>Alternativa {position + 1}</option>)}
          </select></label>
          {questions.length > 1 && <button type="button" className="back"
            onClick={() => setQuestions(current => current.filter(item => item.key !== question.key))}>Remover questão {index + 1}</button>}
        </fieldset>;
      })}
      <div className="classroom-actions">
        {questions.length < 30 && <button type="button" className="back" onClick={() => setQuestions(current => [...current, blankQuestion()])}>Adicionar questão</button>}
        <button type="submit" className="primary">{saving ? 'Salvando…' : 'Salvar avaliação'}</button>
      </div>
    </fieldset>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </form>;
}

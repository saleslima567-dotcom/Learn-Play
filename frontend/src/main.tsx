// TypeScript / frontend/src/main.tsx / React 19 + Vite 8 / LearnPlay web client
import React,{lazy,Suspense,useEffect,useState}from'react';import{createRoot}from'react-dom/client';import{ArrowRight,GraduationCap,LogOut,Moon,Search,Sun}from'lucide-react';import { Detail, Mine } from './components/CatalogPages';
import { AboutPage, Favorites, HelpPage } from './components/StudentPages';
import { WeeklyMission } from './features/WeeklyMission';
import type { U, L, A, C, E, AssessmentResult } from './model';
import { PaymentCheckout, readPaymentEnrollment } from './features/PaymentCheckout';
import { CourseExplorer } from './features/CourseExplorer';
import { Discovery, readDiscoveryPage } from './features/Discovery';
import { hasWrittenPythonCourse } from './features/pythonLessons';
import { lessonModules, writtenLessonFor } from './features/writtenLessons';
import { ModuleReview, checkedAnswers, changedReviewStorage, readReviewStates, saveReviewAnswer } from './features/ModuleReview';
import type { ReviewAnswer } from './features/ModuleReview';
import { isGenericSeedAssessment, reviewForModule } from './features/moduleReviews';
import { FormStatesDemo, ModuleWorkshop } from './features/ClassroomPractice';
import { lessonGuides, moduleWorkshops } from './features/lessonWorkshops';
import { PythonMaterials, PythonPractice } from './features/PythonPractice';
import type { PracticeAnswers } from './features/PythonPractice';
import { courseGuide } from './features/coursePractice';
import { useScrollReveal } from './motion/useScrollReveal';
import { motion, useReducedMotion } from 'motion/react';
import { Toaster, toast } from 'sonner';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import'./index.css';import'./features/learning-experience.css';import'./style.css';import'./design-refresh.css';import'./motion.css';
import './features/trails.css';
const TeacherCourseEditor = lazy(() => import('./features/TeacherCourseEditor').then(module => ({ default: module.TeacherCourseEditor })));
const Auth = lazy(() => import('./features/Auth'));
const ConfirmEmail = lazy(() => import('./features/ConfirmEmail'));
const ResetPassword = lazy(() => import('./features/ResetPassword'));
const recoveryByCode = import.meta.env.VITE_PASSWORD_RECOVERY_MODE === 'code';
const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } });
let csrf='';
async function api<T>(path:string,init:RequestInit={},csrfRetry=false):Promise<T>{const h=new Headers(init.headers);if(init.body)h.set('Content-Type','application/json');const mutating=['POST','PUT','PATCH','DELETE'].includes((init.method||'GET').toUpperCase());if(mutating){if(!csrf)csrf=(await api<{csrf_token:string}>('/api/v1/auth/csrf')).csrf_token;h.set('X-CSRF-Token',csrf)}const r=await fetch(path,{...init,headers:h,credentials:'include'});if(r.status===204)return undefined as T;const d=await r.json().catch(()=>({}));if(!r.ok&&r.status===403&&mutating&&!csrfRetry&&/csrf/i.test(d.detail||'')){csrf='';csrf=(await api<{csrf_token:string}>('/api/v1/auth/csrf')).csrf_token;return api<T>(path,init,true)}if(r.status===401&&!path.startsWith('/api/v1/auth/')) window.dispatchEvent(new Event('learnplay-session-ended'));if(!r.ok)throw Error(d.detail||`Erro ${r.status}`);return d}
const initialView = () => readPaymentEnrollment() ? 'payment' : readDiscoveryPage();
const cats=['Todos','Programação','Design','Tecnologia','Negócios'];
function App(){const queryClient = useQueryClient();const[user,SUser]=useState<U|null>(null),[enrollments,SE]=useState<E[]>([]),[course,SActive]=useState<C|null>(null),[cat,SCat]=useState(''),[level,setLevel]=useState(''),[search,SS]=useState(''),[view,setView]=useState<string>(initialView),[selectedLesson,setSelectedLesson]=useState<string>(),[modal,SM]=useState(''),[loading,SL]=useState(true),[drawer,SD]=useState(false),[theme,STheme]=useState<'light'|'dark'>(()=>{try{return localStorage.getItem('learnplay-theme')==='dark'?'dark':'light'}catch{return'light'}});useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.classList.toggle('dark',theme==='dark');document.documentElement.style.colorScheme=theme;try{localStorage.setItem('learnplay-theme',theme)}catch{}},[theme]);const note=(message:string)=>toast(message,{duration:4500});const reduceMotion=useReducedMotion();
const resetAvailability = useQuery({
  queryKey: ['password-reset-availability'],
  queryFn: ({signal}) => api<{enabled:boolean}>('/api/v1/auth/password-reset/availability', {signal}),
  enabled: modal === 'forgot',
  staleTime: 0,
});
useEffect(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('entrar') === '1' || params.get('cadastro') === '1') {
    SM(params.get('cadastro') === '1' ? 'register' : 'login');
    window.history.replaceState(null, '', location.pathname);
  }
}, []);
function SV(next: string) {
  if (next !== 'payment' && readPaymentEnrollment()) {
    const url = new URL(window.location.href);
    url.search = '';
    window.history.pushState(null, '', url);
  }
  if (readDiscoveryPage() !== 'home' && next !== 'topics' && next !== 'projects' && next !== 'weekly') {
    const url = new URL(window.location.href);
    url.searchParams.delete('secao');
    url.searchParams.delete('tema');
    url.searchParams.delete('nivel');
    window.history.pushState(null, '', url);
  }
  setView(next);
}
const menuToggle = React.useRef<HTMLButtonElement>(null);
const lastSignedOutEmail = React.useRef('');

function goToPage(next: string) {
  const focusPage = drawer || Boolean(document.activeElement?.closest('main, footer'));
  SD(false);
  SActive(null);
  SV(next);
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (focusPage) {
    requestAnimationFrame(() => {
      const heading = document.querySelector<HTMLHeadingElement>('main h1');
      if (!heading) return;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    });
  }
}

function openPayment(enrollmentId: string) {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ pagamento: enrollmentId }).toString();
  window.history.pushState(null, '', url);
  goToPage('payment');
}

function scrollToCourses() {
  const heading = document.getElementById('catalog-heading');
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'instant' : 'smooth' });
}

useEffect(() => {
  const restore = () => { SActive(null); SD(false); setView(initialView()); };
  window.addEventListener('popstate', restore);
  return () => window.removeEventListener('popstate', restore);
}, []);
const courseQuery = useQuery({ queryKey: ['catalog','courses',user?.id??'public'], queryFn: async ({signal}) => {
  const catalog = new Map<string, C>();
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({limit: '50'});
    if (cursor) params.set('cursor', cursor);
    const page: {items: C[]; next_cursor: string | null} = await api(`/api/v1/courses?${params}`, {signal});
    for (const item of page.items) catalog.set(item.id, item);
    cursor = page.next_cursor;
  } while (cursor);
  return [...catalog.values()];
} });
const courses = courseQuery.data ?? [];
const favoritesOptions = {
  queryKey: ['favorites', user?.id] as const,
  queryFn: async ({signal}: {signal: AbortSignal}) =>
    (await api<{items:C[]}>('/api/v1/me/favorites', {signal})).items,
};
const favoritesQuery = useQuery({ ...favoritesOptions, enabled: user?.role === 'student' });
const favorites = favoritesQuery.data ?? [];
const changingFavorites = React.useRef(new Set<string>());
async function refresh(){await queryClient.invalidateQueries({queryKey:['catalog','courses']});if(user)SE((await api<{items:E[]}>('/api/v1/me/enrollments')).items)}useEffect(()=>{void(async()=>{try{csrf=(await api<{csrf_token:string}>('/api/v1/auth/csrf')).csrf_token;const me=await api<{user:U}>('/api/v1/me').catch(()=>null);if(me)SUser(me.user);await queryClient.invalidateQueries({queryKey:['catalog','courses']})}catch(e){note((e as Error).message)}finally{SL(false)}})()},[]);useEffect(()=>{if(user){void api<{items:E[]}>('/api/v1/me/enrollments').then(x=>SE(x.items)).catch(e=>note(e.message))}else{SE([])}},[user]);
useEffect(() => {
  if (!user) return;
  const endSession = () => {
    csrf = '';
    SUser(null);
    SE([]);
    queryClient.removeQueries({queryKey: ['favorites', user.id], exact: true});
    SActive(null);
    SD(false);
    setView(initialView());
    toast('Sua sessão terminou. Entre novamente para continuar.');
  };
  window.addEventListener('learnplay-session-ended', endSession);
  return () => window.removeEventListener('learnplay-session-ended', endSession);
}, [user, queryClient]);
const pendingResume = React.useRef(Promise.resolve());
const startAfterAuth = React.useRef<C | null>(null);
const enrolling = React.useRef(false);
const rememberLesson = React.useCallback((courseId: string, lesson: L) => {
  SE(items => items.map(item => item.course_id === courseId
    ? {...item, resume_lesson: {id: lesson.id, title: lesson.title, saved: true}} : item));
  pendingResume.current = pendingResume.current.then(async () => {
    await api(`/api/v1/me/resume/${courseId}`, {method: 'PUT', body: JSON.stringify({lesson_id: lesson.id})});
  }).catch(() => { toast('Não foi possível salvar a aula para a próxima sessão.'); });
}, []);
useScrollReveal(`${loading}:${view}:${course?.id ?? ''}`);
async function open(id:string, lesson?:string){try{const detail=await api<C>(`/api/v1/courses/${id}`);
  setSelectedLesson(lesson);SActive(detail);if(view==='learn')SV('home');scrollTo(0,0)}catch(e){note((e as Error).message)}}async function auth(email: string, password: string) {
  const d = await api<{user: U; csrf_token: string}>('/api/v1/auth/login', {
    method: 'POST', body: JSON.stringify({email, password}),
  });
  csrf = d.csrf_token;
  const pending = startAfterAuth.current;
  startAfterAuth.current = null;
  SUser(d.user);
  SD(false);
  SM('');
  if (view !== 'payment' && !(pending && pending.price > 0 && d.user.role === 'student')) {
    note(`bem-vindo, ${d.user.name.split(' ')[0]}!`);
  }
  if (pending && d.user.role === 'student') await join(pending, true);
  else if (pending) note('Entre com uma conta de aluno para iniciar o curso.');
}

function startCourse(c: C) {
  if (user) {
    void join(c, true);
  } else {
    startAfterAuth.current = c;
    SM('login');
  }
}

async function join(c: C, start = false) {
  if (enrolling.current) return;
  enrolling.current = true;
  try {
    const enrollment = await api<E>(`/api/v1/courses/${c.id}/enrollments`, {
      method: 'POST', headers: {'X-Idempotency-Key': crypto.randomUUID()},
    });
    if (enrollment.status !== 'active') {
      openPayment(enrollment.id);
      SE(items => [enrollment, ...items.filter(item => item.id !== enrollment.id)]);
      return;
    }
    await refresh();
    if (start) {
      const current = await api<{items: E[]}>('/api/v1/me/enrollments');
      SE(current.items);
      await learn(c, c.lessons?.[0]?.id);
    } else {
      SActive(await api<C>(`/api/v1/courses/${c.id}`));
    }
    note('matrícula confirmada.');
  } catch (error) {
    note((error as Error).message);
  } finally {
    enrolling.current = false;
  }
}
async function learn(c:C, requestedLessonId?:string){try{await pendingResume.current;const d=await api<{items:{lessons:L[]}[];progress_percent:number}>(`/api/v1/courses/${c.id}/lessons`),detail=await api<C>(`/api/v1/courses/${c.id}`),resume=await api<{lesson_id:string|null}>(`/api/v1/me/resume/${c.id}`);detail.lessons=d.items.flatMap(x=>x.lessons);detail.resume_lesson_id=requestedLessonId ?? resume.lesson_id;SActive(detail);SV('learn')}catch(e){note((e as Error).message)}}
async function toggleFavorite(course: C) {
  if (!user) {
    SM('login');
    note('entre para salvar cursos favoritos.');
    return;
  }
  if (user.role !== 'student') {
    note('favoritos estão disponíveis para alunos.');
    return;
  }
  const key = `${user.id}:${course.id}`;
  if (changingFavorites.current.has(key)) return;
  changingFavorites.current.add(key);
  try {
    const saved = await queryClient.ensureQueryData(favoritesOptions);
    const removing = saved.some(item => item.id === course.id);
    await api(`/api/v1/me/favorites/${course.id}`, { method: removing ? 'DELETE' : 'POST' });
    await queryClient.cancelQueries({queryKey: favoritesOptions.queryKey, exact: true});
    queryClient.setQueryData<C[]>(favoritesOptions.queryKey, current => {
      if (!current) return current;
      const remaining = current.filter(item => item.id !== course.id);
      return removing ? remaining : [course, ...remaining];
    });
    note(removing ? 'curso removido dos favoritos.' : 'curso salvo nos favoritos.');
    return true;
  } catch (error) {
    note((error as Error).message);
  } finally {
    changingFavorites.current.delete(key);
  }
}
async function logout(){
  await pendingResume.current;
  try { await api('/api/v1/auth/logout',{method:'POST'}); }
  catch(error) {
    if((error as Error).message!=='Autenticação necessária'){
      note((error as Error).message);
      return;
    }
  }
  lastSignedOutEmail.current = user?.email ?? '';
  queryClient.removeQueries({queryKey: favoritesOptions.queryKey, exact: true});
  csrf='';
  SUser(null);
  SActive(null);
  SV('home');
  note('sessão encerrada');
}
const paymentEnrollmentId = view === 'payment' ? readPaymentEnrollment() : null;
return <div className={paymentEnrollmentId ? 'shell checkout-shell' : 'shell'}><header onKeyDown={event => {
  if (event.key === 'Escape' && drawer && !modal) {
    SD(false);
    menuToggle.current?.focus();
  }
}}>
<button className="brand" onClick={() => goToPage('home')}><i><GraduationCap size={19}/></i>LearnPlay</button>
<nav id="primary-navigation" aria-label="Navegação principal" className={drawer ? 'show' : ''}>
  <button aria-current={view === 'home' && !course ? 'page' : undefined} onClick={() => goToPage('home')}>Explorar</button>
  {user && <button aria-current={view === 'mine' && !course ? 'page' : undefined} onClick={() => goToPage('mine')}>Meus cursos</button>}
  {user?.role === 'student' && <button aria-current={view === 'favorites' ? 'page' : undefined} onClick={() => goToPage('favorites')}>Favoritos</button>}
  <button aria-current={view === 'about' ? 'page' : undefined} onClick={() => goToPage('about')}>Sobre</button>
  <button aria-current={view === 'help' ? 'page' : undefined} onClick={() => goToPage('help')}>Ajuda</button>
  {!user && <button className="mobile-login" onClick={() => SM('login')}>Entrar</button>}
  {user?.role === 'instructor' && <button aria-current={view === 'teacher' ? 'page' : undefined} onClick={() => goToPage('teacher')}>Ensinar</button>}
  {user?.role === 'admin' && <button aria-current={view === 'admin' ? 'page' : undefined} onClick={() => goToPage('admin')}>Administração</button>}
</nav><div className="headright"><button className="icon theme-toggle" onClick={()=>STheme(theme==='dark'?'light':'dark')} title={theme==='dark'?'Ativar tema claro':'Ativar tema escuro'} aria-label={theme==='dark'?'Ativar tema claro':'Ativar tema escuro'}>{theme==='dark'?<Sun size={16}/>:<Moon size={16}/>}</button><button className="searchicon" aria-label="Buscar cursos" onClick={()=>{SActive(null);SV('home');requestAnimationFrame(()=>document.getElementById('search')?.focus())}}><Search size={18}/></button>{user?<><span className="hello">{user.name.split(' ')[0]}</span><button className="icon" onClick={()=>void logout()} title="sair"><LogOut size={16}/></button></>:<><button className="plain" onClick={()=>SM('login')}>entrar</button><button className="primary tiny" onClick={()=>SM('register')}>criar conta <ArrowRight size={14}/></button></>}</div><button className="hamb" ref={menuToggle} type="button" aria-label={drawer?'Fechar menu':'Abrir menu'} aria-expanded={drawer} aria-controls="primary-navigation" onClick={()=>SD(!drawer)}>☰</button></header><Toaster theme={theme} position="top-right" closeButton visibleToasts={3} duration={4500} toastOptions={{className:'learnplay-toast'}} />
<motion.div className="page-transition" key={`${course?.id??'none'}:${view}`} initial={reduceMotion?false:{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{duration:reduceMotion?0:0.28,ease:'easeOut'}}>{loading?<div className="loading" role="status" aria-live="polite">carregando LearnPlay...</div>:course&&view==='learn'&&user?<Learn key={user.id} course={course} userId={user.id} remember={rememberLesson} back={()=>{SActive(null);SV('mine')}} done={async l=>{try{await api(`/api/v1/lessons/${l.id}/completion`,{method:'PUT'});await learn(course);await refresh();note('aula concluída. progresso atualizado.')}catch(e){note((e as Error).message)}}} quiz={(assessment, answers) => api<AssessmentResult>(
  `/api/v1/courses/${course.id}/assessments/${assessment.id}/attempts`,
  { method: 'POST', body: JSON.stringify({ answers, revision: assessment.revision }) },
)}/>:course?<Detail c={course} selectedLesson={selectedLesson} user={user} enrollment={enrollments.find(e=>e.course_id===course.id)} back={()=>SActive(null)} join={()=>void join(course)} learn={()=>void learn(course)} login={()=>SM('login')} start={()=>startCourse(course)}
  saveCertificateName={async name => (await api<{holder_name:string}>(`/api/v1/me/certificates/${course.id}`, {
    method: 'PUT', body: JSON.stringify({holder_name: name}),
  })).holder_name}
  updateCertificate={async method => {
    const data = await api<{verification_url:string} | undefined>(`/api/v1/me/certificates/${course.id}/share`, {method});
    return data?.verification_url ?? null;
  }}
  saveProject={async url => (await api<{project_url:string}>(`/api/v1/me/projects/${course.id}`, {
    method: 'PUT', body: JSON.stringify({url}),
  })).project_url}/> :paymentEnrollmentId ? (user?.role === 'student'
  ? <PaymentCheckout key={`${user.id}:${paymentEnrollmentId}`} enrollmentId={paymentEnrollmentId} userId={user.id}
      api={api} back={()=>goToPage('mine')} approved={refresh}/>
  : <main className="payment-page"><h1>Pagamento de teste</h1><p>Entre com uma conta de aluno para acessar sua matrícula.</p>
      {!user && <button className="primary" onClick={()=>SM('login')}>Entrar</button>}</main>)
  :view==='projects'||view==='topics'?<Discovery mode={view} courses={courses} open={open}
  pending={courseQuery.isPending} failed={courseQuery.isError} retry={()=>void courseQuery.refetch()}/>:view==='weekly'?<WeeklyMission/>:view==='mine'?<Mine items={enrollments} open={learn} detail={open} explore={()=>SV('home')} payment={openPayment}/>:view==='favorites'?<Favorites items={favorites} open={open} toggle={toggleFavorite} explore={() => goToPage('home')}
  pending={favoritesQuery.isPending} failed={favoritesQuery.isError} retry={() => void favoritesQuery.refetch()}/>
  :view==='teacher'?<Teacher note={note}/>
  :view==='about'?<AboutPage explore={() => goToPage('home')} help={() => goToPage('help')}/>
  :view==='help'?<HelpPage recover={() => SM('forgot')} myCourses={() => goToPage('mine')} signedIn={user?.role === 'student'} recoveryByCode={recoveryByCode}/>:view==='admin'?<Admin note={note} currentUserId={user?.id||''}/>:<><main>
<section className="hero explore-intro" aria-labelledby="explore-title">
  <div>
    <h1 id="explore-title">Seu próximo passo <em>começa aqui.</em></h1>
    <p>Aprenda no seu ritmo. Encontre cursos por assunto ou nível e veja o que você vai estudar em cada um.</p>
    <button className="primary" onClick={scrollToCourses}>Explorar cursos <ArrowRight size={16}/></button>
  </div>
</section>
<CourseExplorer courses={courses} favorites={favorites} enrollments={enrollments} category={cat} level={level} search={search}
  setCategory={SCat} setLevel={setLevel} setSearch={SS} open={open} learn={learn} toggle={toggleFavorite}
  pending={courseQuery.isPending} failed={courseQuery.isError} retry={()=>void courseQuery.refetch()}/>
<section className="banner" data-reveal><i><GraduationCap/></i><div><b>ensina algo que você domina?</b><small>compartilhe sua experiência com quem quer aprender.</small></div><button onClick={()=>user?.role==='instructor'?SV('teacher'):SM('register')}>conheça a área de ensino　→</button></section></main><footer><b className="footbrand">▣ LearnPlay</b><small>© 2026 LearnPlay · aprender abre caminhos</small><div className="footer-links"><button onClick={()=>goToPage('home')}>cursos</button><button onClick={()=>goToPage('about')}>sobre</button><button onClick={()=>goToPage('help')}>ajuda</button></div></footer></>}</motion.div>{modal&&<Suspense fallback={<p className="auth-loading" role="status">Abrindo acesso…</p>}><Auth mode={modal} close={()=>{startAfterAuth.current=null;SM('')}} submit={auth} setMode={SM}
      recoveryStatus={resetAvailability.isFetching ? 'loading' : resetAvailability.isError ? 'error' :
        resetAvailability.data?.enabled ? 'available' : 'unavailable'}
      retryRecovery={() => void resetAvailability.refetch()}
      recoveryByCode={recoveryByCode}
      recentAccountEmail={user?.email ?? lastSignedOutEmail.current}
      requestRegistration={async email => (await api<{message:string}>('/api/v1/auth/registration-email/request', {
        method: 'POST', body: JSON.stringify({email}),
      })).message}
      requestReset={async email => (await api<{message:string}>('/api/v1/auth/password-reset/request', {
        method:'POST',body:JSON.stringify({email}),
      })).message}/></Suspense>}</div>}
type LearnProps = {
  course: C; userId: string; remember: (courseId: string, lesson: L) => void;
  back: () => void; done: (lesson: L) => void;
  quiz: (assessment: A, answers: Record<string, number>) => Promise<AssessmentResult>;
};

type LearnActivity = 'activities' | 'quiz' | 'practice' | { module: string; view: 'review' | 'workshop' };

function Learn({ course, userId, remember, back, done, quiz }: LearnProps) {
  const lessons = course.lessons ?? [];
  const modules = lessonModules(course).map(module => ({
    ...module, review: reviewForModule(module.title, module.lessons),
  }));
  const questionCount = modules.reduce((count, module) => count + (module.review?.questions.length ?? 0), 0);
  const assessment = course.assessment && !(questionCount > 0 && isGenericSeedAssessment(course.assessment))
    ? course.assessment : undefined;
  const pythonCourse = hasWrittenPythonCourse(course);
  const hasActivities = questionCount > 0 || pythonCourse || Boolean(assessment);
  const [selectedId, selectLesson] = useState(() => course.resume_lesson_id ?? lessons.find(lesson => !lesson.completed)?.id);
  const [activity, setActivity] = useState<LearnActivity>();
  const [reviewing, setReviewing] = useState<LearnActivity>();
  const [showLessonList, setShowLessonList] = useState(false);
  const storageKey = `learnplay:module-review:v2:${userId}:${course.id}`;
  const [moduleStates, setModuleStates] = useState(() => readReviewStates(storageKey));
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (changedReviewStorage(storageKey, event)) setModuleStates(readReviewStates(storageKey));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey]);
  const moduleActivity = typeof activity === 'object' ? activity : undefined;
  const activeModule = modules.find(module => module.title === moduleActivity?.module);
  const [practiceAnswers, setPracticeAnswers] = useState<PracticeAnswers>({});
  const [checked, setChecked] = useState<PracticeAnswers>({});
  const showQuiz = activity === 'quiz';
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<AssessmentResult>();
  const [quizError, setQuizError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const selected = lessons.find(lesson => lesson.id === selectedId) ?? lessons.find(lesson => !lesson.completed) ?? lessons[0];
  const selectedModule = modules.find(module => module.lessons.some(lesson => lesson.id === selected?.id));
  const endOfModule = selectedModule?.lessons.at(-1)?.id === selected?.id;
  const completedCount = lessons.filter(lesson => lesson.completed).length;
  const mission = selected ? courseGuide(course)?.steps[selected.title] : undefined;
  const written = selected ? writtenLessonFor(course, selected.title) : undefined;
  const lessonGuide = selected && written ? lessonGuides.get(selected.title) : undefined;
  const practice = written?.practice ?? (mission && { exercise: mission.mission, check: mission.check });
  const selectedIndex = selected ? lessons.indexOf(selected) : -1;
  useEffect(() => {
    if (selected && !reviewing) remember(course.id, selected);
  }, [course.id, selected?.id, remember, reviewing]);
  const focusHeading = () => requestAnimationFrame(() => {
    const heading = document.getElementById('lesson-content-title');
    heading?.scrollIntoView({ block: 'start', behavior: 'instant' });
    heading?.focus({ preventScroll: true });
  });
  function openActivity(next: LearnActivity) {
    setShowLessonList(false);
    setActivity(next);
    focusHeading();
  }
  function openLesson(lesson: L) {
    setShowLessonList(false);
    selectLesson(lesson.id);
    setReviewing(undefined);
    setActivity(undefined);
    focusHeading();
  }
  function reviewLesson(lesson: L, from: LearnActivity) {
    selectLesson(lesson.id);
    setReviewing(from);
    setActivity(undefined);
    focusHeading();
  }
  function changeReview(title: string, index: number, answer: ReviewAnswer) {
    try { saveReviewAnswer(storageKey, title, index, answer); } catch { /* Keep the in-memory answer. */ }
    setModuleStates(current => ({ ...current, [title]: { ...current[title], [index]: answer } }));
  }
  function resetReview(title: string, questionCount: number) {
    try {
      for (let index = 0; index < questionCount; index += 1) saveReviewAnswer(storageKey, title, index, null);
    } catch { /* Clear the in-memory answers even without storage. */ }
    setModuleStates(current => ({ ...current, [title]: {} }));
  }
  async function submitQuiz(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!assessment || submitting) return;
    setSubmitting(true);
    setQuizError('');
    try { setResult(await quiz(assessment, answers)); }
    catch (error) { setQuizError((error as Error).message); }
    finally { setSubmitting(false); }
  }
  return <main className="learning">
    <div className="learnhead">
      <button className="back" onClick={back}>← Meus cursos</button>
      <h1>{course.title}</h1>
    </div>
    <div className="classroom-toolbar">
      {hasActivities && <div className="classroom-tabs" role="group" aria-label="Sala de aula">
        <button type="button" aria-pressed={!activity} onClick={() => selected && openLesson(selected)}>Aulas</button>
        <button type="button" aria-pressed={Boolean(activity)} onClick={() => openActivity('activities')}>
          Atividades{questionCount > 0 && <> <span>{questionCount} questões</span></>}
        </button>
      </div>}
      <span className="classroom-progress">{completedCount} de {lessons.length} aulas concluídas</span>
    </div>
    {lessons.length > 0 && !activity && <button type="button" className="classroom-menu" aria-expanded={showLessonList}
      aria-controls="classroom-lesson-list" onClick={() => setShowLessonList(!showLessonList)}>
      {showLessonList ? 'Ocultar lista de aulas' : 'Mostrar lista de aulas'}
    </button>}
    <div className="learnlayout classroom-layout"><aside id="classroom-lesson-list" aria-label="Conteúdo do curso"
      data-expanded={showLessonList}><b aria-hidden="true">CONTEÚDO DO CURSO</b>
      {modules.map(module => <div className="lesson-module" key={module.title}>
        <div className="lesson-module-heading">
          <h3>{module.title}</h3>
          <small>{module.lessons.filter(lesson => lesson.completed).length} de {module.lessons.length} {module.lessons.length === 1 ? 'concluída' : 'concluídas'}</small>
        </div>
        {module.lessons.map(lesson => <button className={selected?.id === lesson.id && !activity ? 'chosen' : ''}
          aria-current={selected?.id === lesson.id && !activity ? 'step' : undefined}
          key={lesson.id} onClick={() => openLesson(lesson)}>
          {lesson.completed ? '✓' : String(lessons.indexOf(lesson) + 1).padStart(2, '0')}　{lesson.title}
        </button>)}
        {module.review && <button type="button" className={activeModule?.title === module.title && moduleActivity?.view === 'review' ? 'module-review-link chosen' : 'module-review-link'}
          aria-current={activeModule?.title === module.title && moduleActivity?.view === 'review' ? 'step' : undefined}
          onClick={() => openActivity({ module: module.title, view: 'review' })}>Revisão do módulo · {module.review.questions.length} questões</button>}
      </div>)}
    </aside><section>
      {activity === 'activities' ? <section className="classroom-activities" aria-labelledby="lesson-content-title">
        <div className="classroom-section-intro">
          <h2 id="lesson-content-title" tabIndex={-1}>Atividades do curso</h2>
          {questionCount > 0 && <p>Confira suas respostas nas revisões e aplique o conteúdo de cada módulo em um desafio prático.</p>}
        </div>
        {modules.map(({ title, review }) => {
          if (!review) return null;
          const workshop = moduleWorkshops.get(title);
          const answered = checkedAnswers(moduleStates[title]);
          return <section className="classroom-panel classroom-module" key={title}>
            <h3>{title}</h3>
            <p>{review.objective}</p>
            <p className="classroom-module-count">{answered} de {review.questions.length} questões conferidas</p>
            <div className="classroom-actions">
              <button type="button" className="primary" aria-label={`Ver ${review.questions.length} questões de ${title}`}
                onClick={() => openActivity({ module: title, view: 'review' })}>Ver {review.questions.length} questões</button>
              {workshop && <button type="button" className="back" onClick={() => openActivity({ module: title, view: 'workshop' })}>
                Prática · {workshop.title}</button>}
            </div>
          </section>;
        })}
        {(pythonCourse || assessment) && <div className="classroom-panel classroom-actions">
          {pythonCourse && <button className="back" onClick={() => openActivity('practice')}>Praticar Python</button>}
          {assessment && <button className="back" onClick={() => openActivity('quiz')}>{assessment.title}</button>}
        </div>}
      </section> : activeModule && moduleActivity?.view === 'workshop' ? <ModuleWorkshop key={activeModule.title} title={activeModule.title}
        storageKey={storageKey} back={() => openActivity('activities')}/> : activeModule?.review ?
        <ModuleReview key={activeModule.title} title={activeModule.title} review={activeModule.review}
        state={moduleStates[activeModule.title] ?? {}}
        change={(index, answer) => changeReview(activeModule.title, index, answer)}
        reset={() => resetReview(activeModule.title, activeModule.review?.questions.length ?? 0)}
        revisit={title => {
          const lesson = activeModule.lessons.find(item => item.title === title);
          if (lesson) reviewLesson(lesson, { module: activeModule.title, view: 'review' });
        }}
        back={() => openActivity('activities')}
        focusHeading={focusHeading}/> : activity === 'practice' ? <PythonPractice answers={practiceAnswers} checked={checked}
        choose={(id, option) => {
          setPracticeAnswers(current => ({ ...current, [id]: option }));
          setChecked(current => {
            const next = { ...current };
            delete next[id];
            return next;
          });
        }}
        check={() => setChecked(practiceAnswers)}
        review={title => {
          const lesson = lessons.find(item => item.title === title);
          if (lesson) reviewLesson(lesson, 'practice');
        }}/> : showQuiz && assessment ? <form className="quiz" onSubmit={submitQuiz}>
        <h2 id="lesson-content-title" tabIndex={-1}>{assessment.title}</h2>
        {result && <p role="status">Nota: {result.score}%. {result.passed ? 'Avaliação aprovada.' : 'Revise suas respostas.'} Tentativas restantes: {result.attempts_remaining}.</p>}
        {assessment.questions.map((question, index) => {
          const answerWasWrong = result?.incorrect_question_ids.includes(question.id);
          return <fieldset key={question.id}><legend>{index + 1}. {question.prompt}</legend>
            {question.options.map((option, position) => <label key={position}><input type="radio"
              name={question.id} checked={answers[question.id] === position} disabled={submitting || result?.attempts_remaining === 0}
              onChange={() => setAnswers({...answers, [question.id]: position})}/>{option}</label>)}
            {answerWasWrong && <p>Resposta incorreta.</p>}
          </fieldset>;
        })}
        {quizError && <p role="alert">{quizError}</p>}
        <button className="primary" disabled={submitting || result?.attempts_remaining === 0
          || Object.keys(answers).length !== assessment.questions.length}>{submitting ? 'Enviando…' : 'Enviar respostas'}</button>
      </form> : selected && <>
        {reviewing && <button className="discovery-link" onClick={() => openActivity(reviewing)}>
          {typeof reviewing === 'object' ? 'Voltar à revisão' : reviewing === 'practice' ? 'Voltar à prática' : 'Voltar à avaliação'}</button>}
        <div className="classroom-lesson-label"><span>Aula {String(selectedIndex + 1).padStart(2, '0')}</span>
          {selectedModule && modules.length > 1 && <span>{selectedModule.title}</span>}
        </div>
        <h2 id="lesson-content-title" tabIndex={-1}>{selected.title}</h2>
        <div className="written-lesson">
          {lessonGuide && <div className="classroom-panel lesson-objective"><h3>O que você vai aprender</h3><p>{lessonGuide.goal}</p></div>}
          {written ? <>
            {written.explanation.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            <h3>{written.exampleTitle}</h3>
            {written.exampleKind === 'code'
              ? <pre tabIndex={0}><code>{written.example}</code></pre>
              : <div className="lesson-example">{written.example}</div>}
            <p><strong>Resultado esperado.</strong> {written.expected}</p>
          </> : <p>{selected.description}</p>}
          {lessonGuide && <>
            <h3>Passo a passo</h3>
            <ol className="lesson-walkthrough">{lessonGuide.walkthrough.map(step => <li key={step}>{step}</li>)}</ol>
            <div className="classroom-panel lesson-objective"><h3>Erro comum</h3><p>{lessonGuide.pitfall}</p></div>
          </>}
          {written && selected.title === 'Componentes e estados' && <FormStatesDemo/>}
          {practice && <div className="lesson-mission">
            <h3>Agora pratique</h3>
            <p>{practice.exercise}</p>
            <p><strong>Como conferir.</strong> {practice.check}</p>
          </div>}
          {written && pythonCourse &&
            <PythonMaterials projectLesson={selected.title === 'Projeto: lista de tarefas'}/>}
        </div>
        <button className="primary" disabled={selected.completed} onClick={() => done(selected)}>
          {selected.completed ? '✓ Aula concluída' : 'Marcar como concluída　✓'}</button>
        {endOfModule && selectedModule?.review && <div className="classroom-panel classroom-module lesson-next-review">
          <h3>Revisão de {selectedModule.title}</h3>
          <p>Use o que aprendeu neste módulo para resolver {selectedModule.review.questions.length} questões com correção comentada.</p>
          <button type="button" className="primary" onClick={() => openActivity({ module: selectedModule.title, view: 'review' })}>
            Fazer revisão · {selectedModule.review.questions.length} questões</button>
        </div>}
        {lessons.length > 1 && <div className="lesson-navigation" aria-label="Navegação entre aulas" role="group">
          {selectedIndex > 0 && <button className="back" onClick={() => openLesson(lessons[selectedIndex - 1])}>← Aula anterior</button>}
          {selectedIndex < lessons.length - 1 &&
            <button className="back" onClick={() => openLesson(lessons[selectedIndex + 1])}>Próxima aula →</button>}
        </div>}
      </>}
    </section></div>
  </main>;
}

function Teacher({ note }: { note: (message: string) => void }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', category: 'Programação', level: 'Iniciante', price: '0' });
  const courses = useQuery({
    queryKey: ['teacher-courses'],
    queryFn: ({signal}) => api<{items: C[]}>('/api/v1/instructor/courses', {signal}),
    staleTime: 0,
    gcTime: 0,
  });
  const items = courses.data?.items ?? [];
  const activeCourse = items.find(course => course.id === selected);
  const changed = () => {
    void courses.refetch();
    void queryClient.invalidateQueries({queryKey: ['catalog', 'courses']});
  };

  async function publish(course: C) {
    try {
      await api(`/api/v1/instructor/courses/${course.id}`, { method: 'PATCH', body: JSON.stringify({status: 'published'}) });
      changed();
      note('Curso publicado no catálogo.');
    } catch (e) { note((e as Error).message); }
  }

  return <main className="dash">
    <h1>Painel do professor</h1>
    <div className="panels">
      <form className="panel" onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        try {
          const result = await api<{course: C}>('/api/v1/instructor/courses', {
            method: 'POST', body: JSON.stringify({...form, price: Number(form.price)}),
          });
          setSelected(result.course.id);
          setForm(current => ({...current, title: '', description: ''}));
          changed();
          note('Rascunho criado. Publique pelo menos uma aula para liberar o curso.');
        } catch (e) { note((e as Error).message); }
        finally { setSaving(false); }
      }}>
        <h2>Novo curso</h2>
        <label>Título<input required minLength={4} maxLength={140} value={form.title}
          onChange={event => setForm({...form, title: event.target.value})}/></label>
        <label>Descrição<textarea required maxLength={20000} value={form.description}
          onChange={event => setForm({...form, description: event.target.value})}/></label>
        <label>Categoria<select value={form.category} onChange={event => setForm({...form, category: event.target.value})}>
          {cats.slice(1).map(category => <option key={category}>{category}</option>)}</select></label>
        <label>Nível<select value={form.level} onChange={event => setForm({...form, level: event.target.value})}>
          {['Iniciante', 'Intermediário', 'Avançado', 'Todos os níveis'].map(level => <option key={level}>{level}</option>)}</select></label>
        <label>Preço em reais<input type="number" min="0" max="99999999.99" step=".01" value={form.price}
          onChange={event => setForm({...form, price: event.target.value})}/></label>
        <button className="primary" disabled={saving}>{saving ? 'Criando…' : 'Criar rascunho'}</button>
      </form>
      <section className="panel">
        <h2>Seus cursos</h2>
        {courses.isPending && <p role="status">Carregando cursos…</p>}
        {courses.isError && <p role="alert">{courses.error.message}</p>}
        {items.map(course => <div className="row" key={course.id}>
          <b>{course.title}</b>
          <small>{course.status === 'published' ? 'Publicado' : course.status === 'archived' ? 'Arquivado' : 'Rascunho'} · {course.lesson_count} aulas</small>
          <div className="rowactions">
            <button aria-pressed={selected === course.id} onClick={() => setSelected(course.id)}>Editar conteúdo</button>
            {course.status !== 'published' && <button onClick={() => void publish(course)}>Publicar</button>}
          </div>
        </div>)}
      </section>
    </div>
    {activeCourse && <section className="teacher-course-editor" aria-label={`Editar ${activeCourse.title}`}>
      <h2>{activeCourse.title}</h2>
      <Suspense fallback={<p role="status">Abrindo editor…</p>}>
        <TeacherCourseEditor key={activeCourse.id} course={activeCourse} api={api} changed={changed}/>
      </Suspense>
    </section>}
  </main>;
}

function Admin({note,currentUserId}:{note:(s:string)=>void;currentUserId:string}){const[items,SI]=useState<U[]>([]),[query,SQ]=useState('');async function load(){SI((await api<{items:U[]}>('/api/v1/admin/users')).items)}useEffect(()=>{void load().catch(e=>note(e.message))},[]);async function role(u:U,r:string){try{await api(`/api/v1/admin/users/${u.id}`,{method:'PATCH',body:JSON.stringify({role:r})});await load();note('perfil atualizado.')}catch(e){note((e as Error).message)}}async function toggleStatus(u:U){try{await api(`/api/v1/admin/users/${u.id}`,{method:'PATCH',body:JSON.stringify({status:u.status==='active'?'suspended':'active'})});await load();note(u.status==='active'?'acesso suspenso.':'acesso reativado.')}catch(e){note((e as Error).message)}}async function removeStudent(u:U){if(u.role!=='student')return;if(!window.confirm(`Excluir permanentemente o aluno ${u.name} (${u.email})? Matrículas, favoritos e progresso também serão apagados.`))return;try{await api(`/api/v1/admin/users/${u.id}`,{method:'DELETE'});await load();note('aluno excluído do site e do banco de dados.')}catch(e){note((e as Error).message)}}const visible=items.filter(u=>`${u.name} ${u.email} ${u.role} ${u.status}`.toLowerCase().includes(query.trim().toLowerCase()));return <main className="dash"><small className="eyebrow">área administrativa</small><h1>visão geral da <em>plataforma.</em></h1><section className="panel"><h2>usuários · {items.length}</h2><div className="admin-tools"><label className="search"><Search size={15}/><input aria-label="Buscar por nome, e-mail, perfil ou estado" value={query} onChange={e=>SQ(e.target.value)} placeholder="buscar nome, e-mail ou perfil"/></label><small>{visible.length} encontrados</small></div>{visible.length?visible.map(u=><div className="row adminrow" key={u.id}><b>{u.name}<small>{u.email} · {u.status==='active'?'ativo':'suspenso'}</small></b><div className="admin-actions"><select aria-label={`Perfil de ${u.name}`} disabled={u.id===currentUserId} value={u.role} onChange={e=>void role(u,e.target.value)}><option value="student">aluno</option><option value="instructor">professor</option><option value="admin">administrador</option></select><button className="status-action" disabled={u.id===currentUserId} onClick={()=>void toggleStatus(u)}>{u.status==='active'?'suspender':'reativar'}</button>{u.role==='student'&&<button className="delete-action" onClick={()=>void removeStudent(u)}>excluir</button>}</div></div>):<p className="empty">nenhum usuário corresponde à busca.</p>}</section></main>}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}>{location.pathname === '/redefinir-senha'
  ? <Suspense fallback={<p role="status">Abrindo redefinição…</p>}><ResetPassword recoveryByCode={recoveryByCode} confirm={(token,password) =>
      api('/api/v1/auth/password-reset/confirm',{method:'POST',body:JSON.stringify({token,password})})}/></Suspense>
  : location.pathname === '/confirmar-email'
    ? <Suspense fallback={<p role="status">Abrindo cadastro…</p>}><ConfirmEmail complete={(token, name, password) =>
        api('/api/v1/auth/register', {method:'POST', body:JSON.stringify({token, name, password})})}/></Suspense>
    : <App/>}</QueryClientProvider>);




import type { C, L } from '../model';
import { communicationLessons, designLessons, gitLessons } from './courseExamples';
import type { WrittenLesson } from './courseExamples';
import { hasWrittenPythonCourse, pythonLessonFor } from './pythonLessons';

type Module = { title: string; topics: string[] };
type CourseContent = { lessons: ReadonlyMap<string, WrittenLesson>; modules: Module[] };

const courses = new Map<string, CourseContent>([
  ['Git e GitHub para equipes', {
    lessons: gitLessons,
    modules: [
      { title: 'Fundamentos de Git', topics: ['Versionamento na prática', 'Branches e merges'] },
      { title: 'Colaboração no GitHub', topics: ['Pull requests'] },
    ],
  }],
  ['Design de interfaces digitais', {
    lessons: designLessons,
    modules: [
      { title: 'Fundamentos da interface', topics: ['Princípios de UX', 'Tipografia e cor'] },
      { title: 'Prototipagem e validação', topics: ['Componentes e estados'] },
    ],
  }],
  ['Comunicação e liderança', {
    lessons: communicationLessons,
    modules: [
      { title: 'Comunicação no dia a dia', topics: ['Comunicação clara', 'Feedback que desenvolve'] },
      { title: 'Planejamento em equipe', topics: ['Plano de ação'] },
    ],
  }],
]);

const pythonModules: Module[] = [
  { title: 'Fundamentos de Python', topics: ['Primeiros passos com Python', 'Variáveis e tipos de dados'] },
  { title: 'Construindo sua lista de tarefas', topics: ['Decisões e repetições', 'Projeto: lista de tarefas'] },
];

export function writtenLessonFor(course: C, title: string): WrittenLesson | undefined {
  if (!course.instructor_is_demo) return;
  return hasWrittenPythonCourse(course) ? pythonLessonFor(course, title) : courses.get(course.title)?.lessons.get(title);
}

export function lessonModules(course: C): { title: string; lessons: L[] }[] {
  const lessons = course.lessons ?? [];
  const modules = course.instructor_is_demo
    ? hasWrittenPythonCourse(course) ? pythonModules : courses.get(course.title)?.modules
    : undefined;
  if (!modules) return lessons.length ? [{ title: 'Aulas', lessons }] : [];

  const assigned = new Set(modules.flatMap(module => module.topics));
  return [
    ...modules.map(module => ({ title: module.title, lessons: lessons.filter(lesson => module.topics.includes(lesson.title)) })),
    { title: 'Aulas complementares', lessons: lessons.filter(lesson => !assigned.has(lesson.title)) },
  ].filter(module => module.lessons.length > 0);
}

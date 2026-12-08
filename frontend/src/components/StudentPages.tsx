import { useRef } from 'react';
import { ArrowRight, Award, BookOpen, ChevronDown, Clock3, GraduationCap, Heart, KeyRound } from 'lucide-react';
import type { C } from '../model';
import { glyph, lessonCount, money } from '../presentation';
import { lessonTime } from '../features/coursePractice';
import './student-pages.css';

type FavoritesProps = {
  items: C[];
  pending: boolean;
  failed: boolean;
  open: (id: string) => void;
  toggle: (course: C) => Promise<boolean | undefined>;
  explore: () => void;
  retry: () => void;
};

export function Favorites({ items, pending, failed, open, toggle, explore, retry }: FavoritesProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  return <main className="student-page favorites-page">
    <div className="student-page-intro">
      <h1 ref={heading} tabIndex={-1}>Cursos favoritos</h1>
      <p>Volte aos cursos que você salvou no catálogo.</p>
    </div>

    {pending ? <p role="status">Carregando favoritos…</p> : failed ? (
      <div className="favorites-empty">
        <p role="alert">Não foi possível carregar seus favoritos.</p>
        <button type="button" className="primary" onClick={retry}>Tentar novamente</button>
      </div>
    ) : items.length === 0 ? (
      <section className="favorites-empty" aria-labelledby="favorites-empty-title">
        <span className="student-page-icon"><Heart size={25} aria-hidden="true"/></span>
        <div>
          <h2 id="favorites-empty-title">Você ainda não salvou cursos</h2>
          <p>Selecione o coração de um curso no catálogo para encontrá-lo aqui depois.</p>
        </div>
        <button type="button" className="primary" onClick={explore}>Explorar cursos <ArrowRight size={17} aria-hidden="true"/></button>
      </section>
    ) : (
      <section aria-label="Cursos salvos">
        <div className="favorites-toolbar">
          <p role="status">{items.length} {items.length === 1 ? 'curso salvo' : 'cursos salvos'}</p>
          <button type="button" className="student-page-link" onClick={explore}>Explorar cursos <ArrowRight size={17} aria-hidden="true"/></button>
        </div>
        <ul className="favorites-grid">
          {items.map(course => (
            <li className="favorite-course" key={course.id}>
              <div className={`favorite-course-cover ${course.cover_color}`}>
                <span>{course.category}</span>
                <span className="favorite-course-symbol" aria-hidden="true">{glyph(course.cover_color)}</span>
              </div>
              <div className="favorite-course-body">
                <h2>{course.title}</h2>
                <p>Com {course.instructor}</p>
                <ul className="favorite-course-meta" aria-label="Informações do curso">
                  <li><BookOpen size={15} aria-hidden="true"/> {lessonCount(course.lesson_count)}</li>
                  {course.duration_minutes > 0 && <li><Clock3 size={15} aria-hidden="true"/> {lessonTime(course.duration_minutes)}</li>}
                  <li>{course.level}</li>
                </ul>
                <div className="favorite-course-actions">
                  <div>
                    <strong>{money(course.price)}</strong>
                    <button type="button" className="student-page-link" onClick={() => open(course.id)}
                      aria-label={`Ver curso: ${course.title}`}>
                      Ver curso <ArrowRight size={17} aria-hidden="true"/>
                    </button>
                  </div>
                  <button type="button" className="favorite-course-remove" onClick={async event => {
                    const button = event.currentTarget;
                    const hadFocus = document.activeElement === button;
                    if (await toggle(course) && hadFocus &&
                        (document.activeElement === document.body || document.activeElement === button)) {
                      heading.current?.focus({ preventScroll: true });
                    }
                  }}
                    title="Remover dos favoritos" aria-label={`Remover dos favoritos: ${course.title}`}>
                    <Heart size={20} fill="currentColor" aria-hidden="true"/>
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    )}
  </main>;
}

const helpGroups = (recoveryByCode: boolean) => [
  {
    title: 'Conta e acesso',
    questions: [
      { question: 'Como crio minha conta?', answer: 'Selecione Criar conta e informe seu e-mail. Abra o link na sua caixa de entrada para confirmar o endereço e definir seu nome e sua senha.' },
      { question: 'Como recupero minha senha?', answer: recoveryByCode
        ? 'Selecione Esqueci minha senha, informe o e-mail do cadastro e escolha Enviar código. Depois, selecione Inserir código e cole o código recebido. Se a mensagem demorar, confira também a pasta de spam.'
        : 'Selecione Esqueci minha senha e informe o e-mail do cadastro. Se o envio estiver disponível, abra o link recebido para escolher uma nova senha. Se a mensagem demorar, confira também a pasta de spam.' },
    ],
  },
  {
    title: 'Cursos e progresso',
    questions: [
      { question: 'Como começo um curso?', answer: 'Escolha um curso em Explorar e abra a página dele para fazer a matrícula. Depois, acesse as aulas em Meus cursos.' },
      { question: 'Como continuo de onde parei?', answer: 'Abra Meus cursos e selecione Continuar no curso que estava estudando. Marque cada aula como concluída para atualizar seu progresso.' },
      { question: 'Onde encontro meus favoritos?', answer: 'Toque no coração de um curso no catálogo. Os cursos salvos aparecem em Favoritos enquanto você estiver conectado.' },
    ],
  },
  {
    title: 'Certificados e pagamentos',
    questions: [
      { question: 'Como emito meu certificado?', answer: 'Conclua todas as aulas e abra Meus cursos → Ver conclusão. Confirme seu nome completo e selecione Emitir certificado. Você pode imprimir, salvar em PDF e gerar um link de verificação.' },
      { question: 'Como funciona o pagamento?', answer: 'Nos cursos pagos, a matrícula usa uma simulação de Pix, crédito ou débito, sem cobrança. Depois da aprovação, o comprovante em PDF aparece em Meus cursos.' },
    ],
  },
];

type HelpProps = {
  recover: () => void;
  myCourses: () => void;
  signedIn: boolean;
  recoveryByCode: boolean;
};

export function HelpPage({ recover, myCourses, signedIn, recoveryByCode }: HelpProps) {
  return <main className="student-page help-page">
    <div className="student-page-intro">
      <h1>Central de ajuda</h1>
      <p>Encontre respostas sobre sua conta, seus cursos e a emissão de certificados.</p>
    </div>

    <div className="help-layout">
      <aside className="help-shortcuts" aria-labelledby="help-shortcuts-title">
        <h2 id="help-shortcuts-title">Acesso rápido</h2>
        <button type="button" onClick={recover}>
          <KeyRound size={19} aria-hidden="true"/> Recuperar senha <ArrowRight size={17} aria-hidden="true"/>
        </button>
        {signedIn && <button type="button" onClick={myCourses}>
          <BookOpen size={19} aria-hidden="true"/> Meus cursos <ArrowRight size={17} aria-hidden="true"/>
        </button>}
      </aside>

      <div className="help-topics">
          {helpGroups(recoveryByCode).map(group => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            <div className="help-questions">
              {group.questions.map(({ question, answer }) => (
                <details name="learnplay-help" key={question}>
                  <summary>{question} <ChevronDown size={19} aria-hidden="true"/></summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  </main>;
}

export function AboutPage({ explore, help }: { explore: () => void; help: () => void }) {
  return <main className="student-page about-page">
    <div className="about-intro">
      <div className="student-page-intro">
        <h1>Sobre o LearnPlay</h1>
        <p>O LearnPlay é um projeto acadêmico que reúne em uma plataforma o percurso de um curso online, da escolha das aulas ao certificado de conclusão.</p>
        <button type="button" className="primary" onClick={explore}>Explorar cursos <ArrowRight size={17} aria-hidden="true"/></button>
      </div>
      <div className="about-brand-mark" aria-hidden="true"><GraduationCap strokeWidth={1.35}/></div>
    </div>

    <section className="about-content" aria-labelledby="about-features">
      <div>
        <h2 id="about-features">Como funciona</h2>
        <ul className="about-features">
          <li><span className="student-page-icon"><BookOpen size={21} aria-hidden="true"/></span>
            <div><h3>Escolha o que estudar</h3><p>Busque por assunto, filtre por nível e salve os cursos que quiser consultar depois.</p></div></li>
          <li><span className="student-page-icon"><GraduationCap size={21} aria-hidden="true"/></span>
            <div><h3>Acompanhe seu progresso</h3><p>Retome suas aulas em Meus cursos e faça as avaliações disponíveis em cada curso.</p></div></li>
          <li><span className="student-page-icon"><Award size={21} aria-hidden="true"/></span>
            <div><h3>Emita seu certificado</h3><p>Ao concluir as aulas, emita o certificado do LearnPlay e, se quiser, compartilhe o link de verificação.</p></div></li>
        </ul>
      </div>
      <aside className="about-scope" aria-labelledby="about-scope-title">
        <h2 id="about-scope-title">Demonstração acadêmica</h2>
        <p>As matrículas pagas simulam o fluxo de Pix, crédito e débito. Você pode experimentar todas as etapas sem cobrança.</p>
        <button type="button" className="student-page-link" onClick={help}>Abrir central de ajuda <ArrowRight size={17} aria-hidden="true"/></button>
      </aside>
    </section>
  </main>;
}

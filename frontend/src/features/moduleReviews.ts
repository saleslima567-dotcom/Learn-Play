import type { A, L } from '../model';

type Question = {
  lesson: string;
  prompt: string;
  options: readonly [string, string, string];
  correct: 0 | 1 | 2;
  feedback: string;
  snippet?: string;
};

function question(
  lesson: string, prompt: string, options: Question['options'], correct: Question['correct'],
  feedback: string, snippet?: string,
): Question {
  return { lesson, prompt, options, correct, feedback, snippet };
}

const reviews = new Map<string, { objective: string; questions: Question[] }>([
  ['Comunicação no dia a dia', {
    objective: 'Pratique como avisar sobre uma mudança de prazo e conversar sobre um atraso.',
    questions: [
      question('Comunicação clara',
        'A entrega mudou para segunda às 10h. A equipe precisa enviar correções até sexta às 16h. Qual aviso distingue os dois prazos?',
        ['As correções da entrega de segunda precisam estar prontas até as 16h.',
          'Na sexta às 16h, faremos um alinhamento sobre a mudança de prazo.',
          'A entrega passou para segunda às 10h. Enviem as correções até sexta às 16h.'], 2,
        'O aviso separa a ação de sexta da entrega final de segunda. Quem lê consegue colocar os dois compromissos no calendário.'),
      question('Comunicação clara',
        'Uma colega leu o aviso e disse que vai mandar as correções na segunda. O que você mudaria antes de reenviar a mensagem?',
        ['Acrescentaria mais detalhes sobre o motivo do adiamento no início.',
          'Colocaria “enviem as correções até sexta às 16h” em uma linha própria.',
          'Destacaria apenas o novo prazo da entrega final no assunto.'], 1,
        'A dúvida foi sobre o prazo da ação imediata. Dar uma linha própria a essa instrução resolve a confusão observada.'),
      question('Feedback que desenvolve',
        'A revisão combinada para 15h chegou às 17h e a equipe perdeu a janela de correção. Qual abertura ajuda a entender o que aconteceu?',
        ['“Combinamos 15h e recebemos às 17h. Perdemos a janela de correção. O que dificultou a revisão?”',
          '“A revisão chegou às 17h. Vamos combinar que nas próximas entregas você comece mais cedo?”',
          '“Ficamos sem tempo para corrigir. Acho que você deu prioridade a outra tarefa.”'], 0,
        'A abertura descreve o combinado, o fato e seu efeito. A pergunta permite ouvir a outra pessoa antes de decidir como agir.'),
    ],
  }],
  ['Planejamento em equipe', {
    objective: 'Transforme acordos em ações com responsável, prazo, evidência e dependências claras.',
    questions: [
      question('Plano de ação',
        'A equipe concordou em revisar o rascunho antes da próxima entrega. Qual registro permite acompanhar a ação?',
        ['Equipe de revisão · acompanhar o rascunho · antes da entrega.',
          'Lucas · revisar até sexta às 15h · deixar correções no documento.',
          'Lucas · deixar comentários no documento · comunicar o andamento.'], 1,
        'A ação informa quem responde, até quando e onde encontrar a evidência. Assim outra pessoa consegue verificar a conclusão.'),
      question('Plano de ação',
        'Lucas só consegue revisar depois que Ana envia o rascunho. Os dois passos estão marcados para sexta às 15h. Qual ajuste melhora o plano?',
        ['Antecipar o envio do rascunho e manter a revisão na sexta às 15h.',
          'Manter os horários e pedir que Ana avise Lucas assim que terminar.',
          'Antecipar a revisão e manter o envio do rascunho às 15h.'], 0,
        'A revisão depende do rascunho. Antecipar o envio cria uma janela de trabalho para quem precisa revisar.'),
      question('Plano de ação',
        'No acompanhamento, a lista diz “revisão concluída”, mas o documento ainda está sem comentários. Qual é o próximo passo?',
        ['Marcar a ação como concluída porque ela já está na lista.',
          'Confirmar com Lucas onde está a evidência e atualizar o plano com o estado real.',
          'Abrir uma nova ação com outro responsável para fazer a mesma revisão.'], 1,
        'Procure a evidência acordada antes de fechar a ação. Se a revisão ainda estiver pendente, o plano precisa mostrar isso.'),
    ],
  }],
  ['Fundamentos da interface', {
    objective: 'Use observações de um teste, rótulos e mensagens visíveis para melhorar um formulário.',
    questions: [
      question('Princípios de UX',
        'No teste de inscrição, a pessoa chega ao botão e pergunta se o clique reserva a vaga ou só abre outra tela. Qual mudança testar primeiro?',
        ['Dar mais contraste ao mesmo botão, mantendo apenas “Continuar”.',
          'Nomear a ação “Enviar inscrição” e indicar quando a confirmação aparece.',
          'Adicionar um ícone de seta ao botão para indicar que existe um próximo passo.'], 1,
        'O teste revelou uma dúvida sobre o efeito do clique. O rótulo e a orientação respondem a essa dúvida diretamente.'),
      question('Tipografia e cor',
        'O campo de e-mail usa só um texto cinza dentro da caixa. Depois de digitar, a pessoa já não sabe qual campo está conferindo. O que resolve?',
        ['Manter um rótulo “E-mail” visível acima do campo.',
          'Trocar o texto dentro da caixa por um exemplo mais curto.',
          'Aumentar o contraste do texto de exemplo dentro do campo.'], 0,
        'O rótulo persistente identifica o campo mesmo preenchido. Um texto de exemplo dentro da caixa continua desaparecendo ao digitar.'),
      question('Tipografia e cor',
        'Em escala de cinza, a borda vermelha de um campo inválido ficou difícil de distinguir. Qual ajuste comunica o erro e como corrigi-lo?',
        ['Mostrar “Informe um e-mail no formato nome@exemplo.com” junto ao campo.',
          'Exibir “Revise o formulário” no topo e manter a borda colorida no campo.',
          'Aplicar uma borda mais espessa e pedir que a pessoa procure campos destacados.'], 0,
        'O texto junto ao campo identifica o problema e orienta a correção. A borda pode reforçar a informação visualmente.'),
    ],
  }],
  ['Prototipagem e validação', {
    objective: 'Desenhe e teste o caminho do formulário entre envio, erro, correção e confirmação.',
    questions: [
      question('Componentes e estados',
        'O nome está correto, mas foi digitado um e-mail inválido. Qual estado permite corrigir o erro com menos retrabalho?',
        ['Manter o nome e limpar o e-mail para evitar reutilizar o valor inválido.',
          'Voltar ao formulário inicial e destacar o campo de e-mail antes do preenchimento.',
          'Manter o nome e o e-mail digitados e mostrar a orientação ao lado do e-mail.'], 2,
        'Preservar o texto permite corrigir apenas o trecho errado, como uma letra no domínio. A mensagem explica o ajuste junto ao campo.'),
      question('Componentes e estados',
        'Após enviar o formulário válido, a pessoa espera instruções por e-mail. Qual confirmação encerra a tarefa com clareza?',
        ['“Dados válidos. Você já pode voltar ao início.”',
          '“Inscrição recebida. Enviaremos o horário da oficina ao seu e-mail.”',
          '“Seu formulário foi processado. Confira os dados para continuar.”'], 1,
        'A confirmação informa que a inscrição foi concluída e explica onde a pessoa encontrará a próxima informação.'),
      question('Componentes e estados',
        'Qual roteiro testa se alguém consegue se recuperar de um erro no protótipo?',
        ['Mostrar as três telas na ordem e perguntar qual delas ficou mais clara.',
          'Pedir envio com e-mail incompleto e observar se a pessoa encontra a orientação, corrige e reconhece a confirmação.',
          'Pedir um e-mail válido e perguntar se a confirmação parece convincente.'], 1,
        'Ao começar com um e-mail incompleto, você observa se a pessoa localiza a orientação, corrige o campo e reconhece a confirmação.'),
    ],
  }],
  ['Fundamentos de Git', {
    objective: 'Separe o que entra no commit e confira o que mudou em uma branch.',
    questions: [
      question('Versionamento na prática',
        'Você editou README.md e notas.txt. Depois de executar git add README.md, qual comando mostra o que está preparado para o commit?',
        ['git diff -- README.md', 'git diff --staged', 'git log -1 --oneline'], 1,
        'git diff --staged mostra as alterações já preparadas. O git diff sem essa opção mostra o que mudou e ainda está fora da área de preparação.'),
      question('Versionamento na prática',
        'Você vai registrar uma nova seção de instalação. Qual sequência permite conferir exatamente o que será salvo?',
        ['git add README.md → git log -1 --oneline → git commit -m "Documentar instalação"',
          'git diff --staged → git commit -m "Documentar instalação" → git add README.md',
          'git add README.md → git diff --staged → git commit -m "Documentar instalação"'], 2,
        'Primeiro prepare o arquivo, depois inspecione o conteúdo preparado. O git log mostra o histórico que já foi gravado.'),
      question('Branches e merges',
        'Você está na branch docs/como-usar, já fez um commit e quer conferir as mudanças dessa linha de trabalho antes de integrar. Qual comando usar?',
        ['git diff HEAD', 'git status', 'git diff main...HEAD'], 2,
        'Os três pontos comparam o ponto comum entre main e HEAD com a branch atual. Assim você vê as mudanças feitas a partir da base compartilhada.'),
    ],
  }],
  ['Colaboração no GitHub', {
    objective: 'Prepare um pull request que outra pessoa consiga revisar e validar.',
    questions: [
      question('Pull requests',
        'A branch docs/como-usar contém a mudança pronta para entrar em main. Como configurar o pull request?',
        ['Destino main e origem docs/como-usar.',
          'Destino docs/como-usar e origem main.',
          'Destino e origem main, usando docs/como-usar só como título.'], 0,
        'A origem é a branch que tem o trabalho. O destino é a branch que vai receber a mudança depois da revisão.'),
      question('Pull requests',
        'Na revisão, uma colega encontrou um passo errado no README. Qual ação corrige o pull request aberto?',
        ['Criar um PR novo de main para a branch de documentação.',
          'Enviar outro commit na branch docs/como-usar e conferir Files changed.',
          'Corrigir diretamente em main e manter a versão antiga no PR para comparação.'], 1,
        'Novos commits enviados à branch de origem atualizam o pull request aberto. Files changed permite verificar a versão corrigida.'),
      question('Pull requests',
        'Qual descrição ajuda a revisar uma mudança que adiciona instruções de instalação?',
        ['“Acrescenta pré-requisitos e passos de instalação. Testei em uma cópia limpa seguindo a nova seção.”',
          '“Reorganiza a documentação. As mudanças estão na aba de arquivos.”',
          '“Atualiza README. Aguardo aprovação para integrar.”'], 0,
        'A descrição diz o que mudou e oferece uma forma de reproduzir a conferência. A pessoa consegue revisar o comportamento e o texto.'),
    ],
  }],
  ['Fundamentos de Python', {
    objective: 'Acompanhe o que aparece no terminal e como índices e valores mudam em uma lista.',
    questions: [
      question('Primeiros passos com Python',
        'O que aparece no terminal ao executar estas duas chamadas de print()?',
        ['Revisar na primeira linha e Fila na seguinte.', 'Fila e Revisar na mesma linha.',
          'Fila na primeira linha e Revisar na seguinte.'], 2,
        'Python executa as instruções na ordem do arquivo. Cada chamada de print() termina com uma quebra de linha por padrão.',
        'print("Fila")\nprint("Revisar")'),
      question('Variáveis e tipos de dados',
        'Qual é a saída depois de substituir o item na posição 1?',
        ['Revisar e, na linha seguinte, 2.', 'Testar e, na linha seguinte, 3.', 'Estudar e, na linha seguinte, 2.'], 0,
        'A posição 1 é a segunda. A atribuição substitui Testar por Estudar e mantém a mesma quantidade de itens.',
        'tarefas = ["Revisar", "Testar"]\ntarefas[1] = "Estudar"\nprint(tarefas[0])\nprint(len(tarefas))'),
      question('Variáveis e tipos de dados',
        'Qual é o tipo de quantidade depois de chamar len(tarefas)?',
        ['str, porque os itens da lista são textos.', 'int, porque len() devolve uma contagem.', 'list, porque tarefas é uma lista.'], 1,
        'O tipo do retorno de len() é inteiro. O tipo dos elementos contados não altera esse retorno.',
        'tarefas = ["Planejar", "Programar", "Testar"]\nquantidade = len(tarefas)'),
    ],
  }],
  ['Construindo sua lista de tarefas', {
    objective: 'Preveja o comportamento do menu em listas vazias, escolhas válidas e entradas fora do intervalo.',
    questions: [
      question('Decisões e repetições',
        'Que saída o programa produz com a lista vazia?',
        ['Só “Nenhuma tarefa”.', '“Nenhuma tarefa” e depois um hífen.', 'Uma linha em branco para cada item.'], 0,
        'A lista vazia torna not tarefas verdadeiro. Só o primeiro bloco roda, e o laço fica no caminho alternativo.',
        'tarefas = []\nif not tarefas:\n    print("Nenhuma tarefa")\nelse:\n    for tarefa in tarefas:\n        print("-", tarefa)'),
      question('Projeto: lista de tarefas',
        'O menu mostra as tarefas de 1 a 3. Para marcar a tarefa 3, escolha o índice e o valor do campo feita.',
        ['Índice 2 e valor True.', 'Índice 2 e valor False.', 'Índice 3 e valor True.'], 0,
        'Subtraia 1 do número mostrado no menu para obter o índice. Marcar a tarefa como concluída muda feita para True.'),
      question('Projeto: lista de tarefas',
        'Há duas tarefas. O usuário digitou 0 e o cálculo escolha - 1 produziu -1. Como impedir que a última tarefa seja marcada por engano?',
        ['Testar só se o índice é menor que a quantidade de tarefas.',
          'Limitar qualquer índice negativo a 0 e seguir com a atualização.',
          'Validar que a escolha está entre 1 e len(tarefas) antes de acessar a lista.'], 2,
        'Python aceita índices negativos. A validação dos dois limites impede escolhas como 0 e valores acima do total.'),
    ],
  }],
]);

export function reviewForModule(title: string, lessons: L[]) {
  const review = reviews.get(title);
  if (!review) return;
  const published = new Set(lessons.map(lesson => lesson.title));
  const questions = review.questions.filter(item => published.has(item.lesson));
  return questions.length ? { objective: review.objective, questions } : undefined;
}

export type ModuleReview = NonNullable<ReturnType<typeof reviewForModule>>;

export function isGenericSeedAssessment(assessment: A) {
  return assessment.title === 'Revisão do módulo'
    && assessment.questions.length === 2
    && assessment.questions[0]?.prompt === 'Qual é o objetivo principal deste módulo?'
    && assessment.questions[1]?.prompt === 'Qual é uma boa forma de consolidar o aprendizado?';
}

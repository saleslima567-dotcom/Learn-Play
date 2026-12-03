export type WrittenLesson = {
  explanation: string[];
  example: string;
  exampleTitle: string;
  exampleKind: 'code' | 'text';
  expected: string;
  practice?: { exercise: string; check: string };
};

export const gitLessons = new Map<string, WrittenLesson>([
  ['Versionamento na prática', {
    explanation: [
      'O Git guarda versões do projeto em commits. Depois de editar um arquivo, use git diff para ver o que mudou e git add para escolher o que entra no próximo commit.',
      'Neste exemplo, abra o terminal na pasta de um repositório de treino já clonado. Edite o README.md antes de executar a sequência. Use uma mensagem de commit que explique a mudança em poucas palavras.',
    ],
    exampleTitle: 'Registrar uma alteração no README',
    exampleKind: 'code',
    example: 'git status\ngit diff -- README.md\ngit add README.md\ngit diff --staged\ngit commit -m "Descrever objetivo do projeto"\ngit log -1 --oneline',
    expected: 'O último comando exibe o identificador e a mensagem do commit. O git status deixa de listar o README.md como alterado.',
  }],
  ['Branches e merges', {
    explanation: [
      'Uma branch permite trabalhar em uma mudança enquanto a versão principal continua disponível. Faça o commit em uma branch nova e compare o resultado com a branch principal antes de integrar.',
      'Parta de uma branch principal atualizada no seu repositório de treino. O exemplo usa main. Se a principal tiver outro nome, substitua main nos comandos. Edite o README.md entre a criação da branch e o git add.',
    ],
    exampleTitle: 'Criar uma branch e revisar a diferença',
    exampleKind: 'code',
    example: 'git switch main\ngit switch -c docs/como-usar\n# Inclua uma seção de uso no README.md.\ngit add README.md\ngit commit -m "Explicar como executar o projeto"\ngit diff main...HEAD',
    expected: 'O diff mostra a nova seção na branch docs/como-usar. A branch main continua com a versão anterior. No exercício, guarde a branch para integrá-la no pull request da próxima aula.',
  }],
  ['Pull requests', {
    explanation: [
      'Um pull request reúne as mudanças de uma branch para que a equipe possa revisar o conteúdo antes de integrá-lo. A branch de origem contém as mudanças e a branch de destino recebe o resultado.',
      'Envie a branch do exercício anterior com git push -u origin docs/como-usar. No GitHub, abra o pull request, confira a branch de destino e leia a aba Files changed. Se aparecer uma pendência, corrija na mesma branch antes do merge.',
    ],
    exampleTitle: 'Descrição de um pull request',
    exampleKind: 'text',
    example: 'Título: Explicar como executar o projeto\nOrigem: docs/como-usar\nDestino: main\nMudança: inclui pré-requisitos e etapas de execução no README.\nConferência: segui as etapas a partir de uma cópia limpa.',
    expected: 'Quem revisa identifica o motivo e sabe como conferir a alteração. Depois do merge, a seção aparece no README da branch principal.',
  }],
]);

export const designLessons = new Map<string, WrittenLesson>([
  ['Princípios de UX', {
    explanation: [
      'Comece pelo que a pessoa quer fazer. Em uma inscrição para uma oficina, ela precisa entender o que está reservando, quais dados deve preencher e o que acontece depois do envio.',
      'Esboce o formulário e observe alguém tentando usar. Dê uma tarefa simples e espere a pessoa explicar o que faria. Uma dúvida observada ajuda a escolher o que revisar no próximo esboço.',
    ],
    exampleTitle: 'Esboço de um formulário de inscrição',
    exampleKind: 'text',
    example: 'Inscrição na oficina de fotografia\nNome completo\nE-mail para receber a confirmação\n[Enviar inscrição]',
    expected: 'A pessoa localiza o primeiro campo, identifica o botão e consegue explicar como receberá a confirmação.',
  }],
  ['Tipografia e cor', {
    explanation: [
      'Use tamanho e peso para indicar a ordem de leitura. O título apresenta a tarefa, os rótulos identificam os campos e o texto de ajuda explica detalhes que podem gerar dúvida.',
      'Mantenha o rótulo visível enquanto o campo é preenchido. Combine contraste com uma mensagem escrita perto do campo. Assim, a pessoa percebe o erro e sabe como corrigir mesmo sem distinguir a cor.',
    ],
    exampleTitle: 'Rótulo, orientação e mensagem de erro',
    exampleKind: 'text',
    example: 'Título · Inscrição na oficina\nRótulo · E-mail\nOrientação · Enviaremos a confirmação para este endereço.\nErro · Informe um endereço no formato nome@exemplo.com.',
    expected: 'Em escala de cinza, o título se destaca, o rótulo continua legível e a mensagem ainda indica o que corrigir.',
  }],
  ['Componentes e estados', {
    explanation: [
      'Um formulário muda de estado conforme a interação. Planeje o estado inicial, a validação e a confirmação. Em cada um deles, mostre o que a pessoa pode fazer em seguida.',
      'Quando só um campo falha, mantenha o restante preenchido. Na confirmação, informe qual inscrição foi recebida e onde a pessoa encontra as próximas instruções.',
    ],
    exampleTitle: 'Três estados da mesma inscrição',
    exampleKind: 'text',
    example: 'Inicial · Preencha nome e e-mail para se inscrever.\nErro · Revise o e-mail. O nome continua preenchido.\nSucesso · Inscrição recebida. Confira seu e-mail para ver o horário.',
    expected: 'A pessoa corrige o e-mail sem digitar o nome de novo e reconhece quando chegou ao fim da tarefa.',
  }],
]);

export const communicationLessons = new Map<string, WrittenLesson>([
  ['Comunicação clara', {
    explanation: [
      'Em um aviso de mudança, comece com o que mudou. Em seguida, dê o motivo necessário para entender a decisão e diga quem deve agir e até quando.',
      'Datas como segunda-feira podem ficar ambíguas quando a mensagem é lida mais tarde. Escreva o dia, a hora e a ação esperada. Peça que alguém diga o que entendeu antes de enviar.',
    ],
    exampleTitle: 'Aviso de mudança de prazo',
    exampleKind: 'text',
    example: 'A entrega passou de sexta, dia 11, para segunda, dia 14, às 10h.\nPrecisamos de mais tempo para revisar a versão final.\nAté sexta às 16h, cada responsável deve atualizar sua parte no documento.',
    expected: 'Quem lê consegue dizer a nova data de entrega e o que deve fazer na sexta-feira.',
  }],
  ['Feedback que desenvolve', {
    explanation: [
      'Prepare o feedback com uma situação concreta, o que foi observado e o efeito na equipe. Fale em particular e descreva o episódio de forma que ambas as pessoas possam falar sobre o mesmo fato.',
      'Depois de explicar o impacto, faça uma pergunta aberta e escute. A resposta pode indicar um obstáculo que a equipe consegue remover antes da próxima entrega.',
    ],
    exampleTitle: 'Conversa sobre uma revisão atrasada',
    exampleKind: 'text',
    example: 'Combinamos a revisão para sexta às 15h e recebemos às 17h.\nA equipe teve menos tempo para reunir as correções.\nO que dificultou a revisão e o que podemos ajustar na próxima entrega?',
    expected: 'A conversa identifica o ocorrido, o efeito concreto e abre espaço para a pessoa explicar sua versão.',
  }],
  ['Plano de ação', {
    explanation: [
      'Um acordo fica mais fácil de acompanhar quando cada ação tem responsável, prazo e evidência de conclusão. Use uma evidência que outra pessoa possa conferir, como um comentário no documento.',
      'Escolha um momento para revisar o andamento. Se uma etapa depender de outra, deixe essa ordem visível para que a equipe perceba atrasos cedo.',
    ],
    exampleTitle: 'Plano de ação para a próxima entrega',
    exampleKind: 'text',
    example: 'Enviar o rascunho · Ana · Quinta, 12h · Link enviado à equipe.\nRegistrar a revisão · Lucas · Sexta, 15h · Correções no documento.\nConferir o andamento · Equipe · Sexta, 15h30.',
    expected: 'Qualquer pessoa da equipe identifica a sequência, os responsáveis e como verificar cada etapa.',
  }],
]);

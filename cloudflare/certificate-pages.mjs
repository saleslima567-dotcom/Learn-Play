// Adapted from the Flask certificate templates. Dynamic values are HTML escaped.
const escapes={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const e=x=>String(x??'').replace(/[&<>"']/g,c=>escapes[c]);
export const certificatePage=(d,nonce)=>`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Certificado de conclusão · LearnPlay</title>
  <style>
    :root { --wine: #87283f; --ink: #24171c; --muted: #63515a; --rule: #dac6cd }
    * { box-sizing: border-box }
    body { margin: 0; padding: clamp(1rem, 4vw, 2.5rem); background: #f1eaed;
           color: var(--ink); font: 1rem/1.5 system-ui, sans-serif }
    .actions, .sheet { width: min(100%, 58rem); margin-inline: auto }
    .actions { display: flex; justify-content: flex-end; margin-bottom: .9rem }
    button { border: 0; border-radius: .65rem; padding: .7rem 1rem; min-height: 44px;
             background: var(--wine); color: white; font: inherit; font-weight: 700; cursor: pointer }
    :is(button, a):focus-visible { outline: 2px solid var(--wine); outline-offset: 4px }
    .sheet { display: grid; align-content: space-between; gap: clamp(2rem, 6vw, 4rem);
             border: 1px solid var(--rule); border-top: .5rem solid var(--wine); background: #fffdfc;
             padding: clamp(1.35rem, 5vw, 3.5rem); box-shadow: 0 .6rem 2rem #24171c15; overflow-wrap: anywhere }
    .brand { display: flex; gap: .65rem; align-items: center; font-weight: 800; font-size: 1.2rem; letter-spacing: -.035em }
    .brand svg { flex: none; width: 2.1rem; height: 2.1rem; color: var(--wine) }
    h1, .name { font-family: Georgia, 'Times New Roman', serif; font-weight: 400; line-height: 1.12 }
    h1 { margin: 0 0 1.5rem; font-size: clamp(1.75rem, 5.6vw, 3.35rem) }
    .intro { margin: 0; color: var(--muted) }
    .name { margin: .4rem 0 1rem; color: var(--wine); font-size: clamp(1.7rem, 5.3vw, 3.05rem) }
    .course { display: block; margin-top: .25rem; font-size: clamp(1.07rem, 3vw, 1.45rem); color: var(--ink) }
    dl { display: flex; flex-wrap: wrap; gap: .9rem 2rem; margin: 0; padding-top: 1rem; border-top: 1px solid var(--rule) }
    dt { color: var(--muted); font-size: .8rem }
    dd { margin: .15rem 0 0; font-size: .9rem; font-weight: 650 }
    .code { font: 700 .9rem ui-monospace, monospace }
    .verify { margin: .8rem 0 0; font-size: .88rem }
    .verify a { color: var(--wine) }
    @media (max-width: 30rem) {
      .actions button { width: 100% }
      dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 1rem }
      .identifier { grid-column: 1 / -1 }
    }
    @page { size: A4 landscape; margin: 10mm }
    @media print {
      body { padding: 0; background: white }
      .actions { display: none }
      .sheet { width: 100%; min-height: 188mm; padding: 12mm 14mm; gap: 8mm; box-shadow: none;
               border: 1.2pt solid var(--wine); border-top-width: 4pt; background: white; break-inside: avoid }
      h1 { font-size: 32pt }
      .name { font-size: 29pt }
      .course { font-size: 16pt }
    }
  </style>
</head>
<body>
  <div class="actions">
    <button type="button" id="print-certificate">Imprimir ou salvar em PDF</button>
  </div>
  <main class="sheet" aria-labelledby="certificate-title">
    <div class="brand">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c3 2.7 9 2.7 12 0v-5m4-2v6"/>
      </svg>
      LearnPlay
    </div>
    <section>
      <h1 id="certificate-title">Certificado de conclusão</h1>
      <p class="intro">O LearnPlay certifica que</p>
      <p class="name">${e(d.holder_name)}</p>
      <p class="intro">concluiu todas as aulas do curso <strong class="course">${e(d.course_title)}</strong></p>
    </section>
    <footer>
      <dl>
        <div><dt>Data de emissão</dt><dd>${e(d.date)}</dd></div>
        ${d.duration ? `<div><dt>Carga horária das aulas</dt><dd>${e(d.duration)}</dd></div>` : ''}
        <div class="identifier"><dt>Código do certificado</dt><dd class="code">${e(d.code)}</dd></div>
      </dl>
      ${d.link ? `
      <p class="verify"><a href="${e(d.link)}">Verificar certificado no LearnPlay</a></p>
      ` : ''}
    </footer>
  </main>
  <script nonce="${e(nonce)}">document.getElementById('print-certificate').addEventListener('click', () => window.print());</script>
</body>
</html>
`;
export const verificationPage=d=>`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Verificação de certificado | LearnPlay</title>
  <style>
    * { box-sizing: border-box }
    body { margin: 0; background: #faf6f5; color: #24171c; font: 1rem/1.6 system-ui,sans-serif }
    main { max-width: 40rem; margin: clamp(2rem,10vw,6rem) auto; padding: clamp(1.5rem,6vw,3rem);
           background: white; border-block-start: .4rem solid #87283f; border-radius: .8rem;
           box-shadow: 0 .2rem 1rem #24171c1c; overflow-wrap: anywhere }
    h1 { font: 700 clamp(1.75rem,6vw,2.5rem)/1.12 Georgia,serif; margin: .6rem 0 1.25rem }
    dt { font-size: .85rem; color: #65515a }
    dd { margin: 0 0 .75rem; font-weight: 650 }
    strong, a { color: #87283f }
    @media(max-width: 44rem) { main { margin-inline: 1rem } }
  </style>
</head>
<body>
<main>
  <strong>LearnPlay</strong>
  ${d ? `
  <h1>Certificado verificado</h1>
  <p>O LearnPlay confirma a emissão do certificado de conclusão abaixo.</p>
  <dl>
    <dt>Aluno</dt><dd>${e(d.holder_name)}</dd>
    <dt>Curso</dt><dd>${e(d.course_title)}</dd>
    <dt>Data de emissão</dt><dd>${e(d.date)}</dd>
    <dt>Código do certificado</dt><dd>${e(d.code)}</dd>
  </dl>
  ` : `
  <h1>Link indisponível</h1>
  <p>Confira o endereço ou peça um novo link à pessoa que compartilhou o certificado.</p>
  `}
  <a href="/">Abrir LearnPlay</a>
</main>
</body>
</html>
`;

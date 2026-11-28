import { useRef } from 'react';

type Props = { method: 'credit' | 'debit'; disabled: boolean };

export function DemoCardFields({ method, disabled }: Props) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const lastDigit = method === 'credit' ? '1' : '2';
  const fields = [
    { id: 'holder', label: 'Nome completo', sample: 'Marina Oliveira', pattern: '\\S+(?:\\s+\\S+)+',
      message: 'Digite um nome fictício com nome e sobrenome.', length: 100 },
    { id: 'number', label: 'Número do cartão', sample: `0000 0000 0000 000${lastDigit}`,
      pattern: `0000 ?0000 ?0000 ?000${lastDigit}`, message: 'Use o número fictício exibido abaixo.',
      length: 19, numeric: true },
    { id: 'expiry', label: 'Validade', sample: '12/39', pattern: '12/?39',
      message: 'Use a validade de exemplo: 12/39.', length: 5, numeric: true },
    { id: 'cvv', label: 'CVV', sample: '123', pattern: '123',
      message: 'Use o CVV de exemplo: 123.', length: 3, numeric: true },
  ];

  function fillExample() {
    fields.forEach(({ sample }, index) => {
      const input = inputs.current[index];
      if (input) {
        input.value = sample;
        input.setCustomValidity('');
      }
    });
  }

  return <fieldset className="payment-card-fields" disabled={disabled}>
    <legend>Dados do cartão</legend>
    <p>Use dados fictícios. O preenchimento fica no navegador.</p>
    <div className="payment-card-grid">
      {fields.map(({ id, label, sample, pattern, message, length, numeric }, index) => {
        const inputId = `demo-card-${id}`;
        return <div key={id} className={numeric && id !== 'number' ? undefined : 'payment-card-full'}>
          <label htmlFor={inputId}>{label}</label>
          <input id={inputId} ref={input => { inputs.current[index] = input; }} type="text"
            autoComplete="off" spellCheck={false} inputMode={numeric ? 'numeric' : 'text'}
            aria-describedby={`${inputId}-example`} required maxLength={length} pattern={pattern}
            onInvalid={event => event.currentTarget.setCustomValidity(message)}
            onInput={event => event.currentTarget.setCustomValidity('')}/>
          <small id={`${inputId}-example`}>Ex.: {sample}</small>
        </div>;
      })}
    </div>
    <button type="button" className="back payment-fill-card" onClick={fillExample}>Usar dados de exemplo</button>
  </fieldset>;
}

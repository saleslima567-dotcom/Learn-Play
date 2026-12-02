import { useState } from 'react';

function isValidCpf(digits: string) {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const numbers = [...digits].map(Number);
  function checkDigit(length: number) {
    const sum = numbers.slice(0, length).reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    return (sum * 10 % 11) % 10;
  }

  return checkDigit(9) === numbers[9] && checkDigit(10) === numbers[10];
}

function formatCpf(digits: string) {
  return digits.replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, '$1-$2');
}

export function DemoCpfField({ disabled }: { disabled: boolean }) {
  const [digits, setDigits] = useState('');
  const [interacted, setInteracted] = useState(false);
  const invalid = digits.length > 0 && !isValidCpf(digits);
  const errorMessage = 'Confira os 11 dígitos do CPF fictício.';

  return <fieldset className="payment-card-fields" disabled={disabled}>
    <legend>Dados da matrícula</legend>
    <div className="payment-card-grid">
      <div className="payment-card-full">
        <label htmlFor="checkout-cpf">CPF (opcional)</label>
        <input id="checkout-cpf" type="text" inputMode="numeric" spellCheck={false} autoComplete="off"
          placeholder="000.000.000-00" value={formatCpf(digits)}
          aria-describedby={interacted && invalid ? 'checkout-cpf-hint checkout-cpf-error' : 'checkout-cpf-hint'}
          aria-invalid={interacted && invalid}
          onBlur={() => setInteracted(true)}
          onInvalid={() => setInteracted(true)}
          onChange={event => {
            const next = event.currentTarget.value.replace(/\D/g, '').slice(0, 11);
            event.currentTarget.setCustomValidity(next && !isValidCpf(next) ? errorMessage : '');
            setDigits(next);
          }}/>
        <small id="checkout-cpf-hint">Use um CPF fictício. O número fica no navegador.</small>
        {interacted && invalid && <small id="checkout-cpf-error" className="payment-error" role="alert">{errorMessage}</small>}
      </div>
    </div>
  </fieldset>;
}

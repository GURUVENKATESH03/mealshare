import { useState } from 'react';

const steps = [
  { role: 'Receiver', title: 'Request the whole offer', detail: 'Two loaves of bread are available for free. The donor has declared wheat. Pickup is in the Oak Street area.', action: 'Request both loaves' },
  { role: 'Donor', title: 'Review the request', detail: 'One neighbor has asked for both loaves. You choose who collects them.', action: 'Approve the request' },
  { role: 'Receiver', title: 'Meet at the agreed point', detail: 'Your request is approved. Meet at the fictional community hall entrance. Tell the donor when you arrive.', action: 'Mark arrival' },
  { role: 'Donor', title: 'Verify the handover', detail: 'The receiver shows practice code 246810 at the meeting point. Enter it when you hand over the food.', action: 'Verify collection' },
  { role: 'Receiver', title: 'Collection complete', detail: 'The donor verified the handover. This self pickup is complete.', action: 'Practice again' },
];

export function PracticePickup() {
  const [index, setIndex] = useState(0);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const step = steps[index];
  return <main className="mx-auto max-w-lg px-5 py-12">
    <a href="/" className="text-sm font-semibold text-basil underline">Back to FoodSaver</a>
    <h1 className="mt-8 font-display text-3xl font-bold">Practice a pickup</h1>
    <p className="mt-2 text-sm">This example uses fictional people and food. You can play both parts without an account.</p>
    <section className="mt-6 rounded-2xl border border-ivory-border bg-white p-6" aria-live="polite">
      <p className="text-sm font-semibold text-basil">{step.role} · Step {index + 1} of {steps.length}</p>
      <h2 className="mt-2 text-xl font-bold">{step.title}</h2>
      <p className="mt-2">{step.detail}</p>
      <form className="mt-5" onSubmit={event => {
        event.preventDefault();
        if (index === 3 && code !== '246810') { setError('That code does not match. Check the receiver’s practice code and try again.'); return; }
        setError(''); setCode(''); setIndex((index + 1) % steps.length);
      }}>
        {index === 3 && <label className="mb-3 block">Six-digit practice code<input required inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value)} className="mt-1 block w-full rounded-lg border border-ivory-border p-2" /></label>}
        {error && <p role="alert" className="mb-2 text-paprika">{error}</p>}
        <button className="rounded-lg bg-basil px-4 py-2 font-semibold text-white">{step.action}</button>
      </form>
    </section>
  </main>;
}

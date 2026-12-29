/** What a customer answered when they took the token, for staff. */
export default function Answers({ answers, className = '' }) {
  if (!answers?.length) return null;
  return (
    <dl className={`text-sm space-y-0.5 ${className}`}>
      {answers.map(a => (
        <div key={a.question} className="break-words">
          <dt className="inline text-graphite">{a.question}{/[?:.]$/.test(a.question) ? '' : ':'} </dt>
          <dd className="inline font-medium">{a.answer}</dd>
        </div>
      ))}
    </dl>
  );
}

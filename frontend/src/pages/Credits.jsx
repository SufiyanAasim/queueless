import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { RELEASE_TITLE } from '../config/release.js';
import { Page } from '../components/ui.jsx';

const MODULES = [
  { name: 'System Architecture', desc: 'Monorepo design, deployment topology, branch strategy' },
  { name: 'Backend & APIs', desc: 'Express REST API, queue engine, referral & queue-management services' },
  { name: 'Realtime & Cloud', desc: 'Firebase Realtime Database, security rules, scheduled functions' },
  { name: 'Frontend', desc: 'React + Vite SPA, live dashboards, customer & staff flows' },
  { name: 'Analytics & ML', desc: 'Event pipeline, predictive wait-time & queue-load models' },
  { name: 'CI/CD & Testing', desc: 'GitHub Actions, automated tests, Vercel + Render delivery' },
];

const STACK = [
  ['Languages', 'JavaScript, Python, HTML5, CSS3'],
  ['Frameworks and tools', 'React, Vite, Tailwind CSS, Node.js, Express, Firebase, MongoDB, scikit-learn, pandas, GitHub Actions'],
  ['Core concepts', 'Analytics and data mining, machine learning and predictive modelling, cloud native architecture, real time data synchronisation, role based access control (RBAC), continuous integration and delivery (CI/CD), REST API design'],
];
const COLORS = ['#B2401C', '#23614A', '#C48C14'];

function fireConfetti() {
  const end = Date.now() + 600;
  (function frame() {
    confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors: COLORS, disableForReducedMotion: true });
    confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors: COLORS, disableForReducedMotion: true });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
}

export default function Credits() {
  const [count, setCount] = useState(0);
  const [photoOk, setPhotoOk] = useState(true);
  const burstRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(fireConfetti, 350);
    return () => clearTimeout(t);
  }, []);

  const handleThanks = () => {
    setCount(c => c + 1);
    confetti({
      particleCount: 60,
      spread: 70,
      origin: burstRef.current
        ? { x: (burstRef.current.getBoundingClientRect().left + burstRef.current.offsetWidth / 2) / window.innerWidth,
            y: (burstRef.current.getBoundingClientRect().top + burstRef.current.offsetHeight / 2) / window.innerHeight }
        : { y: 0.6 },
      colors: COLORS, disableForReducedMotion: true,
    });
  };

  return (
    <Page className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-start">
      <div>
      <h1 className="text-[34px] sm:text-[46px] leading-tight font-semibold tracking-[-0.035em]">Developed by Muhammad Sufiyan Aasim</h1>
      <p className="mt-3 text-lg text-graphite max-w-2xl">
        QueueLess is a cloud based token and queue management system, designed, built and delivered end to end: architecture,
        backend, live cloud infrastructure, frontend, analytics and the delivery pipeline.
      </p>

      <section className="panel mt-8 p-5 sm:p-6 flex flex-col sm:flex-row gap-5">
        {photoOk ? (
          <img src="https://github.com/SufiyanAasim.png" alt="Muhammad Sufiyan Aasim" onError={() => setPhotoOk(false)} className="w-24 h-24 shrink-0 object-cover rounded-control" />
        ) : (
          <div aria-hidden="true" className="w-24 h-24 shrink-0 grid place-items-center rounded-control bg-ink text-ground text-3xl font-semibold">MS</div>
        )}
        <div>
          <h2 className="text-xl font-semibold">Muhammad Sufiyan Aasim</h2>
          <p className="text-graphite">Software Engineer</p>
          <p className="mt-2 text-sm">Data Sciences, AI/MLOps Engineering, Software Quality Assurance (SQA), Full-Stack and Cloud</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="https://github.com/SufiyanAasim" target="_blank" rel="noopener noreferrer" className="btn-secondary">GitHub profile</a>
            <a href="mailto:sufiyanaasim@outlook.com" className="btn-secondary">Email</a>
            <button ref={burstRef} onClick={handleThanks} className="btn-primary">Say thank you</button>
          </div>
          {count > 0 && <p role="status" className="mt-3 text-sm text-graphite">{count === 1 ? 'Thank you, much appreciated.' : `${count} thank yous and counting.`}</p>}
        </div>
      </section>
      <p className="mt-6 text-sm text-graphite">{RELEASE_TITLE}</p>
      </div>

      <div>
      <h2 className="section-title mb-3">What went into it</h2>
      <dl className="panel rows">
        {MODULES.map(m => (
          <div key={m.name} className="px-5 py-3 grid sm:grid-cols-[200px_1fr] gap-x-4"><dt className="font-semibold">{m.name}</dt><dd className="text-graphite">{m.desc}</dd></div>
        ))}
      </dl>

      <h2 className="section-title mt-10 mb-3">Built with</h2>
      <dl className="panel rows">
        {STACK.map(([name, items]) => (
          <div key={name} className="px-5 py-3 grid sm:grid-cols-[200px_1fr] gap-x-4"><dt className="font-semibold">{name}</dt><dd className="text-graphite">{items}</dd></div>
        ))}
      </dl>
      </div>
    </Page>
  );
}
